import crypto from "crypto";
import { Request, Response } from "express";
import fs from "fs";
import path from "path";
import { db } from "../../db";
import { appSettings, books, bookAuthors, manuscripts, events, eventParticipants, bookRatings, bookDownloads, bookReads, users, notifications, sessions, projects, stages } from "../../db/schema";
import { eq, and, sql, desc, asc, ilike, or, count, inArray, notInArray } from "drizzle-orm";
import { writeAuditLog } from "../../services/logService";
import { ProjectService } from "../../services/projectService";


async function resolveBookId(id: string): Promise<string | null> {
    if (!id) return null;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    if (isUuid) {
        const book = await db.query.books.findFirst({
            where: eq(books.id, id),
            columns: { id: true }
        });
        return book ? book.id : null;
    }

    // Try numeric index (e.g. "1" -> 1st book, "2" -> 2nd book)
    const num = parseInt(id, 10);
    if (!isNaN(num) && num > 0) {
        const list = await db.query.books.findMany({
            orderBy: (b, { asc }) => [asc(b.createdAt)],
            limit: 1,
            offset: num - 1,
            columns: { id: true }
        });
        if (list[0]) return list[0].id;
    }

    // Fallback: search first book
    const fallback = await db.query.books.findFirst({
        orderBy: (b, { asc }) => [asc(b.createdAt)],
        columns: { id: true }
    });
    return fallback ? fallback.id : null;
}

// ── KATALOG BUKU ──
export const SipenaBooksController = {
    getStats: async (req: Request, res: Response) => {
        try {
            const allBooks = await db.query.books.findMany({
                orderBy: (b, { desc }) => [desc(b.createdAt)]
            });

            // Klasifikasi kategori publikasi khusus (case-insensitive & trimmed)
            const isPedoman = (cat: string) => ['pedoman / standar', 'pedoman / standard', 'pedoman', 'standar'].includes(cat);
            const isProsiding = (cat: string) => cat === 'prosiding';
            const isLaporan = (cat: string) => cat === 'laporan';
            const isJurnal = (cat: string) => ['majalah / jurnal', 'majalah', 'jurnal'].includes(cat);

            let pedomanCount = 0;
            let prosidingCount = 0;
            let laporanCount = 0;
            let jurnalCount = 0;

            const now = new Date();
            const currentMonth = now.getMonth();
            const currentYear = now.getFullYear();

            let pedomanThisMonth = 0;
            let prosidingThisMonth = 0;
            let laporanThisMonth = 0;
            let jurnalThisMonth = 0;
            let bukuThisMonth = 0;

            const downloadsByYearMap: Record<string, number> = {};
            const bookYearsSet = new Set<number>();

            allBooks.forEach(b => {
                const cat = (b.category || '').trim().toLowerCase();
                const createdAt = b.createdAt ? new Date(b.createdAt) : null;
                const isThisMonth = createdAt && createdAt.getMonth() === currentMonth && createdAt.getFullYear() === currentYear;

                if (isThisMonth) bukuThisMonth++;

                if (isPedoman(cat)) {
                    pedomanCount++;
                    if (isThisMonth) pedomanThisMonth++;
                } else if (isProsiding(cat)) {
                    prosidingCount++;
                    if (isThisMonth) prosidingThisMonth++;
                } else if (isLaporan(cat)) {
                    laporanCount++;
                    if (isThisMonth) laporanThisMonth++;
                } else if (isJurnal(cat)) {
                    jurnalCount++;
                    if (isThisMonth) jurnalThisMonth++;
                }

                if (b.year) {
                    bookYearsSet.add(b.year);
                }

                // Agregasi unduhan per tahun
                const yr = b.year ? String(b.year) : (createdAt ? String(createdAt.getFullYear()) : String(currentYear));
                downloadsByYearMap[yr] = (downloadsByYearMap[yr] || 0) + (b.downloadCount || 0);
            });

            // Total buku adalah seluruh koleksi katalog riil di database
            const totalBukuCount = allBooks.length;

            // Hitung Total Penulis:
            // 1. Pengguna terdaftar dengan role = 'penulis'
            const authorUsers = await db
                .select({
                    id: users.id,
                    name: users.name,
                    createdAt: users.createdAt
                })
                .from(users)
                .where(eq(users.role, "penulis"));

            // 2. Semua nama penulis unik dari katalog buku
            const distinctBookAuthors = new Set<string>();
            allBooks.forEach(b => {
                if (b.authorName && b.authorName.trim()) {
                    distinctBookAuthors.add(b.authorName.trim().toLowerCase());
                }
            });

            // Gabungkan author unik (penulis terdaftar + penulis terbitan buku)
            const uniqueAuthorPool = new Set<string>(distinctBookAuthors);
            let authorsThisMonth = 0;
            authorUsers.forEach(u => {
                if (u.name && u.name.trim()) {
                    uniqueAuthorPool.add(u.name.trim().toLowerCase());
                }
                if (u.createdAt) {
                    const cDate = new Date(u.createdAt);
                    if (cDate.getMonth() === currentMonth && cDate.getFullYear() === currentYear) {
                        authorsThisMonth++;
                    }
                }
            });

            const totalAuthorsCount = Math.max(uniqueAuthorPool.size, authorUsers.length);

            // Daftar 5 buku terbaru
            const recentBooks = allBooks.slice(0, 5).map(b => ({
                id: b.id,
                judul: b.title,
                penulis: b.authorName || 'Penulis Anonim',
                kategori: b.category || 'Umum',
                status: 'Terbit',
                tanggal: b.createdAt ? new Date(b.createdAt).toISOString() : new Date().toISOString()
            }));

            // Daftar 5 pengguna terdaftar terbaru
            const recentUsersRaw = await db
                .select({
                    id: users.id,
                    name: users.name,
                    email: users.email,
                    role: users.role,
                    createdAt: users.createdAt
                })
                .from(users)
                .orderBy(desc(users.createdAt))
                .limit(5);

            const recentUsers = recentUsersRaw.map(u => ({
                id: u.id,
                nama: u.name,
                email: u.email,
                role: u.role === 'penulis' ? 'Penulis'
                    : u.role === 'calon_penulis' ? 'Calon Penulis'
                    : u.role === 'admin' ? 'Super Admin'
                    : u.role === 'personil' ? 'Personil'
                    : 'Pengunjung',
                tanggal: u.createdAt ? new Date(u.createdAt).toISOString() : new Date().toISOString()
            }));

            // 6 Kartu Statistik Live sesuai susunan UI di AdminDashboard
            const stats = [
                {
                    label: 'Total Buku',
                    value: totalBukuCount,
                    sub: `+${bukuThisMonth} bulan ini`,
                    cls: 'stat-card--blue',
                    type: 'buku'
                },
                {
                    label: 'Pedoman / Standar',
                    value: pedomanCount,
                    sub: `+${pedomanThisMonth} bulan ini`,
                    cls: 'stat-card--amber',
                    type: 'pedoman'
                },
                {
                    label: 'Prosiding',
                    value: prosidingCount,
                    sub: `+${prosidingThisMonth} bulan ini`,
                    cls: 'stat-card--red',
                    type: 'prosiding'
                },
                {
                    label: 'Laporan',
                    value: laporanCount,
                    sub: `+${laporanThisMonth} bulan ini`,
                    cls: 'stat-card--green',
                    type: 'laporan'
                },
                {
                    label: 'Majalah / Jurnal',
                    value: jurnalCount,
                    sub: `+${jurnalThisMonth} bulan ini`,
                    cls: 'stat-card--teal',
                    type: 'jurnal'
                },
                {
                    label: 'Total Penulis',
                    value: totalAuthorsCount,
                    sub: `+${authorsThisMonth} bulan ini`,
                    cls: 'stat-card--purple',
                    type: 'penulis'
                }
            ];

            // Tahun terpilih untuk grafik bulanan
            const requestedYear = req.query.year ? parseInt(req.query.year as string, 10) : new Date().getFullYear();
            const selectedYear = isNaN(requestedYear) ? new Date().getFullYear() : requestedYear;
            
            const dbYears = Array.from(bookYearsSet).filter(y => y >= 2015 && y <= currentYear + 1).sort((a, b) => b - a);
            const availableYears = dbYears.length > 0 ? dbYears : [2026, 2025, 2024, 2023, 2022, 2021, 2020];
            if (!availableYears.includes(selectedYear)) {
                availableYears.unshift(selectedYear);
            }

            // Agregasi jumlah baca & download per bulan untuk tahun yang dipilih
            const monthlyReadsDb = await db
                .select({
                    month: sql<number>`EXTRACT(MONTH FROM ${bookReads.createdAt})::int`,
                    count: count()
                })
                .from(bookReads)
                .where(sql`EXTRACT(YEAR FROM ${bookReads.createdAt}) = ${selectedYear}`)
                .groupBy(sql`EXTRACT(MONTH FROM ${bookReads.createdAt})`);

            const monthlyDownloadsDb = await db
                .select({
                    month: sql<number>`EXTRACT(MONTH FROM ${bookDownloads.downloadedAt})::int`,
                    count: count()
                })
                .from(bookDownloads)
                .where(sql`EXTRACT(YEAR FROM ${bookDownloads.downloadedAt}) = ${selectedYear}`)
                .groupBy(sql`EXTRACT(MONTH FROM ${bookDownloads.downloadedAt})`);

            const readsMap = new Map<number, number>();
            monthlyReadsDb.forEach(r => readsMap.set(Number(r.month), Number(r.count || 0)));

            const dlMap = new Map<number, number>();
            monthlyDownloadsDb.forEach(d => dlMap.set(Number(d.month), Number(d.count || 0)));

            const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

            // Data grafik bulanan 100% riil dari database (tanpa baseline fiktif)
            const monthlyChartData = MONTH_NAMES.map((name, idx) => {
                const monthNum = idx + 1;
                const realReads = readsMap.get(monthNum) || 0;
                const realDls = dlMap.get(monthNum) || 0;
                return {
                    month: name,
                    dibaca: realReads,
                    diunduh: realDls,
                };
            });

            // 10 Teratas Buku yang Sering Diunduh (Seminggu Terakhir)
            const weeklyDownloadsRaw = await db
                .select({
                    bookId: bookDownloads.bookId,
                    count: count()
                })
                .from(bookDownloads)
                .where(sql`${bookDownloads.downloadedAt} >= NOW() - INTERVAL '7 days'`)
                .groupBy(bookDownloads.bookId);

            const weeklyDlMap = new Map<string, number>();
            weeklyDownloadsRaw.forEach(w => weeklyDlMap.set(w.bookId, Number(w.count || 0)));

            const topDownloadedBooks = allBooks
                .map(b => {
                    const weeklyCount = weeklyDlMap.get(b.id) || 0;
                    return {
                        id: b.id,
                        judul: b.title,
                        penulis: b.authorName || 'Penulis Anonim',
                        kategori: b.category || 'Umum',
                        coverUrl: b.coverUrl,
                        unduhanMingguIni: weeklyCount,
                        unduhanTotal: b.downloadCount || 0,
                        ratingAvg: b.ratingAvg || 0
                    };
                })
                .sort((a, b) => {
                    if (b.unduhanMingguIni !== a.unduhanMingguIni) {
                        return b.unduhanMingguIni - a.unduhanMingguIni;
                    }
                    return b.unduhanTotal - a.unduhanTotal;
                })
                .slice(0, 10);

            // 10 Teratas Buku yang Sering Dibaca
            const topReadBooks = allBooks
                .map(b => ({
                    id: b.id,
                    judul: b.title,
                    penulis: b.authorName || 'Penulis Anonim',
                    kategori: b.category || 'Umum',
                    coverUrl: b.coverUrl,
                    pembacaTotal: b.readCount || 0,
                    unduhanTotal: b.downloadCount || 0,
                    ratingAvg: b.ratingAvg || 0,
                    ratingCount: b.ratingCount || 0
                }))
                .sort((a, b) => b.pembacaTotal - a.pembacaTotal)
                .slice(0, 10);

            // Pengguna Paling Aktif di SiPena (Masuk, Baca, Unduh)
            const activeUsersRaw = await db
                .select({
                    id: users.id,
                    name: users.name,
                    email: users.email,
                    role: users.role,
                    image: users.image,
                    loginCount: sql<number>`(SELECT COUNT(*)::int FROM "session" s WHERE s.user_id = "user"."id")`,
                    readCount: sql<number>`(SELECT COUNT(*)::int FROM book_reads br WHERE br.user_id = "user"."id")`,
                    downloadCount: sql<number>`(SELECT COUNT(*)::int FROM book_downloads bd WHERE bd.user_id = "user"."id")`,
                    lastActive: sql<Date | null>`(SELECT MAX(s.created_at) FROM "session" s WHERE s.user_id = "user"."id")`
                })
                .from(users);

            const topActiveUsers = activeUsersRaw
                .map(u => {
                    const logins = Number(u.loginCount || 0);
                    const reads = Number(u.readCount || 0);
                    const downloads = Number(u.downloadCount || 0);
                    const activityScore = (logins * 1) + (reads * 2) + (downloads * 3);
                    return {
                        id: u.id,
                        nama: u.name,
                        email: u.email,
                        role: u.role === 'penulis' ? 'Penulis'
                            : u.role === 'calon_penulis' ? 'Calon Penulis'
                            : u.role === 'admin' ? 'Super Admin'
                            : u.role === 'personil' ? 'Personil'
                            : 'Pengunjung',
                        image: u.image,
                        loginCount: logins,
                        readCount: reads,
                        downloadCount: downloads,
                        activityScore,
                        lastActive: u.lastActive ? new Date(u.lastActive).toISOString() : null
                    };
                })
                .sort((a, b) => b.activityScore - a.activityScore)
                .slice(0, 10);

            // Legacy chartData untuk backward compatibility (murni dari database riil)
            const yearsRange = ['2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026'];
            const chartData = yearsRange.map(yr => ({
                year: yr,
                val: downloadsByYearMap[yr] || 0
            }));

            res.json({
                success: true,
                stats,
                selectedYear,
                availableYears,
                monthlyChartData,
                chartData,
                recentBooks,
                recentUsers,
                topDownloadedBooks,
                topReadBooks,
                topActiveUsers
            });
        } catch (error) {
            console.error("[SipenaBooksController.getStats] Error:", error);
            res.status(500).json({ error: "Failed to fetch dashboard stats" });
        }
    },

    getAll: async (req: Request, res: Response) => {
        try {
            const page = req.query.page ? parseInt(req.query.page as string, 10) : null;
            const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 12;
            const search = (req.query.search as string || "").trim();
            const category = (req.query.category as string || "").trim();
            const yearParam = (req.query.year as string || "").trim();
            const sortParam = (req.query.sort as string || "terbaru").trim().toLowerCase();

            const conditions: any[] = [];
            if (search) {
                const searchClauses: any[] = [
                    ilike(books.title, `%${search}%`),
                    ilike(books.authorName, `%${search}%`),
                    ilike(books.category, `%${search}%`),
                    ilike(books.isbn, `%${search}%`),
                    ilike(books.isbnDigital, `%${search}%`),
                    ilike(books.nip, `%${search}%`),
                ];
                if (/^\d{4}$/.test(search)) {
                    searchClauses.push(eq(books.year, parseInt(search, 10)));
                }
                conditions.push(or(...searchClauses));
            }
            if (category && category !== 'Semua') {
                conditions.push(eq(books.category, category));
            }
            if (yearParam && yearParam !== 'ALL' && /^\d{4}$/.test(yearParam)) {
                conditions.push(eq(books.year, parseInt(yearParam, 10)));
            }

            const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

            const orderByFn = (b: any) => {
                if (sortParam === 'terpopuler') return [desc(b.readCount), desc(b.downloadCount), desc(b.createdAt)];
                if (sortParam === 'terbanyak_unduh') return [desc(b.downloadCount), desc(b.createdAt)];
                if (sortParam === 'judul') return [asc(b.title)];
                if (sortParam === 'tahun_terbaru') return [desc(b.year), desc(b.createdAt)];
                return [desc(b.createdAt)];
            };

            // If pagination is requested (page is specified)
            if (page) {
                const offset = (page - 1) * limit;

                const [[totalResult], items, yearsRows] = await Promise.all([
                    db.select({ totalCount: count() }).from(books).where(whereClause),
                    db.query.books.findMany({
                        where: whereClause,
                        orderBy: orderByFn,
                        limit,
                        offset,
                        with: { author: true }
                    }),
                    db.selectDistinct({ year: books.year })
                        .from(books)
                        .where(sql`${books.year} IS NOT NULL`)
                        .orderBy(desc(books.year)),
                ]);

                const total = totalResult?.totalCount || 0;
                const totalPages = Math.ceil(total / limit);
                const availableYears = yearsRows.map(r => r.year).filter((y): y is number => typeof y === 'number');

                // Pencocokan Buku Serupa / Jenis yang Sama berbasis indeks metadata kategori
                let similarBooks: any[] = [];
                let similarMeta: { primaryCategory: string; categories: string[]; totalSimilar: number } | null = null;

                if (search && items.length > 0) {
                    const catFreq = new Map<string, number>();
                    for (const item of items) {
                        if (item.category) {
                            catFreq.set(item.category, (catFreq.get(item.category) || 0) + 1);
                        }
                    }
                    const sortedCats = Array.from(catFreq.entries())
                        .sort((a, b) => b[1] - a[1])
                        .map(([cat]) => cat);

                    if (sortedCats.length > 0) {
                        const primaryCategory = sortedCats[0];
                        const excludeIds = items.map(i => i.id);
                        const similarWhere = and(
                            eq(books.category, primaryCategory),
                            excludeIds.length > 0 ? notInArray(books.id, excludeIds) : undefined
                        );

                        const [simItems, [simCountRow]] = await Promise.all([
                            db.query.books.findMany({
                                where: similarWhere,
                                orderBy: (b) => [desc(b.year), desc(b.createdAt)],
                                limit: 8,
                            }),
                            db.select({ cnt: count() }).from(books).where(similarWhere),
                        ]);

                        similarBooks = simItems;
                        similarMeta = {
                            primaryCategory,
                            categories: sortedCats.slice(0, 3),
                            totalSimilar: Number(simCountRow?.cnt || simItems.length),
                        };
                    }
                }

                return res.json({
                    data: items,
                    pagination: {
                        total,
                        page,
                        limit,
                        totalPages
                    },
                    availableYears,
                    similarBooks,
                    similarMeta,
                });
            }

            // Fallback for non-paginated requests (e.g. AdminKatalog)
            const allBooks = await db.query.books.findMany({
                where: whereClause,
                orderBy: orderByFn,
                limit: req.query.limit ? limit : undefined,
                with: { author: true }
            });
            res.json(allBooks);
        } catch (error) {
            console.error("[SipenaBooksController.getAll] Error:", error);
            res.status(500).json({ error: "Failed to fetch books" });
        }
    },

    getOne: async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            const targetId = await resolveBookId(id);
            if (!targetId) {
                return res.status(404).json({ error: "Book not found" });
            }

            const book = await db.query.books.findFirst({
                where: eq(books.id, targetId),
                with: {
                    author: true,
                    ratings: {
                        with: { user: true },
                        orderBy: (r, { desc }) => [desc(r.createdAt)],
                        limit: 10
                    }
                }
            });

            if (!book) {
                return res.status(404).json({ error: "Book not found" });
            }

            let userRating: number | null = null;
            let hasRated = false;
            let hasDownloaded = false;
            let hasRead = false;

            if (req.user?.id) {
                const [ratingRecord, downloadRecord, readRecord] = await Promise.all([
                    db.query.bookRatings.findFirst({
                        where: and(eq(bookRatings.bookId, targetId), eq(bookRatings.userId, req.user.id))
                    }),
                    db.query.bookDownloads.findFirst({
                        where: and(eq(bookDownloads.bookId, targetId), eq(bookDownloads.userId, req.user.id))
                    }),
                    db.query.bookReads.findFirst({
                        where: and(eq(bookReads.bookId, targetId), eq(bookReads.userId, req.user.id))
                    })
                ]);

                if (ratingRecord) {
                    userRating = ratingRecord.rating;
                    hasRated = true;
                }
                if (downloadRecord) {
                    hasDownloaded = true;
                }
                if (readRecord) {
                    hasRead = true;
                }
            }

            const linkedRows = await db
                .select({
                    id: users.id,
                    name: users.name,
                    email: users.email,
                    image: users.image,
                })
                .from(bookAuthors)
                .innerJoin(users, eq(bookAuthors.userId, users.id))
                .where(and(eq(bookAuthors.bookId, targetId), eq(bookAuthors.status, "approved")));

            const linkedAuthors = [...linkedRows];
            if (book.authorId && !linkedAuthors.some(a => a.id === book.authorId)) {
                const primaryAuthor = await db.query.users.findFirst({
                    where: eq(users.id, book.authorId),
                    columns: { id: true, name: true, email: true, image: true },
                });
                if (primaryAuthor) linkedAuthors.unshift(primaryAuthor);
            }

            res.json({
                ...book,
                linkedAuthors,
                linkedAuthorIds: linkedAuthors.map(a => a.id),
                userRating,
                hasRated,
                hasDownloaded,
                hasRead
            });
        } catch (error) {
            console.error("[SipenaBooksController.getOne] Error:", error);
            res.status(500).json({ error: "Failed to fetch book" });
        }
    },

    getRelated: async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            const targetId = await resolveBookId(id);
            if (!targetId) {
                return res.status(404).json({ error: "Book not found" });
            }

            const currentBook = await db.query.books.findFirst({
                where: eq(books.id, targetId)
            });

            if (!currentBook) {
                return res.status(404).json({ error: "Book not found" });
            }

            const limitParam = req.query.limit ? parseInt(req.query.limit as string, 10) : 6;
            const limit = Math.min(Math.max(isNaN(limitParam) ? 6 : limitParam, 1), 20);

            const authorId = currentBook.authorId || null;
            const authorName = currentBook.authorName && currentBook.authorName !== 'Penulis Anonim' ? currentBook.authorName : null;
            const category = currentBook.category || null;
            const title = currentBook.title || '';

            // Algoritma Rekomendasi Buku Terkait Multi-Kriteria:
            // 1. Penulis yang sama (Exact authorId/authorName atau partial word similarity)
            // 2. Judul yang hampir mirip (Trigram similarity & word similarity via pg_trgm untuk menjaring Jilid 1, 2, seri terbitan)
            // 3. Kategori buku yang sama
            const result: any = await db.execute(sql`
                SELECT 
                    id,
                    title,
                    author_id AS "authorId",
                    author_name AS "authorName",
                    category,
                    year,
                    cover_url AS "coverUrl",
                    file_url AS "fileUrl",
                    rating_avg AS "ratingAvg",
                    rating_count AS "ratingCount",
                    download_count AS "downloadCount",
                    read_count AS "readCount",
                    created_at AS "createdAt",
                    ROUND(similarity(title, ${title})::numeric, 3) AS "titleSim",
                    (
                        -- 1. Penulis yang sama (Bobot Utama Penulis)
                        (CASE 
                            WHEN (${authorId}::text IS NOT NULL AND author_id = ${authorId}) THEN 10.0
                            WHEN (${authorName}::text IS NOT NULL AND author_name = ${authorName} AND author_name != 'Penulis Anonim') THEN 10.0
                            WHEN (${authorName}::text IS NOT NULL AND author_name != 'Penulis Anonim' AND (word_similarity(${authorName}, author_name) >= 0.7 OR similarity(author_name, ${authorName}) >= 0.6)) THEN 7.0
                            ELSE 0.0
                        END)
                        +
                        -- 2. Judul yang hampir mirip (Bobot Utama Judul: Seri/Jilid 1 & 2 dsb.)
                        (CASE 
                            WHEN similarity(title, ${title}) >= 0.35 THEN similarity(title, ${title}) * 12.0
                            WHEN word_similarity(${title}, title) >= 0.65 THEN word_similarity(${title}, title) * 8.0
                            ELSE similarity(title, ${title}) * 2.0
                        END)
                        +
                        -- 3. Kategori buku (Bobot Kategori)
                        (CASE WHEN (${category}::text IS NOT NULL AND category = ${category}) THEN 3.0 ELSE 0.0 END)
                    ) AS relevance_score
                FROM books
                WHERE id != ${currentBook.id}
                  AND (status = 'published' OR status IS NULL)
                ORDER BY relevance_score DESC, created_at DESC
                LIMIT ${limit};
            `);

            res.json(result.rows || []);
        } catch (error) {
            console.error("[SipenaBooksController.getRelated] Error:", error);
            res.status(500).json({ error: "Failed to fetch related books" });
        }
    },

    rate: async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            const targetId = await resolveBookId(id);
            if (!targetId) {
                return res.status(404).json({ error: "Buku tidak ditemukan" });
            }

            const userId = req.user?.id;
            if (!userId) {
                return res.status(401).json({ error: "Silakan login untuk memberikan rating" });
            }

            const { rating, review } = req.body;
            const ratingNum = parseInt(rating, 10);
            if (isNaN(ratingNum) || ratingNum < 1 || ratingNum > 5) {
                return res.status(400).json({ error: "Rating harus berupa angka 1 sampai 5" });
            }

            // Periksa apakah akun ini sudah pernah memberikan ulasan rating
            const existingRating = await db.query.bookRatings.findFirst({
                where: and(
                    eq(bookRatings.bookId, targetId),
                    eq(bookRatings.userId, userId)
                )
            });

            if (existingRating) {
                return res.status(400).json({
                    error: "Anda sudah pernah memberikan ulasan rating untuk buku ini.",
                    alreadyRated: true,
                    userRating: existingRating.rating
                });
            }

            // Simpan rating baru (hanya 1x per akun)
            await db.insert(bookRatings).values({
                bookId: targetId,
                userId,
                rating: ratingNum,
                review: review || null
            });

            // Recalculate average rating & count for this book
            const [calc] = await db
                .select({
                    avgRating: sql<number>`COALESCE(AVG(${bookRatings.rating}), 0)`,
                    countRating: sql<number>`COUNT(*)::int`
                })
                .from(bookRatings)
                .where(eq(bookRatings.bookId, targetId));

            const newAvg = Math.round(Number(calc?.avgRating || 0) * 10) / 10;
            const newCount = Number(calc?.countRating || 0);

            await db.update(books)
                .set({
                    ratingAvg: newAvg,
                    ratingCount: newCount,
                    updatedAt: new Date()
                })
                .where(eq(books.id, targetId));

            res.json({
                success: true,
                rating: ratingNum,
                ratingAvg: newAvg,
                ratingCount: newCount
            });
        } catch (error: any) {
            console.error("[SipenaBooksController.rate] Error:", error);
            // Handle race-condition unique constraint
            if (error?.code === '23505') {
                return res.status(400).json({
                    error: "Anda sudah pernah memberikan ulasan rating untuk buku ini.",
                    alreadyRated: true
                });
            }
            res.status(500).json({ error: "Failed to submit rating" });
        }
    },

    recordDownload: async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            const targetId = await resolveBookId(id);
            if (!targetId) {
                return res.status(404).json({ error: "Buku tidak ditemukan" });
            }

            const userId = req.user?.id || null;
            const ipAddress = (req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || null;
            const cleanIp = typeof ipAddress === "string" ? ipAddress.split(",")[0].trim() : null;
            const userAgent = req.headers["user-agent"] || null;

            // Satu akun jika mengunduh berkali-kali buku yang sama tetap terhitung 1x di log download
            if (userId) {
                const existing = await db.query.bookDownloads.findFirst({
                    where: and(
                        eq(bookDownloads.bookId, targetId),
                        eq(bookDownloads.userId, userId)
                    )
                });
                if (existing) {
                    return res.json({ success: true, alreadyDownloaded: true });
                }
            } else if (cleanIp) {
                const existing = await db.query.bookDownloads.findFirst({
                    where: and(
                        eq(bookDownloads.bookId, targetId),
                        eq(bookDownloads.ipAddress, cleanIp)
                    )
                });
                if (existing) {
                    return res.json({ success: true, alreadyDownloaded: true });
                }
            }

            try {
                // Log download
                await db.insert(bookDownloads).values({
                    bookId: targetId,
                    userId,
                    ipAddress: cleanIp,
                    userAgent
                });

                // Increment book download counter (hanya jika unduhan pertama)
                await db.update(books)
                    .set({
                        downloadCount: sql`COALESCE(${books.downloadCount}, 0) + 1`,
                        updatedAt: new Date()
                    })
                    .where(eq(books.id, targetId));

                res.json({ success: true, alreadyDownloaded: false });
            } catch (insertErr: any) {
                if (insertErr?.code === '23505') {
                    return res.json({ success: true, alreadyDownloaded: true });
                }
                throw insertErr;
            }
        } catch (error) {
            console.error("[SipenaBooksController.recordDownload] Error:", error);
            res.status(500).json({ error: "Failed to record download" });
        }
    },

    recordRead: async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            const targetId = await resolveBookId(id);
            if (!targetId) {
                return res.status(404).json({ error: "Buku tidak ditemukan" });
            }

            const userId = req.user?.id || null;
            const ipAddress = (req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || null;
            const cleanIp = typeof ipAddress === "string" ? ipAddress.split(",")[0].trim() : null;
            const userAgent = req.headers["user-agent"] || null;

            // Satu akun jika membaca berkali-kali buku yang sama tetap terhitung 1x di log pembaca
            if (userId) {
                const existing = await db.query.bookReads.findFirst({
                    where: and(
                        eq(bookReads.bookId, targetId),
                        eq(bookReads.userId, userId)
                    )
                });
                if (existing) {
                    return res.json({ success: true, alreadyRead: true });
                }
            } else if (cleanIp) {
                const existing = await db.query.bookReads.findFirst({
                    where: and(
                        eq(bookReads.bookId, targetId),
                        eq(bookReads.ipAddress, cleanIp)
                    )
                });
                if (existing) {
                    return res.json({ success: true, alreadyRead: true });
                }
            }

            try {
                // Log pembaca
                await db.insert(bookReads).values({
                    bookId: targetId,
                    userId,
                    ipAddress: cleanIp,
                    userAgent
                });

                // Increment book read counter (hanya jika pembacaan pertama)
                await db.update(books)
                    .set({
                        readCount: sql`COALESCE(${books.readCount}, 0) + 1`,
                        updatedAt: new Date()
                    })
                    .where(eq(books.id, targetId));

                res.json({ success: true, alreadyRead: false });
            } catch (insertErr: any) {
                if (insertErr?.code === '23505') {
                    return res.json({ success: true, alreadyRead: true });
                }
                throw insertErr;
            }
        } catch (error) {
            console.error("[SipenaBooksController.recordRead] Error:", error);
            res.status(500).json({ error: "Failed to record read" });
        }
    },

    create: async (req: Request, res: Response) => {
        try {
            const projectId = req.body.projectId;
            const title = req.body.title;

            let linkedManuscript: any = null;
            if (projectId) {
                linkedManuscript = await db.query.manuscripts.findFirst({
                    where: eq(manuscripts.projectId, projectId)
                });
            }
            if (!linkedManuscript && title) {
                linkedManuscript = await db.query.manuscripts.findFirst({
                    where: and(
                        eq(manuscripts.title, title),
                        or(eq(manuscripts.status, 'approved'), eq(manuscripts.status, 'in_progress'), eq(manuscripts.status, 'pending'))
                    )
                });
            }

            const { linkedAuthorIds, ...bookData } = { ...req.body };
            if (linkedManuscript?.authorId && !bookData.authorId) {
                bookData.authorId = linkedManuscript.authorId;
            }

            const [newBook] = await db.insert(books).values(bookData).returning();

            // Simpan relasi book_authors (many-to-many) secara pasti
            try {
                const targetIds = new Set<string>();
                if (Array.isArray(linkedAuthorIds)) {
                    linkedAuthorIds.filter((uid: any) => typeof uid === 'string' && uid.trim()).forEach((uid: string) => targetIds.add(uid.trim()));
                }
                if (newBook?.authorId) targetIds.add(newBook.authorId);

                for (const uid of targetIds) {
                    await db.execute(sql`
                        INSERT INTO book_authors (book_id, user_id, status, claimed_by, updated_at)
                        VALUES (${newBook.id}, ${uid}, 'approved', 'admin', NOW())
                        ON CONFLICT (book_id, user_id)
                        DO UPDATE SET status = 'approved', claimed_by = 'admin', updated_at = NOW()
                    `);
                    await db.execute(sql`
                        UPDATE "user" SET role = 'penulis', updated_at = NOW()
                        WHERE id = ${uid} AND role IN ('pengunjung', 'user', 'calon_penulis')
                    `);
                }
            } catch (linkErr) {
                console.warn("[SipenaBooksController.create] book_authors link warning:", linkErr);
            }

            // Jika ada naskah terkait: ubah status naskah menjadi 'published' dan upgrade akun pengaju menjadi 'penulis'
            if (linkedManuscript) {
                try {
                    await db.update(manuscripts)
                        .set({
                            status: 'published',
                            projectId: projectId || linkedManuscript.projectId,
                            updatedAt: new Date()
                        })
                        .where(eq(manuscripts.id, linkedManuscript.id));

                    if (linkedManuscript.authorId) {
                        const authorUser = await db.query.users.findFirst({
                            where: eq(users.id, linkedManuscript.authorId)
                        });

                        if (authorUser && ['pengunjung', 'user', 'calon_penulis'].includes(authorUser.role || '')) {
                            await db.update(users)
                                .set({ role: 'penulis', updatedAt: new Date() })
                                .where(eq(users.id, authorUser.id));

                            writeAuditLog({
                                userId: req.user?.id,
                                action: 'update_user',
                                target: authorUser.name,
                                targetId: authorUser.id,
                                meta: { role: 'penulis', reason: `Auto-upgraded on book publication: ${newBook.title}` },
                                ipAddress: req.ip,
                            });
                        }

                        // Kirim notifikasi ucapan selamat kepada penulis
                        await db.insert(notifications).values({
                            userId: linkedManuscript.authorId,
                            type: 'book_published',
                            title: 'Buku Anda Telah Terbit! 🎉',
                            message: `Selamat! Naskah Anda "${newBook.title}" telah resmi diterbitkan di Katalog Buku SiPena Perpusnas Press. Akun Anda kini aktif sebagai Penulis Terverifikasi.`,
                            projectId: projectId || linkedManuscript.projectId,
                        });
                    }
                } catch (publishErr) {
                    console.warn("[SipenaBooksController.create] Error during manuscript publish and role upgrade:", publishErr);
                }
            }

            res.status(201).json(newBook);
        } catch (error) {
            console.error("[SipenaBooksController.create] Error:", error);
            res.status(500).json({ error: "Failed to create book" });
        }
    },
    update: async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            const { linkedAuthorIds, ...updateFields } = { ...req.body };
            const [updated] = await db.update(books).set({ ...updateFields, updatedAt: new Date() }).where(eq(books.id, id)).returning();

            // Sinkronisasi relasi book_authors jika Admin mengirimkan linkedAuthorIds
            if (updated && Array.isArray(linkedAuthorIds)) {
                try {
                    const cleanIds = Array.from(new Set(
                        linkedAuthorIds.filter((uid: any) => typeof uid === 'string' && uid.trim()).map((uid: string) => uid.trim())
                    ));
                    // Hapus tautan approved yang sudah dilepas oleh Admin
                    if (cleanIds.length === 0) {
                        await db.delete(bookAuthors).where(and(eq(bookAuthors.bookId, id), eq(bookAuthors.status, 'approved')));
                        await db.update(books).set({ authorId: null, updatedAt: new Date() }).where(eq(books.id, id));
                    } else {
                        await db.execute(sql`
                            DELETE FROM book_authors
                            WHERE book_id = ${id} AND status = 'approved' AND user_id NOT IN (${sql.join(cleanIds.map(uid => sql`${uid}`), sql`, `)})
                        `);
                        for (const uid of cleanIds) {
                            await db.execute(sql`
                                INSERT INTO book_authors (book_id, user_id, status, claimed_by, updated_at)
                                VALUES (${id}, ${uid}, 'approved', 'admin', NOW())
                                ON CONFLICT (book_id, user_id)
                                DO UPDATE SET status = 'approved', claimed_by = 'admin', updated_at = NOW()
                            `);
                            await db.execute(sql`
                                UPDATE "user" SET role = 'penulis', updated_at = NOW()
                                WHERE id = ${uid} AND role IN ('pengunjung', 'user', 'calon_penulis')
                            `);
                        }
                    }
                } catch (linkErr) {
                    console.warn("[SipenaBooksController.update] book_authors sync warning:", linkErr);
                }
            }

            const projectId = updated?.projectId || req.body.projectId;
            const title = updated?.title || req.body.title;

            let linkedManuscript: any = null;
            if (projectId) {
                linkedManuscript = await db.query.manuscripts.findFirst({
                    where: eq(manuscripts.projectId, projectId)
                });
            }
            if (!linkedManuscript && title) {
                linkedManuscript = await db.query.manuscripts.findFirst({
                    where: eq(manuscripts.title, title)
                });
            }

            if (linkedManuscript) {
                try {
                    await db.update(manuscripts)
                        .set({
                            status: 'published',
                            projectId: projectId || linkedManuscript.projectId,
                            updatedAt: new Date()
                        })
                        .where(eq(manuscripts.id, linkedManuscript.id));

                    if (linkedManuscript.authorId) {
                        const authorUser = await db.query.users.findFirst({
                            where: eq(users.id, linkedManuscript.authorId)
                        });

                        if (authorUser && ['pengunjung', 'user', 'calon_penulis'].includes(authorUser.role || '')) {
                            await db.update(users)
                                .set({ role: 'penulis', updatedAt: new Date() })
                                .where(eq(users.id, authorUser.id));

                            writeAuditLog({
                                userId: req.user?.id,
                                action: 'update_user',
                                target: authorUser.name,
                                targetId: authorUser.id,
                                meta: { role: 'penulis', reason: `Auto-upgraded on book update: ${updated?.title}` },
                                ipAddress: req.ip,
                            });
                        }
                    }
                } catch (e) {
                    console.warn("[SipenaBooksController.update] Linking error:", e);
                }
            }

            // Sinkronisasi cover ke tahapan Desain Sampul jika buku terhubung ke project_id
            if (projectId && req.body.coverUrl) {
                try {
                    const stageSampul = await db.query.stages.findFirst({
                        where: and(
                            eq(stages.projectId, projectId),
                            eq(stages.label, 'Desain Sampul')
                        )
                    });
                    if (stageSampul) {
                        const newMeta = { ...(stageSampul.metadata || {}), coverUrl: req.body.coverUrl };
                        await db.update(stages).set({ metadata: newMeta }).where(eq(stages.id, stageSampul.id));
                    }
                } catch (stageErr) {
                    console.warn("[SipenaBooksController.update] Syncing stage cover error:", stageErr);
                }
            }

            res.json(updated);
        } catch (error) {
            res.status(500).json({ error: "Failed to update book" });
        }
    },
    delete: async (req: Request, res: Response) => {
        try {
            const id = req.params.id as string;
            await db.delete(books).where(eq(books.id, id));
            res.json({ success: true });
        } catch (error) {
            res.status(500).json({ error: "Failed to delete book" });
        }
    }
};

// ── PENGAJUAN NASKAH ──
