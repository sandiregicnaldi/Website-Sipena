import crypto from "crypto";
import { Request, Response } from "express";
import fs from "fs";
import path from "path";
import { db } from "../../db";
import { appSettings, books, bookAuthors, manuscripts, events, eventParticipants, bookRatings, bookDownloads, bookReads, users, notifications, sessions, projects, stages } from "../../db/schema";
import { eq, and, sql, desc, asc, ilike, or, count, inArray, notInArray } from "drizzle-orm";
import { writeAuditLog } from "../../services/logService";
import { ProjectService } from "../../services/projectService";


export const SipenaReportsController = {
    getComprehensiveReport: async (req: Request, res: Response) => {
        try {
            const rawYear = String(req.query.year || "").trim();
            const rawMonth = String(req.query.month || "").trim();
            const rawStartDate = String(req.query.startDate || "").trim();
            const rawEndDate = String(req.query.endDate || "").trim();

            const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

            let rangeStart: Date | null = null;
            let rangeEnd: Date | null = null;
            let isCustomRange = false;
            let selectedYear: number = new Date().getFullYear();
            let selectedMonth: number | null = null; // 1..12
            let periodLabel = `Tahun ${selectedYear}`;

            if (rawStartDate || rawEndDate) {
                isCustomRange = true;
                if (rawStartDate) {
                    const s = new Date(`${rawStartDate}T00:00:00.000`);
                    if (!isNaN(s.getTime())) rangeStart = s;
                }
                if (rawEndDate) {
                    const e = new Date(`${rawEndDate}T23:59:59.999`);
                    if (!isNaN(e.getTime())) rangeEnd = e;
                }
                if (rangeStart && rangeEnd && rangeStart > rangeEnd) {
                    const tmp = rangeStart;
                    rangeStart = rangeEnd;
                    rangeEnd = tmp;
                }
                selectedYear = (rangeEnd || rangeStart || new Date()).getFullYear();
                const fmtStart = rawStartDate || 'Awal';
                const fmtEnd = rawEndDate || 'Sekarang';
                periodLabel = `${fmtStart} s.d. ${fmtEnd}`;
            } else if (rawYear.toLowerCase() === 'all') {
                selectedYear = new Date().getFullYear();
                periodLabel = 'Semua Periode';
            } else {
                const parsedYear = rawYear ? parseInt(rawYear, 10) : new Date().getFullYear();
                selectedYear = isNaN(parsedYear) ? new Date().getFullYear() : parsedYear;

                if (rawMonth && rawMonth.toLowerCase() !== 'semua' && rawMonth.toLowerCase() !== 'all') {
                    const mIdx = MONTH_NAMES.findIndex(m => m.toLowerCase() === rawMonth.toLowerCase());
                    const parsedMonth = mIdx >= 0 ? mIdx + 1 : parseInt(rawMonth, 10);
                    if (!isNaN(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12) {
                        selectedMonth = parsedMonth;
                    }
                }

                if (selectedMonth) {
                    rangeStart = new Date(selectedYear, selectedMonth - 1, 1, 0, 0, 0, 0);
                    rangeEnd = new Date(selectedYear, selectedMonth, 0, 23, 59, 59, 999);
                    periodLabel = `Bulan ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`;
                } else {
                    rangeStart = new Date(selectedYear, 0, 1, 0, 0, 0, 0);
                    rangeEnd = new Date(selectedYear, 11, 31, 23, 59, 59, 999);
                    periodLabel = `Tahun ${selectedYear}`;
                }
            }

            const isFilteredByPeriod = Boolean(rangeStart || rangeEnd);
            const inRange = (d: Date | string | null | undefined): boolean => {
                if (!isFilteredByPeriod) return true;
                if (!d) return false;
                const dt = new Date(d);
                if (isNaN(dt.getTime())) return false;
                if (rangeStart && dt < rangeStart) return false;
                if (rangeEnd && dt > rangeEnd) return false;
                return true;
            };

            // 1. DATA KATALOG BUKU
            const allBooksRaw = await db.query.books.findMany({
                orderBy: (b, { desc }) => [desc(b.createdAt)],
                with: { author: true }
            });

            // Hitung unduhan & pembacaan riil per buku sesuai rentang periode aktif
            const dlConditions: any[] = [];
            const rdConditions: any[] = [];
            if (rangeStart) {
                dlConditions.push(sql`${bookDownloads.downloadedAt} >= ${rangeStart}`);
                rdConditions.push(sql`${bookReads.createdAt} >= ${rangeStart}`);
            }
            if (rangeEnd) {
                dlConditions.push(sql`${bookDownloads.downloadedAt} <= ${rangeEnd}`);
                rdConditions.push(sql`${bookReads.createdAt} <= ${rangeEnd}`);
            }

            const [perBookDlRows, perBookRdRows] = await Promise.all([
                db.select({ bookId: bookDownloads.bookId, count: count() })
                    .from(bookDownloads)
                    .where(dlConditions.length > 0 ? and(...dlConditions) : undefined)
                    .groupBy(bookDownloads.bookId),
                db.select({ bookId: bookReads.bookId, count: count() })
                    .from(bookReads)
                    .where(rdConditions.length > 0 ? and(...rdConditions) : undefined)
                    .groupBy(bookReads.bookId),
            ]);

            const bookDlRangeMap = new Map<string, number>();
            perBookDlRows.forEach(r => bookDlRangeMap.set(r.bookId, Number(r.count || 0)));
            const bookRdRangeMap = new Map<string, number>();
            perBookRdRows.forEach(r => bookRdRangeMap.set(r.bookId, Number(r.count || 0)));

            // Filter buku sesuai periode:
            // - Mode Semua Periode: tampilkan seluruh buku
            // - Mode Tahun Penuh (tanpa bulan spesifik & bukan rentang kustom): filter ketat berdasarkan tahun terbit (b.year === selectedYear)
            //   agar buku lama hasil migrasi (2019-2025 yang memiliki created_at saat migrasi Nov 2026) tidak mencemari Tahun 2026.
            // - Mode Bulan Tertentu / Rentang Tanggal Kustom: buku yang masuk dalam rentang tanggal (dengan tahun terbit sesuai rentang)
            //   ATAU buku yang benar-benar memiliki aktivitas unduh/baca di dalam rentang tanggal tersebut.
            const allBooks = allBooksRaw.filter(b => {
                if (!isFilteredByPeriod) return true;
                const hasActivityInRange = (bookDlRangeMap.get(b.id) || 0) > 0 || (bookRdRangeMap.get(b.id) || 0) > 0;
                if (isCustomRange || selectedMonth) {
                    return inRange(b.createdAt) || hasActivityInRange;
                }
                return b.year === selectedYear;
            });

            const kategoriMap = new Map<string, { count: number, downloads: number, reads: number }>();
            let totalBukuDownloads = 0;
            let totalBukuReads = 0;

            const isRangeFullYear = Boolean(
                isCustomRange && rangeStart && rangeEnd &&
                (rangeEnd.getTime() - rangeStart.getTime()) >= (300 * 24 * 60 * 60 * 1000)
            );

            const enrichedBooks = allBooks.map(b => {
                // Gunakan log riil pada periode tsb; untuk buku lama yang punya angka downloadCount historis
                // pada mode semua periode / tahun penuh / rentang tahunan, tampilkan nilai yang paling akurat.
                const logDls = bookDlRangeMap.get(b.id) || 0;
                const logRds = bookRdRangeMap.get(b.id) || 0;
                const useHistoricalDl = !isFilteredByPeriod || (!isCustomRange && !selectedMonth) || isRangeFullYear;
                const dls = useHistoricalDl ? Math.max(b.downloadCount || 0, logDls) : logDls;
                const rds = !isFilteredByPeriod ? Math.max(b.readCount || 0, logRds) : logRds;

                const cat = (b.category || 'Umum').trim();
                totalBukuDownloads += dls;
                totalBukuReads += rds;

                const curr = kategoriMap.get(cat) || { count: 0, downloads: 0, reads: 0 };
                kategoriMap.set(cat, {
                    count: curr.count + 1,
                    downloads: curr.downloads + dls,
                    reads: curr.reads + rds,
                });

                return { ...b, _dls: dls, _rds: rds };
            });

            const kategoriStats = Array.from(kategoriMap.entries()).map(([kategori, st]) => ({
                kategori,
                totalJudul: st.count,
                totalUnduh: st.downloads,
                totalBaca: st.reads
            })).sort((a, b) => b.totalJudul - a.totalJudul);

            // Monthly trends for selectedYear (juga mengikuti rentang tanggal jika kustom)
            const trendRdConds: any[] = [sql`EXTRACT(YEAR FROM ${bookReads.createdAt}) = ${selectedYear}`];
            const trendDlConds: any[] = [sql`EXTRACT(YEAR FROM ${bookDownloads.downloadedAt}) = ${selectedYear}`];
            if (rangeStart) {
                trendRdConds.push(sql`${bookReads.createdAt} >= ${rangeStart}`);
                trendDlConds.push(sql`${bookDownloads.downloadedAt} >= ${rangeStart}`);
            }
            if (rangeEnd) {
                trendRdConds.push(sql`${bookReads.createdAt} <= ${rangeEnd}`);
                trendDlConds.push(sql`${bookDownloads.downloadedAt} <= ${rangeEnd}`);
            }

            const monthlyReadsDb = await db
                .select({
                    month: sql<number>`EXTRACT(MONTH FROM ${bookReads.createdAt})::int`,
                    count: count()
                })
                .from(bookReads)
                .where(and(...trendRdConds))
                .groupBy(sql`EXTRACT(MONTH FROM ${bookReads.createdAt})`);

            const monthlyDownloadsDb = await db
                .select({
                    month: sql<number>`EXTRACT(MONTH FROM ${bookDownloads.downloadedAt})::int`,
                    count: count()
                })
                .from(bookDownloads)
                .where(and(...trendDlConds))
                .groupBy(sql`EXTRACT(MONTH FROM ${bookDownloads.downloadedAt})`);

            const readsMap = new Map<number, number>();
            monthlyReadsDb.forEach(r => readsMap.set(Number(r.month), Number(r.count || 0)));

            const dlMap = new Map<number, number>();
            monthlyDownloadsDb.forEach(d => dlMap.set(Number(d.month), Number(d.count || 0)));

            // Data tren bulanan 100% riil dari database (tanpa baseline fiktif)
            const monthlyTrends = MONTH_NAMES.map((name, idx) => {
                const monthNum = idx + 1;
                return {
                    month: name,
                    monthNum,
                    dibaca: readsMap.get(monthNum) || 0,
                    diunduh: dlMap.get(monthNum) || 0,
                };
            });

            // Top Books
            const topBuku = enrichedBooks
                .slice()
                .sort((a, b) => (b._dls + b._rds) - (a._dls + a._rds))
                .slice(0, 10)
                .map((b, i) => ({
                    rank: i + 1,
                    id: b.id,
                    judul: b.title,
                    penulis: b.authorName || (b.author ? b.author.name : 'Penulis Anonim'),
                    kategori: b.category || 'Umum',
                    unduhan: b._dls,
                    pembaca: b._rds,
                    ratingAvg: b.ratingAvg || 0,
                    ratingCount: b.ratingCount || 0,
                    status: b.status || 'published',
                    tahun: b.year,
                    isbn: b.isbn || b.isbnDigital || '-',
                }));

            const bukuList = enrichedBooks.map((b, i) => ({
                no: i + 1,
                id: b.id,
                judul: b.title,
                penulis: b.authorName || (b.author ? b.author.name : 'Penulis Anonim'),
                kategori: b.category || 'Umum',
                unduhan: b._dls,
                pembaca: b._rds,
                ratingAvg: b.ratingAvg || 0,
                status: b.status || 'published',
                tahun: b.year,
                isbn: b.isbn || b.isbnDigital || '-',
                nip: b.nip || '-',
                coverUrl: b.coverUrl,
                createdAt: b.createdAt ? new Date(b.createdAt).toISOString() : new Date().toISOString(),
            }));

            // 2. DATA MANAJEMEN NASKAH & PROYEK
            const allProjectsRaw = await ProjectService.getAllProjects();
            const allProjects = isFilteredByPeriod ? allProjectsRaw.filter((p: any) => inRange(p.createdAt)) : allProjectsRaw;
            const now = new Date();

            let proyekAktif = 0;
            let proyekSelesai = 0;
            let proyekTerlambat = 0;

            const proyekList = allProjects.map((p, i) => {
                const stgs = p.stages || [];
                const totalStages = stgs.length;
                const doneStages = stgs.filter((s: any) => s.status === 'done').length;
                const isCompleted = totalStages > 0 && doneStages === totalStages;
                
                let hasOverdueStage = false;
                stgs.forEach((s: any) => {
                    if (s.status !== 'done' && s.deadline) {
                        const d = new Date(s.deadline);
                        if (d < now) hasOverdueStage = true;
                    }
                });

                if (isCompleted || p.status === 'archived') {
                    proyekSelesai++;
                } else {
                    proyekAktif++;
                }

                if (hasOverdueStage) {
                    proyekTerlambat++;
                }

                const currentStage = stgs.find((s: any) => s.status === 'active' || s.status === 'review' || s.status === 'revision') || stgs[stgs.length - 1];
                const calcProgress = totalStages > 0 ? Math.round((doneStages / totalStages) * 100) : 0;

                return {
                    no: i + 1,
                    id: p.id,
                    judul: p.title,
                    penulis: p.author || 'Anonim',
                    kategori: p.category,
                    tipe: p.type || 'Reguler',
                    status: isCompleted ? 'selesai' : p.status,
                    progress: calcProgress,
                    tahapTerkini: currentStage ? currentStage.label : 'Belum Mulai',
                    pjNama: currentStage?.pj?.name || 'Belum Ditugaskan',
                    deadline: currentStage?.deadline ? new Date(currentStage.deadline).toISOString() : null,
                    isOverdue: hasOverdueStage,
                    createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : new Date().toISOString(),
                };
            });

            // Pengajuan naskah luar dari tabel manuscripts
            const allManuscriptsRaw = await db.query.manuscripts.findMany({
                orderBy: (m, { desc }) => [desc(m.createdAt)],
                with: { author: true }
            });
            const allManuscripts = isFilteredByPeriod ? allManuscriptsRaw.filter(m => inRange(m.createdAt)) : allManuscriptsRaw;

            let pengajuanPending = 0;
            let pengajuanApproved = 0;
            let pengajuanRejected = 0;

            const pengajuanList = allManuscripts.map((m, i) => {
                if (m.status === 'approved') pengajuanApproved++;
                else if (m.status === 'rejected') pengajuanRejected++;
                else pengajuanPending++;

                return {
                    no: i + 1,
                    id: m.id,
                    judul: m.title,
                    penulisNama: m.author?.name || 'Penulis',
                    penulisEmail: m.author?.email || '-',
                    kategori: m.category || 'Umum',
                    status: m.status || 'pending',
                    fileUrl: m.fileUrl,
                    createdAt: m.createdAt ? new Date(m.createdAt).toISOString() : new Date().toISOString(),
                    reviewerNotes: m.reviewerNotes || null,
                };
            });

            // 3. DATA PENGGUNA SISTEM
            const allUsersRaw = await db.query.users.findMany({
                orderBy: (u, { desc }) => [desc(u.createdAt)]
            });
            const allUsers = isFilteredByPeriod ? allUsersRaw.filter(u => inRange(u.createdAt)) : allUsersRaw;

            const roleCounts: Record<string, number> = {
                admin: 0,
                personil: 0,
                penulis: 0,
                calon_penulis: 0,
                pengunjung: 0
            };
            const statusCounts = { active: 0, pending: 0, disabled: 0 };

            allUsers.forEach(u => {
                const r = (u.role || 'pengunjung').toLowerCase();
                roleCounts[r] = (roleCounts[r] || 0) + 1;
                const s = (u.status || 'active').toLowerCase() as keyof typeof statusCounts;
                if (statusCounts[s] !== undefined) statusCounts[s]++;
                else statusCounts.active++;
            });

            const roleLabels: Record<string, string> = {
                admin: 'Super Admin',
                personil: 'Personil Redaksi',
                penulis: 'Penulis Terdaftar',
                calon_penulis: 'Calon Penulis',
                pengunjung: 'Pengunjung Umum'
            };

            const roleStats = Object.keys(roleCounts).map(k => ({
                role: k,
                label: roleLabels[k] || k,
                count: roleCounts[k],
                percentage: allUsers.length > 0 ? Math.round((roleCounts[k] / allUsers.length) * 100) : 0
            }));

            // Agregasi aktivitas user sesuai rentang periode aktif
            const userReadConds: any[] = [sql`${bookReads.userId} IS NOT NULL`, ...rdConditions];
            const userDlConds: any[] = [sql`${bookDownloads.userId} IS NOT NULL`, ...dlConditions];
            const sessConds: any[] = [];
            if (rangeStart) sessConds.push(sql`${sessions.updatedAt} >= ${rangeStart}`);
            if (rangeEnd) sessConds.push(sql`${sessions.updatedAt} <= ${rangeEnd}`);

            const [userReads, userDownloads, userSessions] = await Promise.all([
                db.select({ userId: bookReads.userId, count: count() })
                    .from(bookReads)
                    .where(and(...userReadConds))
                    .groupBy(bookReads.userId),
                db.select({ userId: bookDownloads.userId, count: count() })
                    .from(bookDownloads)
                    .where(and(...userDlConds))
                    .groupBy(bookDownloads.userId),
                db.select({
                    userId: sessions.userId,
                    count: count(),
                    lastActive: sql<string>`MAX(${sessions.updatedAt})`
                })
                    .from(sessions)
                    .where(sessConds.length > 0 ? and(...sessConds) : undefined)
                    .groupBy(sessions.userId),
            ]);

            const uReadsMap = new Map<string, number>();
            userReads.forEach(r => { if (r.userId) uReadsMap.set(r.userId, Number(r.count || 0)); });

            const uDownloadsMap = new Map<string, number>();
            userDownloads.forEach(d => { if (d.userId) uDownloadsMap.set(d.userId, Number(d.count || 0)); });

            const uSessionsMap = new Map<string, { count: number, lastActive: string | null }>();
            userSessions.forEach(s => {
                if (s.userId) uSessionsMap.set(s.userId, {
                    count: Number(s.count || 0),
                    lastActive: s.lastActive ? new Date(s.lastActive).toISOString() : null
                });
            });

            const topActiveUsers = allUsersRaw
                .map(u => {
                    const r = uReadsMap.get(u.id) || 0;
                    const d = uDownloadsMap.get(u.id) || 0;
                    const sess = uSessionsMap.get(u.id) || { count: 0, lastActive: null };
                    const totalAktivitas = (r * 2) + (d * 3) + sess.count;
                    return {
                        id: u.id,
                        nama: u.name,
                        email: u.email,
                        role: roleLabels[u.role || 'pengunjung'] || u.role,
                        bukuDibaca: r,
                        bukuDiunduh: d,
                        loginCount: sess.count,
                        totalAktivitas,
                        terakhirAktif: sess.lastActive || (u.updatedAt ? new Date(u.updatedAt).toISOString() : null),
                    };
                })
                .filter(u => !isFilteredByPeriod || u.totalAktivitas > 0)
                .sort((a, b) => b.totalAktivitas - a.totalAktivitas)
                .slice(0, 15);

            const authorUsers = allUsersRaw.filter(u => u.role === 'penulis');
            const authorBooksCount = new Map<string, number>();
            allBooks.forEach(b => {
                if (b.authorId) authorBooksCount.set(b.authorId, (authorBooksCount.get(b.authorId) || 0) + 1);
            });

            const penulisList = authorUsers.map((u, i) => ({
                no: i + 1,
                id: u.id,
                nama: u.name,
                email: u.email,
                profesi: u.profesi || 'Penulis SiPena',
                domisili: u.domisili || (u.kota ? `${u.kota}, ${u.provinsi || ''}` : '-'),
                totalBukuTerbit: authorBooksCount.get(u.id) || 0,
                status: u.status || 'active',
                createdAt: u.createdAt ? new Date(u.createdAt).toISOString() : new Date().toISOString(),
            }));

            // 4. DATA KEGIATAN & SERTIFIKAT
            const allEventsRaw = await db.query.events.findMany({
                orderBy: (e, { desc }) => [desc(e.date)],
                with: { participants: true }
            });
            const allEvents = isFilteredByPeriod ? allEventsRaw.filter(ev => inRange(ev.date)) : allEventsRaw;

            let totalPesertaTerdaftar = 0;
            let totalSertifikatKlaim = 0;

            const kegiatanList = allEvents.map((ev, i) => {
                const parts = ev.participants || [];
                const totalDaftar = parts.length;
                const totalHadir = parts.filter((p: any) => p.status === 'Hadir' || p.certificateNumber).length;
                const pct = totalDaftar > 0 ? Math.round((totalHadir / totalDaftar) * 100) : 0;

                totalPesertaTerdaftar += totalDaftar;
                totalSertifikatKlaim += totalHadir;

                return {
                    no: i + 1,
                    id: ev.id,
                    judul: ev.title,
                    tanggal: ev.date ? new Date(ev.date).toISOString() : new Date().toISOString(),
                    lokasi: ev.location || (ev.zoomUrl ? 'Virtual Zoom' : 'Perpusnas Press'),
                    tipe: ev.zoomUrl ? 'Virtual Zoom' : 'Tatap Muka',
                    status: ev.status || 'Akan Datang',
                    token: ev.certificateToken || '-',
                    isClaimOpen: !!ev.isClaimOpen,
                    totalPeserta: totalDaftar,
                    totalHadir,
                    persentaseHadir: pct,
                };
            });

            const allPartsRaw = await db.query.eventParticipants.findMany({
                orderBy: (p, { desc }) => [desc(p.claimedAt)],
                limit: 100,
                with: { event: true }
            });
            const allParts = (isFilteredByPeriod ? allPartsRaw.filter(p => inRange(p.claimedAt)) : allPartsRaw).slice(0, 20);

            const pesertaTerbaru = allParts.map(p => ({
                id: p.id,
                kegiatanJudul: p.event?.title || 'Kegiatan Literasi',
                namaPeserta: p.name,
                email: p.email,
                instansi: p.institution || '-',
                nomorSertifikat: p.certificateNumber || '-',
                waktuKlaim: p.claimedAt ? new Date(p.claimedAt).toISOString() : new Date().toISOString(),
            }));

            const reportYears = Array.from(new Set(allBooksRaw.map(b => b.year).filter((y): y is number => typeof y === 'number' && y >= 2015))).sort((a, b) => b - a);
            const availableYears = reportYears.length > 0 ? reportYears : [2026, 2025, 2024, 2023, 2022];
            if (!availableYears.includes(selectedYear)) {
                availableYears.unshift(selectedYear);
            }

            res.json({
                selectedYear,
                selectedMonth,
                periodLabel,
                rangeStart: rangeStart ? rangeStart.toISOString() : null,
                rangeEnd: rangeEnd ? rangeEnd.toISOString() : null,
                availableYears,
                overview: {
                    totalBukuTerbit: allBooks.length,
                    totalProyekNaskah: allProjects.length,
                    totalPengguna: allUsers.length,
                    totalKegiatan: allEvents.length,
                    totalUnduhan: totalBukuDownloads,
                    totalPembaca: totalBukuReads,
                    totalNaskahMasuk: allManuscripts.length,
                    totalSertifikatDiterbitkan: totalSertifikatKlaim,
                },
                katalogBuku: {
                    total: allBooks.length,
                    totalUnduh: totalBukuDownloads,
                    totalBaca: totalBukuReads,
                    kategoriStats,
                    monthlyTrends,
                    topBuku,
                    bukuList,
                },
                manajemenNaskah: {
                    totalProyek: allProjects.length,
                    proyekAktif,
                    proyekSelesai,
                    proyekTerlambat,
                    totalPengajuan: allManuscripts.length,
                    pengajuanPending,
                    pengajuanApproved,
                    pengajuanRejected,
                    proyekList,
                    pengajuanList,
                },
                pengguna: {
                    total: allUsers.length,
                    roleStats,
                    statusStats: statusCounts,
                    topActiveUsers,
                    penulisList,
                    recentUsers: allUsers.slice(0, 10).map(u => ({
                        id: u.id,
                        nama: u.name,
                        email: u.email,
                        role: roleLabels[u.role || 'pengunjung'] || u.role,
                        createdAt: u.createdAt ? new Date(u.createdAt).toISOString() : new Date().toISOString(),
                        status: u.status || 'active',
                    })),
                },
                kegiatan: {
                    totalKegiatan: allEvents.length,
                    totalPesertaTerdaftar,
                    totalSertifikatKlaim,
                    rataRataKehadiran: allEvents.length > 0 && totalPesertaTerdaftar > 0
                        ? Math.round((totalSertifikatKlaim / totalPesertaTerdaftar) * 100) : 0,
                    kegiatanList,
                    pesertaTerbaru,
                }
            });
        } catch (error) {
            console.error("SipenaReportsController.getComprehensiveReport error:", error);
            res.status(500).json({ error: "Failed to generate comprehensive report" });
        }
    }
};
