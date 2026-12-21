export const DEFAULT_CHECKLIST_BY_STAGE: Record<string, string[]> = {
    // A. Kategori Terbitan (13 Tahapan Utama)
    "kelengkapan naskah": [
        "Naskah utuh (bagian awal/prelim, seluruh bab isi, daftar pustaka, hingga biodata penulis) dalam format dapat disunting (Word/Docs).",
        "Surat pernyataan keaslian naskah/bebas plagiarisme dan izin penerbitan sudah lengkap dan ditandatangani.",
        "Seluruh aset pendukung (foto, ilustrasi, grafik, tabel) tersedia beresolusi layak cetak dan aman secara hak cipta.",
        "Identitas dasar naskah (judul, nama lengkap & gelar penulis, sinopsis) sudah terverifikasi dan folder kerja tertata rapi.",
    ],
    "pembuatan surat penerimaan terbitan": [
        "Nomor surat, tanggal, dan format tata naskah dinas sudah sesuai pedoman instansi.",
        "Nama penerima (penulis/instansi), afiliasi, dan judul naskah tertulis akurat tanpa salah tik.",
        "Surat sudah ditandatangani pejabat berwenang (basah/TTE) dan arsip PDF final telah diunggah ke tautan kerja.",
    ],
    "penyuntingan": [
        "Ejaan, tanda baca, diksi, dan struktur kalimat sudah sesuai EYD V dan KBBI terbaru secara konsisten.",
        "Sistematika bab/subbab, penomoran, sitasi, dan daftar pustaka sudah sinkron dan akurat.",
        "Substansi, data/fakta, serta istilah teknis sudah diverifikasi dan bebas dari konten sensitif/pelanggaran etika publikasi.",
        "Seluruh catatan revisi (track changes/komentar) telah diselesaikan bersama penulis dan naskah bersih siap ditata letak.",
    ],
    "tata letak naskah": [
        "Ukuran buku, margin, bleed, jenis/ukuran huruf, dan hierarki judul–subjudul sesuai standar gaya selingkung penerbit.",
        "Halaman awal (prelim: halaman judul, halaman hak cipta/imprint, kata pengantar, daftar isi) lengkap dan nomor halamannya cocok dengan isi.",
        "Tidak ada cacat tata letak krusial (widow/orphan parah, tabel/gambar terpotong, teks menumpuk, atau missing font/link).",
        "Posisi halaman bab baru dan running head/footer sudah rapi serta konsisten hingga halaman akhir.",
    ],
    "penginputan nomor induk penerbitan": [
        "Kode klasifikasi (DDC), kode wilayah, tahun, dan nomor urut NIP sesuai kaidah dan tidak ganda di sistem.",
        "Metadata buku (judul, penulis, jenis terbitan) pada data NIP sama persis dengan naskah terbaru.",
        "Nomor NIP final telah dicatat/dibagikan untuk dicantumkan pada halaman hak cipta dan arsip proyek.",
    ],
    "desain sampul": [
        "Elemen wajib lengkap dan bebas salah tik: judul, subjudul, nama penulis, logo instansi, sinopsis belakang, serta area kosong barcode ISBN.",
        "Ukuran sampul (depan, belakang, dan lebar punggung/spine) sesuai ukuran buku dan ketebalan halaman.",
        "Profil warna (CMYK untuk cetak / RGB untuk digital), resolusi gambar minimal 300 dpi, dan bleed aman dari area potong.",
        "Seluruh aset visual (foto/ilustrasi/font) bebas masalah lisensi/hak cipta.",
    ],
    "pembuatan dummy": [
        "File sampul dan isi sudah tergabung utuh dalam format PDF pratinjau tanpa halaman hilang atau halaman kosong tak disengaja.",
        "Judul dan nama penulis pada sampul depan, punggung buku, halaman judul dalam, dan halaman hak cipta 100% seragam.",
        "Kualitas gambar, warna, dan keterbacaan teks sudah diperiksa pada tampilan 100% (tidak pecah atau bergeser).",
    ],
    "kendali kualitas": [
        "Pemeriksaan akhir halaman demi halaman (proofreading) selesai; bebas salah tik krusial pada sampul, halaman hak cipta, daftar isi, dan judul bab.",
        "Data halaman hak cipta lengkap dan akurat (penulis, penyunting, penata letak, perancang sampul, NIP, tahun terbit, alamat penerbit).",
        "Konsistensi visual (margin, nomor halaman, tabel, gambar, dan keterangan gambar) layak terbit.",
        "Seluruh temuan koreksi QC telah diperbaiki dan diverifikasi bersih pada file dummy.",
    ],
    "penerbitan isbn": [
        "Metadata pengajuan ISBN di sistem Perpusnas (judul, kepengarangan, edisi, media cetak/digital, jumlah halaman, ukuran) cocok 100% dengan dummy hasil QC.",
        "Permohonan ISBN disetujui serta nomor ISBN, KDT, dan file barcode resmi sudah diunduh.",
        "Nomor ISBN, KDT, dan barcode telah ditempatkan di folder kerja untuk dipasang pada Dummy Final.",
    ],
    "pembuatan dummy final": [
        "Nomor ISBN, KDT, dan barcode resmi sudah terpasang akurat pada halaman hak cipta dan sampul belakang (jelas/dapat dipindai, tidak terpotong).",
        "Seluruh koreksi terakhir sudah masuk; tersedia file siap cetak (CMYK + bleed jika cetak) dan versi digital (PDF/ePub untuk unggah).",
        "Pengecekan akhir seluruh halaman (embedded fonts, ukuran file, sampul depan hingga belakang) tuntas tanpa error.",
    ],
    "unggah ke sipena dan ipusnas": [
        "File terbitan final (isi dan sampul) beserta metadata lengkap sudah diunggah ke Sipena.",
        "File terbitan final dan metadata sudah diunggah ke iPusnas sesuai spesifikasi platform.",
        "Tampilan pratinjau pada kedua platform sudah dicek (tidak corrupt, sampul tampil benar, halaman terbuka normal) dan bukti/tautan tersimpan.",
    ],
    "pembuatan surat keterangan terbit": [
        "Nomor surat, tanggal, dan format tata naskah dinas sudah sesuai ketentuan instansi.",
        "Rincian terbitan pada surat (judul final, nama penulis, ISBN/e-ISBN, NIP, bulan/tahun terbit) sama persis dengan versi terbitan final.",
        "Surat telah ditandatangani pejabat berwenang (basah/TTE), dikirimkan ke pihak terkait, dan salinan PDF-nya diarsipkan.",
    ],
    "serah terima karya cetak dan rekam": [
        "Jumlah eksemplar karya cetak dan/atau salinan karya rekam digital sesuai ketentuan wajib serah simpan (KCKR/instansi).",
        "Berita Acara Serah Terima (BAST) atau tanda terima resmi telah ditandatangani pihak penyerah dan penerima.",
        "Bukti serah terima (scan BAST/resi/dokumentasi) telah diunggah ke tautan hasil kerja proyek.",
    ],

    // B. Tahapan Khusus Jenis Terjemahan
    "terjemahkan": [
        "Seluruh teks sumber diterjemahkan utuh (tidak ada paragraf, catatan kaki, atau tabel yang terlewat).",
        "Pesan teks sumber tersampaikan akurat dalam bahasa sasaran yang alami serta istilah khusus digunakan secara konsisten.",
        "Status izin hak terjemahan atau domain publik naskah sumber sudah diverifikasi.",
    ],
    "penyuntingan naskah terjemahan": [
        "Naskah terjemahan telah disandingkan dengan teks sumber; tidak ada distorsi makna, penghilangan, atau penambahan substansi.",
        "Alur bahasa sasaran luwes, mudah dipahami, dan sepenuhnya mematuhi EYD V serta KBBI.",
        "Penulisan nama tokoh, istilah asing (cetak miring/padanan), dan catatan penerjemah konsisten di seluruh naskah.",
    ],

    // C. Kategori Media Sosial
    "penyusunan teks": [
        "Informasi inti (judul buku/kegiatan, nama penulis/narasumber, tanggal, tautan) akurat dan bebas salah tik.",
        "Gaya bahasa sesuai karakter audiens dan etika komunikasi resmi instansi (bebas isu sensitif/SARA).",
        "Teks untuk visual (copy desain) ringkas dan terpisah jelas dari caption serta tagar wajib instansi.",
    ],
    "perancangan desain": [
        "Rasio/ukuran desain sesuai platform target (Feed, Story/Reels, dll.) dan teks berada di safe zone (tidak terpotong).",
        "Identitas visual instansi (logo, palet warna, tipografi) konsisten dan seluruh teks di dalam desain bebas salah tik.",
        "Aset visual tajam, bebas watermark, dan tidak melanggar hak cipta.",
    ],
    "tinjauan konten": [
        "Kesesuaian antara teks pada desain, caption, dan data sumber (judul, nama, jadwal, tautan) sudah diverifikasi ulang.",
        "Tidak ada kesalahan penyebutan instansi/pejabat atau konten yang menyalahi kebijakan publikasi.",
        "Konten dinyatakan final dan siap tayang tanpa revisi lanjutan.",
    ],
    "pengunggahan": [
        "Diunggah pada akun/kanal resmi yang tepat dengan caption, tagar, mention/tag, dan tautan aktif yang benar.",
        "Tampilan setelah tayang (urutan slide, thumbnail, pemotongan gambar, atau audio/video) sudah dicek langsung di platform.",
        "Tautan unggahan (URL post) telah disimpan pada tautan hasil kerja proyek.",
    ],
};

export function buildDefaultChecklistItems(stageId: string, label: string) {
    const key = (label || "").trim().toLowerCase();
    const texts = DEFAULT_CHECKLIST_BY_STAGE[key];
    if (!texts) return undefined;
    return texts.map((text, idx) => ({
        id: `chk-${stageId || key.replace(/[^a-z0-9]/g, "")}-${idx + 1}`,
        text,
    }));
}

export const DEFAULT_DEPENDS_ON_BY_STAGE: Record<string, string[]> = {
    "kelengkapan naskah": [],
    "pembuatan surat penerimaan terbitan": ["Kelengkapan Naskah"],
    "penyuntingan": ["Kelengkapan Naskah"],
    "tata letak naskah": ["Penyuntingan"],
    "penginputan nomor induk penerbitan": ["Kelengkapan Naskah"],
    "desain sampul": ["Kelengkapan Naskah"],
    "pembuatan dummy": ["Tata Letak Naskah", "Desain Sampul", "Penginputan Nomor Induk Penerbitan"],
    "kendali kualitas": ["Pembuatan Dummy", "Pembuatan Surat Penerimaan Terbitan"],
    "penerbitan isbn": ["Kendali Kualitas"],
    "pembuatan dummy final": ["Penerbitan ISBN"],
    "unggah ke sipena dan ipusnas": ["Pembuatan Dummy Final"],
    "pembuatan surat keterangan terbit": ["Unggah ke Sipena dan Ipusnas"],
    "serah terima karya cetak dan rekam": ["Unggah ke Sipena dan Ipusnas"],
    "terjemahkan": [],
    "penyuntingan naskah terjemahan": ["Terjemahkan"],
};

export function getDefaultDependsOn(label: string): string[] | undefined {
    const key = (label || "").trim().toLowerCase();
    return DEFAULT_DEPENDS_ON_BY_STAGE[key] ? [...DEFAULT_DEPENDS_ON_BY_STAGE[key]] : undefined;
}
