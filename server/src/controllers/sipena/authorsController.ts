import crypto from "crypto";
import { Request, Response } from "express";
import fs from "fs";
import path from "path";
import { db } from "../../db";
import { appSettings, books, bookAuthors, manuscripts, events, eventParticipants, bookRatings, bookDownloads, bookReads, users, notifications, sessions, projects, stages } from "../../db/schema";
import { eq, and, sql, desc, asc, ilike, or, count, inArray, notInArray } from "drizzle-orm";
import { writeAuditLog } from "../../services/logService";
import { ProjectService } from "../../services/projectService";


function saveAvatarIfBase64(imageStr: any, userId: string): string | undefined {
    if (!imageStr || typeof imageStr !== "string") return imageStr;
    if (imageStr.startsWith("data:image/")) {
        try {
            const matches = imageStr.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
            if (matches) {
                const rawExt = matches[1].toLowerCase();
                const ext = rawExt === "jpeg" ? ".jpg" : `.${rawExt}`;
                const buffer = Buffer.from(matches[2], "base64");
                const avatarsDir = path.join(process.cwd(), "uploads", "avatars");
                if (!fs.existsSync(avatarsDir)) {
                    fs.mkdirSync(avatarsDir, { recursive: true });
                }
                const filename = `avatar-${userId}-${Date.now()}${ext}`;
                fs.writeFileSync(path.join(avatarsDir, filename), buffer);
                return `/api/uploads/avatars/${filename}`;
            }
        } catch (err) {
            console.error("Failed to decode base64 avatar in sipenaController:", err);
        }
    }
    return imageStr;
}

export const SipenaAuthorsController = {
    getAll: async (req: Request, res: Response) => {
        try {
            const limitParam = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
            const limitClause = limitParam && !isNaN(limitParam) && limitParam > 0 ? sql`LIMIT ${limitParam}` : sql``;

            const result: any = await db.execute(sql`
                SELECT
                  u.id,
                  u.name,
                  u.email,
                  u.role,
                  u.bio,
                  u.profesi,
                  u.domisili,
                  u.website,
                  u.image,
                  u.karya_eksternal,
                  COUNT(DISTINCT b.id)::int AS total_books
                FROM "user" u
                LEFT JOIN book_authors ba
                  ON ba.user_id = u.id AND ba.status = 'approved'
                LEFT JOIN books b
                  ON (b.id = ba.book_id OR b.author_id = u.id)
                WHERE u.role = 'penulis'
                GROUP BY u.id, u.name, u.email, u.role, u.bio, u.profesi, u.domisili, u.website, u.image, u.karya_eksternal
                ORDER BY total_books DESC, (u.image IS NOT NULL) DESC, u.name ASC
                ${limitClause};
            `);

            const cleanBio = (text: string | null) => {
                if (!text) return "";
                return text.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
            };

            const rows = (result.rows || []).map((row: any) => ({
                id: row.id,
                name: row.name,
                email: row.email,
                role: row.role,
                bio: row.bio,
                bioPreview: cleanBio(row.bio),
                profesi: row.profesi,
                domisili: row.domisili,
                website: row.website,
                image: row.image,
                karyaEksternal: row.karya_eksternal,
                totalBooks: parseInt(row.total_books, 10) || 0
            }));

            res.json(rows);
        } catch (error) {
            console.error("SipenaAuthorsController.getAll error:", error);
            res.status(500).json({ error: "Failed to fetch authors" });
        }
    },

    getOne: async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            const [author] = await db
                .select({
                    id: users.id,
                    name: users.name,
                    email: users.email,
                    role: users.role,
                    bio: users.bio,
                    profesi: users.profesi,
                    domisili: users.domisili,
                    website: users.website,
                    image: users.image,
                    karyaEksternal: users.karyaEksternal,
                })
                .from(users)
                .where(eq(users.id, id))
                .limit(1);

            if (!author) {
                return res.status(404).json({ error: "Author not found" });
            }

            // STRICT ID ONLY: Hanya tampilkan buku yang tertaut pasti via books.author_id atau book_authors (status = 'approved').
            // Menghilangkan 100% risiko salah tempel karya akibat kemiripan/kesamaan nama penulis.
            const approvedLinks = await db
                .select({ bookId: bookAuthors.bookId })
                .from(bookAuthors)
                .where(and(eq(bookAuthors.userId, id), eq(bookAuthors.status, "approved")));

            const approvedBookIds = approvedLinks.map(l => l.bookId);

            const perpusnasWorks = await db.query.books.findMany({
                where: approvedBookIds.length > 0
                    ? or(eq(books.authorId, id), inArray(books.id, approvedBookIds))
                    : eq(books.authorId, id),
                orderBy: (b, { desc }) => [desc(b.createdAt)]
            });

            res.json({
                ...author,
                perpusnasWorks
            });
        } catch (error) {
            console.error("SipenaAuthorsController.getOne error:", error);
            res.status(500).json({ error: "Failed to fetch author" });
        }
    },

    // Penulis melihat daftar buku Perpusnas Press yang sudah tertaut / diajukan klaimnya
    getMyBookClaims: async (req: Request, res: Response) => {
        try {
            const userId = req.user?.id;
            if (!userId) return res.status(401).json({ error: "Unauthorized" });

            const claimRows = await db
                .select({
                    id: bookAuthors.id,
                    bookId: bookAuthors.bookId,
                    status: bookAuthors.status,
                    claimedBy: bookAuthors.claimedBy,
                    notes: bookAuthors.notes,
                    createdAt: bookAuthors.createdAt,
                    updatedAt: bookAuthors.updatedAt,
                    bookTitle: books.title,
                    bookAuthorName: books.authorName,
                    bookPublishYear: books.year,
                    bookCoverUrl: books.coverUrl,
                    bookCategory: books.category,
                })
                .from(bookAuthors)
                .innerJoin(books, eq(bookAuthors.bookId, books.id))
                .where(eq(bookAuthors.userId, userId))
                .orderBy(desc(bookAuthors.updatedAt));

            // Juga sertakan buku yang langsung terhubung lewat books.author_id jika belum ada di book_authors
            const directBooks = await db.query.books.findMany({
                where: eq(books.authorId, userId),
                orderBy: (b, { desc }) => [desc(b.createdAt)],
            });

            const existingBookIds = new Set(claimRows.map(r => r.bookId));
            const merged = [...claimRows];
            for (const b of directBooks) {
                if (!existingBookIds.has(b.id)) {
                    merged.push({
                        id: `direct-${b.id}`,
                        bookId: b.id,
                        status: "approved",
                        claimedBy: "system",
                        notes: null,
                        createdAt: b.createdAt,
                        updatedAt: b.updatedAt,
                        bookTitle: b.title,
                        bookAuthorName: b.authorName,
                        bookPublishYear: b.year,
                        bookCoverUrl: b.coverUrl,
                        bookCategory: b.category,
                    });
                }
            }

            res.json(merged);
        } catch (error) {
            console.error("SipenaAuthorsController.getMyBookClaims error:", error);
            res.status(500).json({ error: "Gagal mengambil daftar klaim karya" });
        }
    },

    // Penulis mengajukan klaim buku dari katalog Perpusnas Press (status = 'pending', menunggu persetujuan Admin)
    claimBook: async (req: Request, res: Response) => {
        try {
            const userId = req.user?.id;
            if (!userId) return res.status(401).json({ error: "Unauthorized" });

            const { bookId, notes } = req.body || {};
            if (!bookId) return res.status(400).json({ error: "bookId wajib diisi" });

            const targetBook = await db.query.books.findFirst({ where: eq(books.id, bookId) });
            if (!targetBook) return res.status(404).json({ error: "Buku tidak ditemukan di katalog" });

            if (targetBook.authorId === userId) {
                return res.status(400).json({ error: "Buku ini sudah terhubung dengan profil Anda." });
            }

            const existing = await db.query.bookAuthors.findFirst({
                where: and(eq(bookAuthors.bookId, bookId), eq(bookAuthors.userId, userId)),
            });

            if (existing) {
                if (existing.status === "approved") {
                    return res.status(400).json({ error: "Buku ini sudah terverifikasi di profil Anda." });
                }
                if (existing.status === "pending") {
                    return res.status(400).json({ error: "Klaim untuk buku ini sedang menunggu persetujuan Admin." });
                }
                // Jika sebelumnya ditolak, izinkan pengajuan ulang
                const [reclaimed] = await db
                    .update(bookAuthors)
                    .set({ status: "pending", claimedBy: "author", notes: notes || null, updatedAt: new Date() })
                    .where(eq(bookAuthors.id, existing.id))
                    .returning();
                return res.status(200).json({ message: "Pengajuan ulang klaim karya berhasil dikirim. Menunggu persetujuan Admin.", claim: reclaimed });
            }

            const [created] = await db
                .insert(bookAuthors)
                .values({
                    bookId,
                    userId,
                    status: "pending",
                    claimedBy: "author",
                    notes: notes || null,
                })
                .returning();

            res.status(201).json({
                message: "Klaim karya berhasil diajukan dan sedang menunggu persetujuan Admin.",
                claim: created,
            });
        } catch (error) {
            console.error("SipenaAuthorsController.claimBook error:", error);
            res.status(500).json({ error: "Gagal mengajukan klaim karya" });
        }
    },

    // Penulis membatalkan klaim pending atau melepas tautan buku dari profilnya
    removeMyBookClaim: async (req: Request, res: Response) => {
        try {
            const userId = req.user?.id;
            if (!userId) return res.status(401).json({ error: "Unauthorized" });

            const bookId = req.params.bookId as string;
            await db.delete(bookAuthors).where(and(eq(bookAuthors.bookId, bookId), eq(bookAuthors.userId, userId)));
            await db.update(books).set({ authorId: null, updatedAt: new Date() }).where(and(eq(books.id, bookId), eq(books.authorId, userId)));

            res.json({ message: "Tautan karya berhasil dihapus dari profil Anda." });
        } catch (error) {
            console.error("SipenaAuthorsController.removeMyBookClaim error:", error);
            res.status(500).json({ error: "Gagal menghapus tautan karya" });
        }
    },

    // Admin melihat daftar klaim karya penulis
    getAdminBookClaims: async (req: Request, res: Response) => {
        try {
            const statusFilter = (req.query.status as string) || "all";

            const baseQuery = db
                .select({
                    id: bookAuthors.id,
                    bookId: bookAuthors.bookId,
                    userId: bookAuthors.userId,
                    status: bookAuthors.status,
                    claimedBy: bookAuthors.claimedBy,
                    notes: bookAuthors.notes,
                    createdAt: bookAuthors.createdAt,
                    updatedAt: bookAuthors.updatedAt,
                    bookTitle: books.title,
                    bookAuthorName: books.authorName,
                    bookPublishYear: books.year,
                    bookCoverUrl: books.coverUrl,
                    authorName: users.name,
                    authorEmail: users.email,
                    authorImage: users.image,
                    authorRole: users.role,
                })
                .from(bookAuthors)
                .innerJoin(books, eq(bookAuthors.bookId, books.id))
                .innerJoin(users, eq(bookAuthors.userId, users.id));

            const rows = statusFilter && statusFilter !== "all"
                ? await baseQuery.where(eq(bookAuthors.status, statusFilter)).orderBy(desc(bookAuthors.createdAt))
                : await baseQuery.orderBy(desc(bookAuthors.createdAt));

            res.json(rows);
        } catch (error) {
            console.error("SipenaAuthorsController.getAdminBookClaims error:", error);
            res.status(500).json({ error: "Gagal mengambil data klaim karya penulis" });
        }
    },

    // Admin menyetujui atau menolak klaim karya penulis
    reviewBookClaim: async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            const { status, notes } = req.body || {};

            if (!["approved", "rejected"].includes(status)) {
                return res.status(400).json({ error: "Status harus 'approved' atau 'rejected'" });
            }

            const existing = await db.query.bookAuthors.findFirst({ where: eq(bookAuthors.id, id) });
            if (!existing) return res.status(404).json({ error: "Data klaim tidak ditemukan" });

            const [updated] = await db
                .update(bookAuthors)
                .set({
                    status,
                    notes: notes !== undefined ? notes : existing.notes,
                    updatedAt: new Date(),
                })
                .where(eq(bookAuthors.id, id))
                .returning();

            const [targetBook, targetUser] = await Promise.all([
                db.query.books.findFirst({ where: eq(books.id, existing.bookId) }),
                db.query.users.findFirst({ where: eq(users.id, existing.userId) }),
            ]);

            if (status === "approved" && targetUser && ["pengunjung", "user", "calon_penulis"].includes(targetUser.role || "")) {
                await db.update(users).set({ role: "penulis", updatedAt: new Date() }).where(eq(users.id, targetUser.id));
            }

            try {
                await db.insert(notifications).values({
                    userId: existing.userId,
                    type: status === "approved" ? "approved" : "revision",
                    title: status === "approved" ? "Klaim Karya Disetujui" : "Klaim Karya Ditolak",
                    message: status === "approved"
                        ? `Klaim karya Anda untuk buku "${targetBook?.title || 'Terbitan Perpusnas Press'}" telah disetujui Admin dan kini tampil di halaman profil penulis.`
                        : `Klaim karya Anda untuk buku "${targetBook?.title || 'Terbitan Perpusnas Press'}" ditolak oleh Admin.${notes ? ` Catatan: ${notes}` : ''}`,
                });
            } catch {
                // non-fatal notification failure
            }

            writeAuditLog({
                userId: req.user?.id,
                action: "update_user",
                target: targetBook?.title || existing.bookId,
                targetId: existing.id,
                meta: { claimStatus: status, authorName: targetUser?.name, notes },
                ipAddress: req.ip,
            });

            res.json({ message: status === "approved" ? "Klaim karya disetujui." : "Klaim karya ditolak.", claim: updated });
        } catch (error) {
            console.error("SipenaAuthorsController.reviewBookClaim error:", error);
            res.status(500).json({ error: "Gagal memproses verifikasi klaim karya" });
        }
    },

    submitRequest: async (req: Request, res: Response) => {
        try {
            const userId = req.user?.id;
            if (!userId) {
                return res.status(401).json({ error: "Silakan login terlebih dahulu" });
            }

            const {
                bio, profesi, domisili, website, karyaEksternal, image, fotoProfil, token, name, namaLengkap,
                tempatLahir, tanggalLahir, pekerjaan, instansi, alamat, alamatLengkap,
                provinsi, kota, kecamatan, kelurahan, phone
            } = req.body;

            const isInstantToken = token && typeof token === "string" && token.trim().toUpperCase() === "PERPUSNAS-PENULIS-2026";
            const newRole = isInstantToken ? "penulis" : "calon_penulis";

            const updateData: Record<string, any> = {
                role: newRole,
                status: "active", // Tetap active agar pengguna tidak terkunci saat login ulang sambil menunggu review
                updatedAt: new Date()
            };

            const authorName = name || namaLengkap;
            if (authorName) updateData.name = authorName;
            if (bio !== undefined) updateData.bio = bio;
            if (profesi !== undefined) updateData.profesi = profesi;
            if (domisili !== undefined) updateData.domisili = domisili;
            if (website !== undefined) updateData.website = website;

            if (karyaEksternal !== undefined) {
                let parsed = karyaEksternal;
                if (typeof parsed === "string") {
                    try { parsed = JSON.parse(parsed); } catch (e) {}
                }
                updateData.karyaEksternal = parsed;
            }

            const rawImage = image || fotoProfil;
            if (rawImage !== undefined) {
                updateData.image = saveAvatarIfBase64(rawImage, userId);
            }

            // Biodata fields
            if (tempatLahir !== undefined) updateData.tempatLahir = tempatLahir;
            if (tanggalLahir !== undefined) updateData.tanggalLahir = tanggalLahir;
            if (pekerjaan !== undefined) updateData.pekerjaan = pekerjaan;
            if (instansi !== undefined) updateData.instansi = instansi;
            if (alamatLengkap !== undefined) updateData.alamatLengkap = alamatLengkap;
            else if (alamat !== undefined) updateData.alamatLengkap = alamat;
            if (provinsi !== undefined) updateData.provinsi = provinsi;
            if (kota !== undefined) updateData.kota = kota;
            if (kecamatan !== undefined) updateData.kecamatan = kecamatan;
            if (kelurahan !== undefined) updateData.kelurahan = kelurahan;
            if (phone !== undefined) updateData.phone = phone;

            const [updated] = await db
                .update(users)
                .set(updateData)
                .where(eq(users.id, userId))
                .returning();

            // Kirim notifikasi ke seluruh Admin/Reviewer aktif jika ada pengajuan verifikasi penulis baru
            if (!isInstantToken && updated) {
                try {
                    const adminUsers = await db.query.users.findMany({
                        where: and(
                            eq(users.status, "active"),
                            or(eq(users.role, "admin"), eq(users.isReviewer, true))
                        ),
                        columns: { id: true },
                    });
                    for (const adm of adminUsers) {
                        await db.insert(notifications).values({
                            userId: adm.id,
                            type: "author_request",
                            title: "Pengajuan Verifikasi Penulis Baru",
                            message: `${updated.name || updated.email} mengajukan verifikasi sebagai Penulis Resmi Perpusnas Press. Silakan tinjau di Admin SiPena → Pengguna → Pengunjung.`,
                        });
                    }
                } catch (notifErr) {
                    console.warn("[SipenaAuthorsController.submitRequest] Gagal mengirim notifikasi ke admin:", notifErr);
                }
            }

            res.json({
                success: true,
                role: updated.role,
                status: updated.status,
                user: updated,
                isVerifiedAuthor: updated.role === "penulis",
                instantApproved: isInstantToken,
                message: isInstantToken 
                    ? "Selamat! Akun Anda berhasil diverifikasi secara instan sebagai Penulis Resmi." 
                    : "Pengajuan verifikasi penulis berhasil dikirim dan sedang ditinjau oleh tim redaksi."
            });
        } catch (error) {
            console.error("SipenaAuthorsController.submitRequest error:", error);
            res.status(500).json({ error: "Failed to submit author verification" });
        }
    },

    updateAuthorProfile: async (req: Request, res: Response) => {
        try {
            const userId = req.user?.id;
            if (!userId) {
                return res.status(401).json({ error: "Unauthorized" });
            }

            const {
                bio, profesi, domisili, website, karyaEksternal, image, fotoProfil, name, namaLengkap,
                tempatLahir, tanggalLahir, pekerjaan, status, instansi, alamat, alamatLengkap,
                provinsi, kota, kecamatan, kelurahan, phone
            } = req.body;

            const updateData: Record<string, any> = {
                updatedAt: new Date()
            };

            const authorName = name || namaLengkap;
            if (authorName !== undefined) updateData.name = authorName;
            if (bio !== undefined) updateData.bio = bio;
            if (profesi !== undefined) updateData.profesi = profesi;
            if (domisili !== undefined) updateData.domisili = domisili;
            if (website !== undefined) updateData.website = website;

            if (karyaEksternal !== undefined) {
                let parsed = karyaEksternal;
                if (typeof parsed === "string") {
                    try { parsed = JSON.parse(parsed); } catch (e) {}
                }
                updateData.karyaEksternal = parsed;
            }

            const rawImage = image || fotoProfil;
            if (rawImage !== undefined) {
                updateData.image = saveAvatarIfBase64(rawImage, userId);
            }

            // Biodata fields
            if (tempatLahir !== undefined) updateData.tempatLahir = tempatLahir;
            if (tanggalLahir !== undefined) updateData.tanggalLahir = tanggalLahir;
            if (pekerjaan !== undefined) updateData.pekerjaan = pekerjaan;
            if (instansi !== undefined) updateData.instansi = instansi;
            if (alamatLengkap !== undefined) updateData.alamatLengkap = alamatLengkap;
            else if (alamat !== undefined) updateData.alamatLengkap = alamat;
            if (provinsi !== undefined) updateData.provinsi = provinsi;
            if (kota !== undefined) updateData.kota = kota;
            if (kecamatan !== undefined) updateData.kecamatan = kecamatan;
            if (kelurahan !== undefined) updateData.kelurahan = kelurahan;
            if (phone !== undefined) updateData.phone = phone;

            const [updated] = await db
                .update(users)
                .set(updateData)
                .where(eq(users.id, userId))
                .returning();

            res.json({
                success: true,
                user: updated
            });
        } catch (error) {
            console.error("SipenaAuthorsController.updateAuthorProfile error:", error);
            res.status(500).json({ error: "Failed to update author profile" });
        }
    }
};

// ── LAPORAN TERPADU SIPENA (Katalog Buku, Manajemen Naskah, Pengguna, Kegiatan) ──
