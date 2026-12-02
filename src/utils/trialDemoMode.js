/**
 * Mode Trial / Demo khusus hosting Vercel tanpa server backend.
 * Aktif otomatis hanya jika:
 * - VITE_DEMO_MODE=true, ATAU
 * - Berjalan di domain *.vercel.app tanpa VITE_BACKEND_URL yang terisi.
 *
 * Tidak mempengaruhi lingkungan localhost maupun server produksi yang memiliki backend.
 */

const STORAGE_KEY = 'sipena_trial_demo_user';

export function isTrialDemoMode() {
    if (import.meta.env.VITE_DEMO_MODE === 'true') return true;
    if (typeof window !== 'undefined') {
        const isVercel = window.location.hostname.endsWith('.vercel.app');
        const hasBackend = Boolean((import.meta.env.VITE_BACKEND_URL || '').trim());
        if (isVercel && !hasBackend) return true;
    }
    return false;
}

export const TRIAL_DEMO_ACCOUNTS = [
    {
        id: 'trial-admin-001',
        email: 'admin.trial@sipena.id',
        password: 'SipenaTrial2026!',
        name: 'Admin Trial SiPena',
        username: 'Admin Trial SiPena',
        namaLengkap: 'Admin Trial SiPena',
        role: 'admin',
        status: 'active',
        isReviewer: true,
        isSuperAdmin: true,
        emailVerified: true,
        avatarInitials: 'AT',
        skills: ['administrasi', 'editor', 'layout', 'desain', 'isbn', 'qc', 'distribusi'],
        pekerjaan: 'Administrator Penerbitan',
        instansi: 'Perpustakaan Nasional RI',
        profesi: 'Super Admin Trial',
        domisili: 'Jakarta Pusat',
        bio: 'Akun percobaan Super Admin untuk eksplorasi fitur SiPena dan Manajemen Penerbitan pada hosting trial Vercel.',
        karyaEksternal: [],
    },
    {
        id: 'trial-pengunjung-001',
        email: 'pengunjung.trial@sipena.id',
        password: 'SipenaTrial2026!',
        name: 'Pengunjung Trial SiPena',
        username: 'Pengunjung Trial SiPena',
        namaLengkap: 'Pengunjung Trial SiPena',
        role: 'pengunjung',
        status: 'active',
        isReviewer: false,
        isSuperAdmin: false,
        isVerifiedAuthor: false,
        isApplicant: false,
        emailVerified: true,
        avatarInitials: 'PT',
        skills: [],
        pekerjaan: 'Umum / Pembaca',
        instansi: 'Masyarakat Umum',
        profesi: 'Pembaca',
        domisili: 'Jakarta',
        bio: 'Akun percobaan Pengunjung untuk eksplorasi fitur baca, unduh buku, dan ulasan di hosting trial Vercel.',
        karyaEksternal: [],
    },
];

export function authenticateTrialAccount(email, password) {
    const cleanEmail = (email || '').trim().toLowerCase();
    const matched = TRIAL_DEMO_ACCOUNTS.find(
        (acc) => acc.email.toLowerCase() === cleanEmail && acc.password === password
    );
    if (!matched) return null;
    const { password: _pwd, ...safeUser } = matched;
    return safeUser;
}

export function getStoredTrialUser() {
    if (typeof window === 'undefined') return null;
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

export function saveStoredTrialUser(user) {
    if (typeof window === 'undefined') return;
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
    } catch {
        // ignore storage quota errors
    }
}

export function clearStoredTrialUser() {
    if (typeof window === 'undefined') return;
    try {
        localStorage.removeItem(STORAGE_KEY);
    } catch {
        // ignore
    }
}

// Data contoh ringkas agar halaman Dasbor Admin & Manajemen Penerbitan tampil rapi di mode trial
const SAMPLE_PROJECTS = [
    {
        id: 'PRJ-2026-TRIAL1',
        title: 'Pedoman Penerbitan Digital Perpusnas (Contoh Trial)',
        author: 'Tim Redaksi Perpusnas Press',
        category: 'terbitan',
        categoryLabel: 'Terbitan',
        type: 'reguler',
        typeLabel: 'Terbitan Reguler',
        workflowType: 'sequential',
        status: 'active',
        createdBy: 'trial-admin-001',
        score: 25,
        pageCount: 180,
        createdAt: new Date(Date.now() - 5 * 86400000).toISOString(),
        updatedAt: new Date().toISOString(),
        stages: [
            {
                id: 'stg-trial-1',
                projectId: 'PRJ-2026-TRIAL1',
                label: 'Kelengkapan Naskah',
                status: 'done',
                progress: 100,
                pjId: 'trial-admin-001',
                pj: { id: 'trial-admin-001', name: 'Admin Trial SiPena', avatarInitials: 'AT' },
                deadline: new Date(Date.now() - 2 * 86400000).toISOString().split('T')[0],
                score: 5,
                notes: [],
            },
            {
                id: 'stg-trial-2',
                projectId: 'PRJ-2026-TRIAL1',
                label: 'Penyuntingan',
                status: 'review',
                progress: 100,
                pjId: 'trial-admin-001',
                pj: { id: 'trial-admin-001', name: 'Admin Trial SiPena', avatarInitials: 'AT' },
                deadline: new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0],
                submittedAt: new Date().toISOString(),
                score: 10,
                notes: [],
            },
            {
                id: 'stg-trial-3',
                projectId: 'PRJ-2026-TRIAL1',
                label: 'Desain Sampul',
                status: 'active',
                progress: 50,
                pjId: 'trial-admin-001',
                pj: { id: 'trial-admin-001', name: 'Admin Trial SiPena', avatarInitials: 'AT' },
                deadline: new Date(Date.now() + 5 * 86400000).toISOString().split('T')[0],
                score: 10,
                notes: [],
            },
        ],
    },
];

const SAMPLE_EVENTS = [
    {
        id: 1,
        title: 'Bimbingan Teknis Penulisan Naskah Buku (Trial)',
        slug: 'bimtek-penulisan-naskah-trial',
        date: new Date(Date.now() + 14 * 86400000).toISOString(),
        location: 'Auditorium Perpustakaan Nasional RI / Daring',
        category: 'Workshop',
        status: 'upcoming',
        description: 'Kegiatan contoh untuk mode trial hosting Vercel.',
        image: '',
        canClaimCertificate: false,
    },
];

export function getTrialMockResponse(endpoint = '', method = 'GET') {
    const clean = endpoint.split('?')[0].replace(/^\/api/, '');
    const upperMethod = (method || 'GET').toUpperCase();

    if (upperMethod !== 'GET') {
        return { success: true, demo: true, message: 'Aksi disimulasikan pada Mode Trial Vercel.' };
    }

    if (clean === '/sipena/events' || clean.startsWith('/sipena/events/')) {
        if (clean === '/sipena/events/my-certificates') return [];
        if (clean.endsWith('/participants')) return [];
        if (clean === '/sipena/events') return SAMPLE_EVENTS;
        return SAMPLE_EVENTS[0];
    }

    if (clean === '/sipena/books' || clean.startsWith('/sipena/books/')) {
        if (clean.endsWith('/related')) return [];
        if (clean === '/sipena/books') return { books: [], total: 0, page: 1, totalPages: 1 };
        return null;
    }

    if (clean === '/sipena/stats') {
        return {
            totalBooks: 0,
            totalAuthors: 1,
            totalDownloads: 0,
            totalReads: 0,
            totalManuscripts: 0,
            totalEvents: SAMPLE_EVENTS.length,
            recentBooks: [],
            monthlyStats: [],
        };
    }

    if (clean === '/sipena/reports/overview') {
        return {
            summary: {
                totalBooks: 0,
                totalAuthors: 1,
                totalDownloads: 0,
                totalReads: 0,
                totalEvents: SAMPLE_EVENTS.length,
                totalManuscripts: 0,
            },
            booksByCategory: [],
            booksByYear: [],
            topBooks: [],
            manuscriptsByStatus: [],
            monthlyActivity: [],
        };
    }

    if (clean === '/sipena/manuscripts') return [];
    if (clean === '/sipena/authors') return [];
    if (clean.startsWith('/sipena/content')) return {};

    if (clean === '/projects') return { projects: SAMPLE_PROJECTS };
    if (clean === '/projects/archived') return { projects: [] };
    if (clean.startsWith('/projects/')) {
        return { project: SAMPLE_PROJECTS[0] };
    }

    if (clean === '/notifications') return { notifications: [] };
    if (clean === '/nip') return { history: [] };
    if (clean === '/documents' || clean === '/documents/trash/all') return { documents: [] };
    if (clean === '/users' || clean === '/admin/users' || clean === '/users/list') {
        const user = getStoredTrialUser() || TRIAL_DEMO_ACCOUNTS[0];
        return { users: [user] };
    }
    if (clean === '/rankings' || clean.startsWith('/rankings/')) {
        return { rankings: [], pjBusyness: [], stats: {} };
    }
    if (clean === '/chat/conversations') return { conversations: [] };
    if (clean.startsWith('/chat/')) return { messages: [], unreadCount: 0 };
    if (clean.startsWith('/settings')) return {};
    if (clean === '/profile') return { user: getStoredTrialUser() || TRIAL_DEMO_ACCOUNTS[0] };
    if (clean === '/telegram/status') return { linked: false };

    return {};
}
