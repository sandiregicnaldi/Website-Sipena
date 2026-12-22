import crypto from "crypto";
import { Request, Response } from "express";
import fs from "fs";
import path from "path";
import { db } from "../../db";
import { appSettings, books, bookAuthors, manuscripts, events, eventParticipants, bookRatings, bookDownloads, bookReads, users, notifications, sessions, projects, stages } from "../../db/schema";
import { eq, and, sql, desc, asc, ilike, or, count, inArray, notInArray } from "drizzle-orm";
import { writeAuditLog } from "../../services/logService";
import { ProjectService } from "../../services/projectService";


export function isEventClaimActive(event: any): { isOpen: boolean; reason: 'manual_open' | 'manual_closed' | 'auto_open' | 'auto_not_yet' } {
    if (event.claimOpensAt === 'closed' || (event.isClaimOpen === false && event.claimOpensAt === 'closed')) {
        return { isOpen: false, reason: 'manual_closed' };
    }
    if (event.isClaimOpen === true || event.claimOpensAt === 'open') {
        return { isOpen: true, reason: 'manual_open' };
    }
    if (!event.date) return { isOpen: false, reason: 'auto_not_yet' };

    const d = new Date(event.date);
    if (isNaN(d.getTime())) return { isOpen: false, reason: 'auto_not_yet' };

    let endHour = 12;
    let endMin = 0;
    if (event.time && typeof event.time === 'string') {
        const rangeMatch = event.time.match(/-\s*(\d{1,2})[:.](\d{2})/);
        if (rangeMatch) {
            endHour = parseInt(rangeMatch[1], 10);
            endMin = parseInt(rangeMatch[2], 10);
        } else {
            const singleMatch = event.time.match(/(\d{1,2})[:.](\d{2})/);
            if (singleMatch) {
                endHour = Math.min(23, parseInt(singleMatch[1], 10) + 2);
                endMin = parseInt(singleMatch[2], 10);
            }
        }
    }

    const eventEndTime = new Date(d);
    eventEndTime.setHours(endHour, endMin, 0, 0);
    // Klaim sertifikat otomatis dibuka 15 menit sebelum Zoom / acara berakhir
    const claimOpensAtTime = eventEndTime.getTime() - (15 * 60 * 1000);

    if (Date.now() >= claimOpensAtTime) {
        return { isOpen: true, reason: 'auto_open' };
    }
    return { isOpen: false, reason: 'auto_not_yet' };
}

const TOKEN_ROTATION_MS = 15 * 60 * 1000; // 15 menit
const TOKEN_GRACE_MS = 2 * 60 * 1000;     // 2 menit toleransi ketik setelah rotasi
const TOKEN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function computeDynamicEventToken(eventId: string, seed: string, slot: number): string {
    const secret = process.env.BETTER_AUTH_SECRET || process.env.SESSION_SECRET || "sipena-perpusnas-press-cert-secret";
    const hmac = crypto
        .createHmac("sha256", secret)
        .update(`${eventId}:${seed}:${slot}`)
        .digest();

    let code = "";
    for (let i = 0; i < 4; i++) {
        code += TOKEN_ALPHABET[hmac[i] % TOKEN_ALPHABET.length];
    }
    const year = new Date(slot * TOKEN_ROTATION_MS).getFullYear();
    return `SIPENA-${code}-${year}`;
}

function getEventTokenInfo(event: any, nowMs: number = Date.now()) {
    const autoRotate = event?.tokenAutoRotate !== false;
    if (!autoRotate) {
        const staticToken = event?.certificateToken ? String(event.certificateToken).trim().toUpperCase() : null;
        return {
            autoRotate: false,
            activeToken: staticToken,
            prevToken: null,
            inGraceWindow: false,
            expiresAt: null as number | null,
            rotationIntervalMs: TOKEN_ROTATION_MS,
            gracePeriodMs: TOKEN_GRACE_MS,
        };
    }

    const slot = Math.floor(nowMs / TOKEN_ROTATION_MS);
    const expiresAt = (slot + 1) * TOKEN_ROTATION_MS;
    const elapsedInSlot = nowMs - (slot * TOKEN_ROTATION_MS);
    const inGraceWindow = elapsedInSlot <= TOKEN_GRACE_MS;
    const seed = (event?.certificateToken || event?.id || "SIPENA-DEFAULT").toString().trim().toUpperCase();

    return {
        autoRotate: true,
        activeToken: computeDynamicEventToken(String(event?.id || ""), seed, slot),
        prevToken: computeDynamicEventToken(String(event?.id || ""), seed, slot - 1),
        inGraceWindow,
        expiresAt,
        rotationIntervalMs: TOKEN_ROTATION_MS,
        gracePeriodMs: TOKEN_GRACE_MS,
    };
}

function sanitizeEventPayload(body: any) {
    const payload: Record<string, any> = {};
    if (body.title !== undefined) payload.title = body.title;
    if (body.description !== undefined) payload.description = body.description;
    if (body.date !== undefined) payload.date = new Date(body.date);
    if (body.time !== undefined) payload.time = body.time;
    if (body.location !== undefined) payload.location = body.location;
    if (body.imageUrl !== undefined) payload.imageUrl = body.imageUrl;
    if (body.zoomUrl !== undefined) payload.zoomUrl = body.zoomUrl;
    if (body.registrationLink !== undefined) payload.registrationLink = body.registrationLink;
    if (body.speakers !== undefined) payload.speakers = Array.isArray(body.speakers) ? body.speakers : [body.speakers].filter(Boolean);
    if (body.maxParticipants !== undefined) payload.maxParticipants = Number(body.maxParticipants) || 0;
    if (body.certificateToken !== undefined) payload.certificateToken = body.certificateToken ? String(body.certificateToken).trim().toUpperCase() : null;
    if (body.tokenAutoRotate !== undefined) payload.tokenAutoRotate = Boolean(body.tokenAutoRotate);
    if (body.certificateTemplateUrl !== undefined) payload.certificateTemplateUrl = body.certificateTemplateUrl;
    if (body.certNamePosY !== undefined) payload.certNamePosY = Number(body.certNamePosY) || 96;
    if (body.certFontSize !== undefined) payload.certFontSize = Number(body.certFontSize) || 24;
    if (body.certFontFamily !== undefined) payload.certFontFamily = String(body.certFontFamily || 'helvetica').trim().toLowerCase();
    if (body.isClaimOpen !== undefined) payload.isClaimOpen = body.isClaimOpen;
    if (body.claimOpensAt !== undefined) payload.claimOpensAt = body.claimOpensAt;
    if (body.status !== undefined) payload.status = body.status;
    return payload;
}

// ── KEGIATAN (EVENTS) ──
export const SipenaEventsController = {
    getAll: async (req: Request, res: Response) => {
        try {
            const allEvents = await db.query.events.findMany({
                orderBy: (events, { desc }) => [desc(events.date)]
            });

            const counts = await db
                .select({
                    eventId: eventParticipants.eventId,
                    count: count()
                })
                .from(eventParticipants)
                .groupBy(eventParticipants.eventId);

            const countMap = new Map<string, number>();
            counts.forEach(c => countMap.set(c.eventId, Number(c.count)));

            const isStaff = req.user && ['admin', 'personil', 'pegawai'].includes(req.user.role || '');

            const mapped = allEvents.map(e => {
                const claimStatus = isEventClaimActive(e);
                const tokenInfo = getEventTokenInfo(e);
                return {
                    ...e,
                    participantCount: countMap.get(e.id) || 0,
                    isClaimActive: claimStatus.isOpen,
                    claimReason: claimStatus.reason,
                    // Token hanya diserahkan jika user memiliki role admin/staff untuk manajemen
                    certificateToken: isStaff ? e.certificateToken : undefined,
                    activeCertificateToken: isStaff ? tokenInfo.activeToken : undefined,
                    tokenAutoRotate: tokenInfo.autoRotate,
                    tokenExpiresAt: isStaff ? tokenInfo.expiresAt : undefined,
                    hasCertificateToken: Boolean(tokenInfo.activeToken),
                };
            });

            res.json(mapped);
        } catch (error) {
            console.error("SipenaEventsController.getAll error:", error);
            res.status(500).json({ error: "Failed to fetch events" });
        }
    },

    getOne: async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            const event = await db.query.events.findFirst({
                where: eq(events.id, id)
            });

            if (!event) {
                return res.status(404).json({ error: "Kegiatan tidak ditemukan" });
            }

            const countRes = await db
                .select({ count: count() })
                .from(eventParticipants)
                .where(eq(eventParticipants.eventId, id));
            const participantCount = Number(countRes[0]?.count || 0);

            let userCertificate = null;
            if (req.user?.id) {
                userCertificate = await db.query.eventParticipants.findFirst({
                    where: and(
                        eq(eventParticipants.eventId, id),
                        eq(eventParticipants.userId, req.user.id)
                    )
                });
            }

            const isStaff = req.user && ['admin', 'personil', 'pegawai'].includes(req.user.role || '');
            const claimStatus = isEventClaimActive(event);
            const tokenInfo = getEventTokenInfo(event);

            res.json({
                ...event,
                certificateToken: isStaff ? event.certificateToken : undefined,
                activeCertificateToken: isStaff ? tokenInfo.activeToken : undefined,
                tokenAutoRotate: tokenInfo.autoRotate,
                tokenExpiresAt: isStaff ? tokenInfo.expiresAt : undefined,
                hasCertificateToken: Boolean(tokenInfo.activeToken),
                participantCount,
                isClaimActive: claimStatus.isOpen,
                claimReason: claimStatus.reason,
                userCertificate
            });
        } catch (error) {
            console.error("SipenaEventsController.getOne error:", error);
            res.status(500).json({ error: "Failed to fetch event" });
        }
    },

    create: async (req: Request, res: Response) => {
        try {
            const payload = sanitizeEventPayload(req.body);
            const [newEvent] = await db.insert(events).values(payload as any).returning();
            res.status(201).json(newEvent);
        } catch (error) {
            console.error("SipenaEventsController.create error:", error);
            res.status(500).json({ error: "Failed to create event" });
        }
    },

    update: async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            const payload = sanitizeEventPayload(req.body);
            const [updated] = await db
                .update(events)
                .set({ ...payload, updatedAt: new Date() })
                .where(eq(events.id, id))
                .returning();
            res.json(updated);
        } catch (error) {
            console.error("SipenaEventsController.update error:", error);
            res.status(500).json({ error: "Failed to update event" });
        }
    },

    delete: async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            await db.delete(events).where(eq(events.id, id));
            res.json({ success: true });
        } catch (error) {
            console.error("SipenaEventsController.delete error:", error);
            res.status(500).json({ error: "Failed to delete event" });
        }
    },

    claimCertificate: async (req: Request, res: Response) => {
        try {
            const userId = req.user?.id;
            if (!userId) {
                return res.status(401).json({ error: "Silakan masuk (login) terlebih dahulu untuk mengklaim sertifikat kegiatan ini." });
            }

            const id = req.params.id as string;
            const { token, name, institution } = req.body;

            if (!token || !String(token).trim()) {
                return res.status(400).json({ error: "Token sertifikat wajib dimasukkan." });
            }

            if (!name || !String(name).trim()) {
                return res.status(400).json({ error: "Nama lengkap penerima sertifikat wajib diisi." });
            }

            const event = await db.query.events.findFirst({
                where: eq(events.id, id)
            });

            if (!event) {
                return res.status(404).json({ error: "Kegiatan tidak ditemukan." });
            }

            const tokenInfo = getEventTokenInfo(event);
            if (!tokenInfo.activeToken) {
                return res.status(400).json({ error: "Kegiatan ini belum menerbitkan sertifikat token." });
            }

            const claimStatus = isEventClaimActive(event);
            if (!claimStatus.isOpen) {
                return res.status(400).json({
                    error: "Klaim sertifikat belum dibuka untuk kegiatan ini. Sertifikat akan dapat diklaim 15 menit sebelum acara berakhir di Zoom.",
                    claimStatus
                });
            }

            const cleanUserToken = String(token).trim().toUpperCase();
            const isValidCurrent = cleanUserToken === tokenInfo.activeToken;
            const isValidGrace = Boolean(tokenInfo.autoRotate && tokenInfo.inGraceWindow && tokenInfo.prevToken && cleanUserToken === tokenInfo.prevToken);

            if (!isValidCurrent && !isValidGrace) {
                return res.status(400).json({
                    error: tokenInfo.autoRotate
                        ? "Kode token sertifikat salah atau sudah kedaluwarsa (token berganti otomatis setiap 15 menit). Periksa kembali token terbaru yang dibagikan panitia di Zoom."
                        : "Kode token sertifikat salah atau tidak sesuai. Periksa kembali token yang dibagikan panitia di Zoom."
                });
            }

            // Cek apakah user sudah pernah klaim
            const existingParticipant = await db.query.eventParticipants.findFirst({
                where: and(
                    eq(eventParticipants.eventId, id),
                    eq(eventParticipants.userId, userId)
                )
            });

            if (existingParticipant) {
                return res.json({
                    success: true,
                    alreadyClaimed: true,
                    message: "Anda sudah memiliki sertifikat untuk kegiatan ini.",
                    certificate: existingParticipant
                });
            }

            // Generate nomor sertifikat resmi: SIPENA/CERT/{TAHUN}/{BULAN_ROMAWI}/{URUT}
            const countRes = await db
                .select({ count: count() })
                .from(eventParticipants)
                .where(eq(eventParticipants.eventId, id));
            const currentCount = Number(countRes[0]?.count || 0) + 1;
            const certSeq = String(currentCount).padStart(4, '0');
            const romanMonths = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
            const now = new Date();
            const romanMonth = romanMonths[now.getMonth()] || 'I';
            const certificateNumber = `SIPENA/CERT/${now.getFullYear()}/${romanMonth}/${certSeq}`;

            const participantData = {
                eventId: id,
                userId,
                name: String(name).trim(),
                email: req.user?.email || "",
                institution: institution ? String(institution).trim() : null,
                tokenUsed: cleanUserToken,
                certificateNumber,
                status: "Hadir",
                claimedAt: now
            };

            const [newParticipant] = await db
                .insert(eventParticipants)
                .values(participantData)
                .returning();

            // Notifikasi ke user
            try {
                await db.insert(notifications).values({
                    userId,
                    type: 'event_certificate',
                    title: 'Sertifikat Berhasil Diklaim! 🎓',
                    message: `Selamat! Sertifikat untuk kegiatan "${event.title}" telah diterbitkan (Nomor: ${certificateNumber}) dan tersimpan di akun Anda.`,
                });
            } catch (notifErr) {
                console.warn("[claimCertificate] Notif creation failed:", notifErr);
            }

            res.status(201).json({
                success: true,
                message: "Sertifikat berhasil diklaim dan tersimpan di akun Anda!",
                certificate: newParticipant
            });
        } catch (error: any) {
            if (error?.code === '23505') { // Unique constraint
                const existing = await db.query.eventParticipants.findFirst({
                    where: and(
                        eq(eventParticipants.eventId, req.params.id as string),
                        eq(eventParticipants.userId, req.user!.id)
                    )
                });
                return res.json({
                    success: true,
                    alreadyClaimed: true,
                    message: "Anda sudah memiliki sertifikat untuk kegiatan ini.",
                    certificate: existing
                });
            }
            console.error("SipenaEventsController.claimCertificate error:", error);
            res.status(500).json({ error: "Gagal memproses klaim sertifikat: " + (error.message || "Unknown error") });
        }
    },

    getMyCertificates: async (req: Request, res: Response) => {
        try {
            const userId = req.user?.id;
            if (!userId) {
                return res.status(401).json({ error: "Unauthorized" });
            }

            const myCerts = await db.query.eventParticipants.findMany({
                where: eq(eventParticipants.userId, userId),
                orderBy: (p, { desc }) => [desc(p.claimedAt)],
                with: {
                    event: true
                }
            });

            res.json(myCerts);
        } catch (error) {
            console.error("SipenaEventsController.getMyCertificates error:", error);
            res.status(500).json({ error: "Failed to fetch user certificates" });
        }
    },

    getParticipants: async (req: Request, res: Response) => {
        try {
            const eventId = req.params.id as string;
            const participants = await db.query.eventParticipants.findMany({
                where: eq(eventParticipants.eventId, eventId),
                orderBy: (p, { desc }) => [desc(p.claimedAt)],
                with: {
                    user: {
                        columns: { id: true, name: true, email: true, role: true }
                    }
                }
            });

            res.json(participants);
        } catch (error) {
            console.error("SipenaEventsController.getParticipants error:", error);
            res.status(500).json({ error: "Failed to fetch event participants" });
        }
    },

    toggleClaim: async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            const { isClaimOpen, claimOpensAt } = req.body;

            const event = await db.query.events.findFirst({
                where: eq(events.id, id)
            });

            if (!event) {
                return res.status(404).json({ error: "Event not found" });
            }

            // Jika status spesifik tidak dikirim, toggle
            const newIsOpen = typeof isClaimOpen === 'boolean' ? isClaimOpen : !event.isClaimOpen;
            const newClaimOpensAt = claimOpensAt !== undefined ? claimOpensAt : (newIsOpen ? 'open' : 'closed');

            const [updated] = await db
                .update(events)
                .set({
                    isClaimOpen: newIsOpen,
                    claimOpensAt: newClaimOpensAt,
                    updatedAt: new Date()
                })
                .where(eq(events.id, id))
                .returning();

            res.json({
                success: true,
                isClaimOpen: updated.isClaimOpen,
                claimOpensAt: updated.claimOpensAt,
                event: updated
            });
        } catch (error) {
            console.error("SipenaEventsController.toggleClaim error:", error);
            res.status(500).json({ error: "Failed to toggle event claim status" });
        }
    }
};

// ── PENULIS (AUTHORS) ──
