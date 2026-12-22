import crypto from "crypto";
import { Request, Response } from "express";
import fs from "fs";
import path from "path";
import { db } from "../../db";
import { appSettings, books, bookAuthors, manuscripts, events, eventParticipants, bookRatings, bookDownloads, bookReads, users, notifications, sessions, projects, stages } from "../../db/schema";
import { eq, and, sql, desc, asc, ilike, or, count, inArray, notInArray } from "drizzle-orm";
import { writeAuditLog } from "../../services/logService";
import { ProjectService } from "../../services/projectService";


export const SipenaManuscriptsController = {
    getAll: async (req: Request, res: Response) => {
        try {
            const isStaff = req.user?.role === "admin" || req.user?.role === "personil" || req.user?.role === "pegawai" || req.user?.role === "reviewer";
            const authorId = isStaff ? (req.query.authorId as string) : req.user?.id;

            const whereClause = authorId ? eq(manuscripts.authorId, authorId) : undefined;
            const allManuscripts = await db.query.manuscripts.findMany({
                where: whereClause,
                orderBy: (manuscripts, { desc }) => [desc(manuscripts.createdAt)],
                with: { author: true, project: true }
            });

            // Tautkan bookId jika naskah telah memiliki buku terbit & ambil tahapan kerja proyek terkait
            const projectIds = allManuscripts.map(m => m.projectId).filter(Boolean) as string[];
            const titles = allManuscripts.map(m => m.title);

            let matchingBooks: any[] = [];
            if (projectIds.length > 0 || titles.length > 0) {
                const bookConditions: any[] = [];
                if (projectIds.length > 0) bookConditions.push(inArray(books.projectId, projectIds));
                if (titles.length > 0) bookConditions.push(inArray(books.title, titles));

                matchingBooks = await db.query.books.findMany({
                    where: or(...bookConditions),
                    columns: { id: true, title: true, projectId: true, coverUrl: true }
                });
            }

            // Ambil daftar tahapan kerja (stages) untuk semua proyek yang terhubung dengan naskah
            const stagesByProject = new Map<string, any[]>();
            if (projectIds.length > 0) {
                const allStages = await db.query.stages.findMany({
                    where: inArray(stages.projectId, projectIds),
                    orderBy: (s, { asc }) => [asc(s.order)],
                    with: {
                        pj: { columns: { id: true, name: true } }
                    }
                });
                for (const st of allStages) {
                    const arr = stagesByProject.get(st.projectId) || [];
                    arr.push(st);
                    stagesByProject.set(st.projectId, arr);
                }
            }

            const manuscriptsWithTracking = allManuscripts.map(m => {
                const book = matchingBooks.find(b => (m.projectId && b.projectId === m.projectId) || b.title.toLowerCase() === m.title.toLowerCase());
                const projStages = m.projectId ? (stagesByProject.get(m.projectId) || []) : [];

                let projectTracking: any = null;
                if (m.projectId && projStages.length > 0) {
                    const totalStages = projStages.length;
                    const doneStages = projStages.filter(s => s.status === 'done' || s.status === 'archived').length;
                    const activeStage = projStages.find(s => ['active', 'review', 'revision'].includes(s.status || '')) || null;
                    const progress = Math.round((doneStages / totalStages) * 100);

                    projectTracking = {
                        projectId: m.projectId,
                        projectTitle: m.project?.title || m.title,
                        totalStages,
                        doneStages,
                        progress,
                        currentStageLabel: activeStage ? activeStage.label : (doneStages === totalStages ? 'Semua Tahapan Selesai' : 'Menunggu Penjadwalan'),
                        stages: projStages.map(s => ({
                            id: s.id,
                            order: s.order,
                            label: s.label,
                            status: s.status || 'draft',
                            progress: s.progress || 0,
                            deadline: s.deadline ? new Date(s.deadline).toISOString() : null,
                            updatedAt: (s.approvedAt || s.submittedAt) ? new Date((s.approvedAt || s.submittedAt)!).toISOString() : null,
                            submittedAt: s.submittedAt ? new Date(s.submittedAt).toISOString() : null,
                            approvedAt: s.approvedAt ? new Date(s.approvedAt).toISOString() : null,
                            revisionReason: s.revisionReason || null,
                            revisionCount: s.revisionCount || 0,
                            notes: Array.isArray(s.notes)
                                ? s.notes.map((n: any) => ({
                                    from: n?.from || 'Tim Redaksi',
                                    text: n?.text || '',
                                    time: n?.time || '',
                                }))
                                : [],
                            pjName: s.pj?.name || null,
                        }))
                    };
                }

                return {
                    ...m,
                    bookId: book ? book.id : null,
                    bookCoverUrl: book ? book.coverUrl : null,
                    projectTracking,
                };
            });

            res.json(manuscriptsWithTracking);
        } catch (error) {
            console.error("SipenaManuscriptsController.getAll error:", error);
            res.status(500).json({ error: "Failed to fetch manuscripts" });
        }
    },
    create: async (req: Request, res: Response) => {
        try {
            const authorId = req.user?.id || req.body.authorId;
            if (!authorId) {
                return res.status(401).json({ error: "Silakan login terlebih dahulu untuk mengajukan naskah" });
            }

            const { title, fileUrl, synopsis, category } = req.body;
            if (!title || !title.trim()) {
                return res.status(400).json({ error: "Judul naskah wajib diisi" });
            }
            if (!fileUrl || !fileUrl.trim()) {
                return res.status(400).json({ error: "Tautan naskah (Google Drive / cloud link) wajib diisi" });
            }

            const [newManuscript] = await db.insert(manuscripts).values({
                title: title.trim(),
                fileUrl: fileUrl.trim(),
                synopsis: synopsis?.trim() || null,
                category: category?.trim() || "Umum",
                authorId,
                status: "pending",
            }).returning();

            res.status(201).json(newManuscript);
        } catch (error) {
            console.error("SipenaManuscriptsController.create error:", error);
            res.status(500).json({ error: "Gagal mengajukan naskah: " + (error as Error).message });
        }
    },
    updateStatus: async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            const { status, reviewerNotes } = req.body;
            const allowedStatuses = ['pending', 'revision', 'approved', 'in_progress', 'published', 'rejected'];
            if (!status || !allowedStatuses.includes(String(status))) {
                return res.status(400).json({ error: "Status naskah tidak valid." });
            }
            if ((status === 'revision' || status === 'rejected') && (!reviewerNotes || !String(reviewerNotes).trim())) {
                return res.status(400).json({ error: status === 'revision' ? "Catatan revisi wajib diisi." : "Alasan penolakan wajib diisi." });
            }

            const [updated] = await db.update(manuscripts)
                .set({
                    status,
                    reviewerNotes: reviewerNotes !== undefined ? String(reviewerNotes).trim() : null,
                    updatedAt: new Date()
                })
                .where(eq(manuscripts.id, id))
                .returning();

            if (!updated) {
                return res.status(404).json({ error: "Naskah tidak ditemukan." });
            }

            // Kirim notifikasi ke penulis pengaju naskah
            if (updated.authorId && ['revision', 'approved', 'rejected'].includes(status)) {
                try {
                    const notifMap: Record<string, { title: string; message: string }> = {
                        revision: {
                            title: 'Naskah Memerlukan Revisi ✏️',
                            message: `Naskah "${updated.title}" memerlukan perbaikan dari Tim Redaksi: ${updated.reviewerNotes || 'Lihat detail di tab Pengajuan Naskah.'}`,
                        },
                        approved: {
                            title: 'Naskah Anda Disetujui! 🎉',
                            message: `Selamat! Naskah "${updated.title}" telah disetujui Tim Redaksi dan akan segera masuk ke tahap produksi penerbitan.`,
                        },
                        rejected: {
                            title: 'Status Pengajuan Naskah',
                            message: `Naskah "${updated.title}" belum dapat dilanjutkan. Catatan: ${updated.reviewerNotes || '-'}`,
                        },
                    };
                    const info = notifMap[status];
                    if (info) {
                        await db.insert(notifications).values({
                            userId: updated.authorId,
                            type: `manuscript_${status}`,
                            title: info.title,
                            message: info.message,
                        });
                    }
                } catch (notifErr) {
                    console.warn("[manuscript.updateStatus] Notif gagal:", notifErr);
                }
            }

            res.json(updated);
        } catch (error) {
            console.error("SipenaManuscriptsController.updateStatus error:", error);
            res.status(500).json({ error: "Failed to update manuscript status" });
        }
    },
    resubmit: async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            const userId = req.user?.id;
            if (!userId) {
                return res.status(401).json({ error: "Silakan login terlebih dahulu." });
            }

            const existing = await db.query.manuscripts.findFirst({
                where: eq(manuscripts.id, id)
            });
            if (!existing) {
                return res.status(404).json({ error: "Naskah tidak ditemukan." });
            }
            if (existing.authorId !== userId) {
                return res.status(403).json({ error: "Anda tidak memiliki akses untuk memperbarui naskah ini." });
            }

            const { fileUrl, title } = req.body;
            if (!fileUrl || !String(fileUrl).trim()) {
                return res.status(400).json({ error: "Tautan berkas revisi wajib diisi." });
            }

            const [updated] = await db.update(manuscripts)
                .set({
                    fileUrl: String(fileUrl).trim(),
                    title: title && String(title).trim() ? String(title).trim() : existing.title,
                    status: "pending",
                    updatedAt: new Date(),
                })
                .where(eq(manuscripts.id, id))
                .returning();

            res.json(updated);
        } catch (error) {
            console.error("SipenaManuscriptsController.resubmit error:", error);
            res.status(500).json({ error: "Gagal mengirim ulang revisi naskah." });
        }
    },
    getTracking: async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            const userId = req.user?.id;
            const isStaff = req.user?.role === "admin" || req.user?.role === "personil" || req.user?.role === "pegawai" || req.user?.role === "reviewer";

            const m = await db.query.manuscripts.findFirst({
                where: eq(manuscripts.id, id),
                with: { author: true, project: true }
            });
            if (!m) {
                return res.status(404).json({ error: "Naskah tidak ditemukan." });
            }
            if (!isStaff && m.authorId !== userId) {
                return res.status(403).json({ error: "Akses ditolak." });
            }

            // Cari proyek terkait (prioritas m.projectId, fallback judul sama persis)
            let projectId = m.projectId;
            let projectTitle = m.project?.title || m.title;
            if (!projectId) {
                const matchedProject = await db.query.projects.findFirst({
                    where: sql`LOWER(TRIM(${projects.title})) = LOWER(TRIM(${m.title}))`
                });
                if (matchedProject) {
                    projectId = matchedProject.id;
                    projectTitle = matchedProject.title;
                }
            }

            let projectTracking: any = null;
            if (projectId) {
                const projStages = await db.query.stages.findMany({
                    where: eq(stages.projectId, projectId),
                    orderBy: (s, { asc }) => [asc(s.order)],
                    with: {
                        pj: { columns: { id: true, name: true } }
                    }
                });

                if (projStages.length > 0) {
                    const totalStages = projStages.length;
                    const doneStages = projStages.filter(s => s.status === 'done' || s.status === 'archived').length;
                    const activeStage = projStages.find(s => ['active', 'review', 'revision'].includes(s.status || '')) || null;
                    const progress = Math.round((doneStages / totalStages) * 100);

                    projectTracking = {
                        projectId,
                        projectTitle,
                        totalStages,
                        doneStages,
                        progress,
                        currentStageLabel: activeStage ? activeStage.label : (doneStages === totalStages ? 'Semua Tahapan Selesai' : 'Menunggu Penjadwalan'),
                        stages: projStages.map(s => ({
                            id: s.id,
                            order: s.order,
                            label: s.label,
                            status: s.status || 'draft',
                            progress: s.progress || 0,
                            deadline: s.deadline ? new Date(s.deadline).toISOString() : null,
                            updatedAt: (s.approvedAt || s.submittedAt) ? new Date((s.approvedAt || s.submittedAt)!).toISOString() : null,
                            submittedAt: s.submittedAt ? new Date(s.submittedAt).toISOString() : null,
                            approvedAt: s.approvedAt ? new Date(s.approvedAt).toISOString() : null,
                            revisionReason: s.revisionReason || null,
                            revisionCount: s.revisionCount || 0,
                            notes: Array.isArray(s.notes)
                                ? s.notes.map((n: any) => ({
                                    from: n?.from || 'Tim Redaksi',
                                    text: n?.text || '',
                                    time: n?.time || '',
                                }))
                                : [],
                            pjName: s.pj?.name || null,
                        }))
                    };
                }
            }

            res.json({
                manuscriptId: m.id,
                status: m.status,
                reviewerNotes: m.reviewerNotes || '',
                projectId,
                projectTracking,
            });
        } catch (error) {
            console.error("SipenaManuscriptsController.getTracking error:", error);
            res.status(500).json({ error: "Gagal mengambil detail pelacakan naskah." });
        }
    }
};

// Helper: cek apakah klaim sertifikat sedang aktif (otomatis 15 menit sebelum acara usai atau sakelar admin)
