import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate, useLocation, Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useDialog } from '../context/DialogContext';
import { SipenaAPI, authClient } from '../lib/api';
import {
  User, Mail, MapPin, Calendar, Building2, Briefcase,
  Globe, FileText, Plus, Trash2, Save, Camera, ArrowLeft, Link as LinkIcon, Type, Hash, AlignLeft, Link2, CheckCircle, Download, PenTool, ExternalLink, Key, Sparkles, Clock, AlertCircle, BookOpen, Loader2, Award, Check
} from 'lucide-react';
import { generateAndDownloadCertificatePDF } from '../utils/certificatePdf';
import ManuscriptTrackingModal from '../components/ManuscriptTrackingModal';
import ImageCropModal from '../components/ImageCropModal';
import './AuthorDashboard.css';

const AuthorDashboard = () => {
  const { user, updateProfile, logout, isAuthor, isApplicant, isAdmin, isPending } = useAuth();
  const { showAlert, showConfirm, showToast } = useDialog();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [form, setForm] = useState({
    namaLengkap: user?.namaLengkap || user?.name || '',
    email: user?.email || '',
    profesi: user?.profesi || '',
    domisili: user?.domisili || (user?.kota ? `${user.kota}, ${user.provinsi}` : ''),
    bio: user?.bio || '',
    website: user?.website || '',
    tempatLahir: user?.tempatLahir || '',
    tanggalLahir: user?.tanggalLahir || '',
    pekerjaan: user?.pekerjaan || '',
    instansi: user?.instansi || '',
    alamat: user?.alamat || '',
    provinsi: user?.provinsi || '',
    kota: user?.kota || '',
    kecamatan: user?.kecamatan || '',
    kelurahan: user?.kelurahan || '',
    karyaEksternal: Array.isArray(user?.karyaEksternal) ? user.karyaEksternal : [],
    fotoProfil: user?.fotoProfil || user?.image || null,
  });

  // Sinkronkan form saat data session pengguna selesai dimuat
  useEffect(() => {
    if (user) {
      setForm({
        namaLengkap: user.namaLengkap || user.name || '',
        email: user.email || '',
        profesi: user.profesi || '',
        domisili: user.domisili || (user.kota ? `${user.kota}, ${user.provinsi}` : ''),
        bio: user.bio || '',
        website: user.website || '',
        tempatLahir: user.tempatLahir || '',
        tanggalLahir: user.tanggalLahir || '',
        pekerjaan: user.pekerjaan || '',
        instansi: user.instansi || '',
        alamat: user.alamat || '',
        provinsi: user.provinsi || '',
        kota: user.kota || '',
        kecamatan: user.kecamatan || '',
        kelurahan: user.kelurahan || '',
        karyaEksternal: Array.isArray(user.karyaEksternal) ? user.karyaEksternal : [],
        fotoProfil: user.fotoProfil || user.image || null,
      });
    }
  }, [user]);

  const [newKarya, setNewKarya] = useState({ judul: '', penerbit: '', tahun: '', url: '', storeName: '' });
  const [tokenAkselerasi, setTokenAkselerasi] = useState('');
  const [isSubmittingVerification, setIsSubmittingVerification] = useState(false);
  
  // State untuk form pengajuan naskah baru
  const [naskahBaru, setNaskahBaru] = useState({ judul: '', linkDrive: '' });
  const [naskahList, setNaskahList] = useState([]);
  const [trackingNaskah, setTrackingNaskah] = useState(null);
  const [resubmitModal, setResubmitModal] = useState({ isOpen: false, id: null, judul: '', linkDrive: '', catatan: '' });
  const [submittingResubmit, setSubmittingResubmit] = useState(false);

  // State untuk Kegiatan Saya (Live dari Database)
  const [kegiatanList, setKegiatanList] = useState([]);
  const [loadingKegiatan, setLoadingKegiatan] = useState(false);

  // State untuk Klaim Karya Perpusnas Press (Verifikasi Admin)
  const [bookClaims, setBookClaims] = useState([]);
  const [loadingClaims, setLoadingClaims] = useState(false);
  const [claimSearch, setClaimSearch] = useState('');
  const [claimCatalogResults, setClaimCatalogResults] = useState([]);
  const [searchingCatalog, setSearchingCatalog] = useState(false);
  const [submittingClaimId, setSubmittingClaimId] = useState(null);

  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const qTab = searchParams.get('tab');
  const [saved, setSaved] = useState(false);
  const [activeTab, setActiveTab] = useState(location.state?.tab || qTab || 'biodata');
  const [submittingNaskah, setSubmittingNaskah] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [cropModal, setCropModal] = useState({
    isOpen: false,
    imageSrc: null,
    fileName: 'foto-profil.jpg',
  });

  // Responsif jika ada perpindahan tab melalui navigation state atau URL query (?tab=...)
  useEffect(() => {
    const tabFromQuery = new URLSearchParams(location.search).get('tab');
    if (location.state?.tab) {
      setActiveTab(location.state.tab);
    } else if (tabFromQuery) {
      setActiveTab(tabFromQuery);
    }
  }, [location.state?.tab, location.search]);

  // Fungsi muat sertifikat kegiatan
  const fetchUserCertificates = useCallback(async () => {
    if (!user) return;
    try {
      setLoadingKegiatan(true);
      const data = await SipenaAPI.getMyCertificates();
      if (Array.isArray(data)) {
        setKegiatanList(data.map(item => ({
          id: item.id,
          eventId: item.eventId,
          judul: item.event?.title || 'Kegiatan SiPena',
          tanggal: item.event?.date || item.claimedAt,
          jamKegiatan: item.event?.time || '',
          certificateNumber: item.certificateNumber,
          tokenUsed: item.tokenUsed,
          statusPresensi: item.status || 'Hadir',
          claimedAt: item.claimedAt,
          nama: item.name,
          instansi: item.institution,
          certificateTemplateUrl: item.event?.certificateTemplateUrl || item.event?.certificate_template_url,
          certNamePosY: item.event?.certNamePosY || item.event?.cert_name_pos_y,
          certFontSize: item.event?.certFontSize || item.event?.cert_font_size,
          certFontFamily: item.event?.certFontFamily || item.event?.cert_font_family,
        })));
      }
    } catch (err) {
      console.warn('Failed to load user certificates:', err);
    } finally {
      setLoadingKegiatan(false);
    }
  }, [user]);

  // Muat sertifikat saat user siap atau saat tab kegiatan dibuka
  useEffect(() => {
    if (user) {
      fetchUserCertificates();
    }
  }, [user, fetchUserCertificates]);

  useEffect(() => {
    if (activeTab === 'kegiatan' && user) {
      fetchUserCertificates();
    }
  }, [activeTab, user, fetchUserCertificates]);

  // Muat riwayat pengajuan naskah asli dari database
  useEffect(() => {
    if (!user) return;
    const fetchUserManuscripts = async () => {
      try {
        const data = await SipenaAPI.getManuscripts();
        if (Array.isArray(data)) {
          const mapped = data.map(n => ({
            id: n.id,
            judul: n.title,
            linkDrive: n.fileUrl,
            tanggal: n.createdAt ? new Date(n.createdAt).toISOString().split('T')[0] : '-',
            status: n.status === 'pending' ? 'Menunggu'
                  : n.status === 'revision' ? 'Perlu Revisi'
                  : n.status === 'approved' ? 'Disetujui'
                  : n.status === 'in_progress' ? 'Sedang Diproses'
                  : n.status === 'published' ? 'Sudah Terbit'
                  : n.status === 'rejected' ? 'Ditolak'
                  : n.status,
            rawStatus: n.status,
            projectId: n.projectId,
            bookId: n.bookId,
            projectTracking: n.projectTracking || null,
            alasan: n.reviewerNotes || ''
          }));
          setNaskahList(mapped);

          // Jika ada naskah yang sudah terbit dan belum ada tab spesifik yang dipilih via state, otomatis tab Profil Penulis Publik terbuka
          const hasPublished = mapped.some(n => n.rawStatus === 'published' || n.status === 'Sudah Terbit');
          if (hasPublished && !location.state?.tab && activeTab === 'biodata') {
            setActiveTab('karya');
          }
        }
      } catch (err) {
        console.warn('Failed to load user manuscripts:', err);
      }
    };

    fetchUserManuscripts();
  }, [user, location.state?.tab]);

  // Fetch klaim karya Perpusnas Press milik penulis
  const fetchMyBookClaims = async () => {
    if (!user?.id) return;
    setLoadingClaims(true);
    try {
      const data = await SipenaAPI.getMyBookClaims();
      setBookClaims(Array.isArray(data) ? data : []);
    } catch (err) {
      console.warn('Gagal mengambil klaim karya:', err);
    } finally {
      setLoadingClaims(false);
    }
  };

  useEffect(() => {
    if (user?.id) {
      fetchMyBookClaims();
    }
  }, [user?.id]);

  // Pencarian katalog buku Perpusnas Press untuk klaim karya (debounce 350ms)
  useEffect(() => {
    const q = claimSearch.trim();
    if (q.length < 2) {
      setClaimCatalogResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingCatalog(true);
      try {
        const res = await SipenaAPI.getBooks({ search: q, limit: 8 });
        const list = Array.isArray(res) ? res : (Array.isArray(res?.books) ? res.books : []);
        setClaimCatalogResults(list.slice(0, 8));
      } catch {
        setClaimCatalogResults([]);
      } finally {
        setSearchingCatalog(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [claimSearch]);

  const handleClaimBook = async (bookId) => {
    setSubmittingClaimId(bookId);
    try {
      const res = await SipenaAPI.claimBook(bookId);
      showToast({ message: res?.message || 'Klaim karya berhasil diajukan. Menunggu persetujuan Admin.', type: 'success' });
      setClaimSearch('');
      setClaimCatalogResults([]);
      await fetchMyBookClaims();
    } catch (err) {
      showToast({ message: err.response?.data?.error || err.message || 'Gagal mengajukan klaim karya.', type: 'error' });
    } finally {
      setSubmittingClaimId(null);
    }
  };

  const handleRemoveBookClaim = async (bookId, bookTitle) => {
    const ok = await showConfirm({
      title: 'Hapus / Batalkan Tautan Karya',
      message: `Hapus tautan buku "${bookTitle}" dari profil Anda?`,
      type: 'danger',
      confirmText: 'Ya, Hapus'
    });
    if (!ok) return;
    try {
      await SipenaAPI.removeMyBookClaim(bookId);
      showToast({ message: 'Tautan karya berhasil dihapus dari profil Anda.', type: 'success' });
      await fetchMyBookClaims();
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'Gagal menghapus tautan karya.', type: 'error' });
    }
  };

  const hasPublishedManuscript = naskahList.some(n => n.status === 'Sudah Terbit' || n.rawStatus === 'published');
  const hasAuthorAccess = isAuthor || user?.role === 'penulis' || hasPublishedManuscript;

  // SEMUA HOOKS DI ATAS SUDAH DIEKSEKUSI.
  // SEKARANG AMAN UNTUK CONDITIONAL RETURNS:

  // Menunggu pengecekan sesi Better-Auth
  if (isPending) {
    return (
      <main className="author-dashboard-page" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', gap: '1rem' }}>
        <div style={{ width: 36, height: 36, border: '3px solid #2563eb', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Memuat profil pengguna...</p>
      </main>
    );
  }

  // Pengalihan deklaratif jika belum login
  if (!user) {
    return <Navigate to="/login" replace state={{ from: '/profil-saya' }} />;
  }

  // Pengalihan jika akun adalah staf / admin
  if (isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm(prev => ({ ...prev, [name]: value }));
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        showToast({ message: 'Ukuran foto maksimal 5 MB', type: 'error' });
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = (ev) => {
        setCropModal({
          isOpen: true,
          imageSrc: ev.target.result,
          fileName: file.name,
        });
      };
      reader.readAsDataURL(file);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCropConfirm = async (croppedFile, croppedDataUrl) => {
    setCropModal(prev => ({ ...prev, isOpen: false, imageSrc: null }));
    // Tampilkan preview foto yang telah dipotong
    setForm(prev => ({ ...prev, fotoProfil: croppedDataUrl }));

    // Langsung unggah foto ke server DAN simpan permanen ke database user agar bertahan saat refresh
    try {
      setIsUploadingPhoto(true);
      showToast({ message: 'Mengunggah & menyimpan foto profil...', type: 'info' });
      const uploadRes = await SipenaAPI.uploadAvatar(croppedFile);
      if (uploadRes?.url) {
        const updatedForm = { ...form, fotoProfil: uploadRes.url, image: uploadRes.url };
        setForm(updatedForm);
        await updateProfile(updatedForm);
        showToast({ message: 'Foto profil berhasil diunggah dan tersimpan permanen!', type: 'success' });
      }
    } catch (err) {
      console.error('Gagal unggah/simpan foto profil:', err);
      showToast({ message: 'Gagal menyimpan foto profil: ' + (err.response?.data?.error || err.message || 'Coba lagi'), type: 'error' });
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleAddKarya = () => {
    if (!newKarya.judul.trim()) {
      showToast({ message: 'Mohon isi Judul Buku terlebih dahulu sebelum menambahkan ke draf.', type: 'error' });
      return;
    }
    setForm(prev => ({
      ...prev,
      karyaEksternal: [...prev.karyaEksternal, { 
        ...newKarya, 
        judul: newKarya.judul.trim(),
        penerbit: newKarya.penerbit.trim(),
        storeName: newKarya.storeName.trim() || 'Toko Buku',
        id: Date.now() 
      }]
    }));
    setNewKarya({ judul: '', penerbit: '', tahun: '', url: '', storeName: '' });
  };

  const handleRemoveKarya = (id) => {
    setForm(prev => ({
      ...prev,
      karyaEksternal: prev.karyaEksternal.filter(k => k.id !== id)
    }));
  };

  const handleSave = async () => {
    try {
      await updateProfile(form);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
      showToast({ message: 'Profil dan biodata berhasil diperbarui secara permanen!', type: 'success' });
    } catch (err) {
      showToast({ message: 'Gagal memperbarui profil: ' + (err.message || 'Terjadi kesalahan sistem'), type: 'error' });
    }
  };

  const handleKirimPengajuanPenulis = async () => {
    if (!form.namaLengkap.trim()) {
      showToast({ message: 'Mohon isi nama penulis/pena Anda', type: 'error' });
      return;
    }
    if (!form.bio.trim()) {
      showToast({ message: 'Mohon isi biografi singkat kepenulisan Anda', type: 'error' });
      return;
    }

    // Jika pengguna sudah mengetik buku di kolom input tapi lupa klik "+ Tambahkan Buku ke Draf", ikut sertakan otomatis
    let karyaToSubmit = Array.isArray(form.karyaEksternal) ? [...form.karyaEksternal] : [];
    if (newKarya.judul.trim()) {
      karyaToSubmit.push({
        ...newKarya,
        judul: newKarya.judul.trim(),
        penerbit: newKarya.penerbit.trim(),
        storeName: newKarya.storeName.trim() || 'Toko Buku',
        id: Date.now(),
      });
    }

    if (karyaToSubmit.length === 0) {
      showToast({ message: 'Mohon tambahkan minimal 1 buku yang pernah Anda terbitkan', type: 'error' });
      return;
    }

    const confirmed = await showConfirm({
      title: 'Kirim Pengajuan Verifikasi Penulis?',
      message: tokenAkselerasi.trim() 
        ? 'Anda menyertakan Token Akselerasi. Sistem akan langsung memvalidasi token dan mengaktifkan status Penulis Anda.'
        : 'Draf portofolio Anda akan dikirim ke Tim Redaksi Perpusnas Press untuk ditinjau.',
      type: 'info',
      confirmText: 'Ya, Kirim Pengajuan',
      cancelText: 'Periksa Kembali'
    });

    if (!confirmed) return;

    try {
      setIsSubmittingVerification(true);
      const res = await SipenaAPI.submitAuthorRequest({
        ...form,
        karyaEksternal: karyaToSubmit,
        token: tokenAkselerasi.trim()
      });

      // Wajib bypass cookieCache Better Auth agar role baru ('penulis' / 'calon_penulis') & bio langsung terbaca setelah reload
      await authClient.getSession({ query: { disableCookieCache: true } }).catch(() => {});

      if (res.instantApproved) {
        await showAlert({
          title: '🎉 Selamat! Akun Berhasil Diverifikasi',
          message: 'Token Akselerasi valid! Akun Anda kini telah resmi menjadi Penulis Terverifikasi Perpusnas Press. Tab profil publik dan pengajuan naskah kini telah terbuka.',
          type: 'success',
          confirmText: 'Mulai Kelola Profil'
        });
        window.location.href = '/profil-saya?tab=karya';
      } else {
        await showAlert({
          title: 'Pengajuan Berhasil Dikirim',
          message: 'Draf portofolio Anda telah tersimpan dan sedang dalam antrean review tim redaksi Perpusnas Press. Kami akan segera memperbarui status akun Anda.',
          type: 'success',
          confirmText: 'Selesai'
        });
        window.location.reload();
      }
    } catch (err) {
      showAlert({
        title: 'Pengajuan Gagal',
        message: err.response?.data?.error || err.message || 'Terjadi kesalahan saat mengirim pengajuan verifikasi.',
        type: 'danger',
        confirmText: 'Tutup'
      });
    } finally {
      setIsSubmittingVerification(false);
    }
  };



  const handleAjukanNaskah = async (e) => {
    e.preventDefault();
    if (!naskahBaru.judul.trim() || !naskahBaru.linkDrive.trim()) {
      showToast({ message: 'Mohon isi judul dan link file naskah Anda', type: 'error' });
      return;
    }
    const judulDiajukan = naskahBaru.judul.trim();
    const linkDiajukan = naskahBaru.linkDrive.trim();

    try {
      setSubmittingNaskah(true);
      const res = await SipenaAPI.createManuscript({
        title: judulDiajukan,
        fileUrl: linkDiajukan,
        authorId: user?.id,
      });

      const newEntry = {
        id: res?.id || Date.now(),
        judul: judulDiajukan,
        linkDrive: linkDiajukan,
        tanggal: new Date().toISOString().split('T')[0],
        status: 'Menunggu',
        alasan: ''
      };
      setNaskahList(prev => [newEntry, ...prev]);
      setNaskahBaru({ judul: '', linkDrive: '' });

      showAlert({
        title: 'Naskah Berhasil Diajukan!',
        message: `Naskah "${judulDiajukan}" berhasil dikirim ke sistem kurasi redaksi. Tim editor Perpusnas Press akan segera menelaah kelayakan naskah Anda.`,
        type: 'success',
        confirmText: 'Mengerti'
      });
    } catch (err) {
      console.error('Failed to submit manuscript:', err);
      showAlert({
        title: 'Pengajuan Naskah Gagal',
        message: err.response?.data?.error || err.message || 'Terjadi kesalahan pada server saat mengirim naskah. Silakan coba beberapa saat lagi.',
        type: 'danger',
        confirmText: 'Tutup'
      });
    } finally {
      setSubmittingNaskah(false);
    }
  };

  // Helper format tanggal Indonesia aman
  const formatTanggal = (d) => {
    if (!d) return '-';
    const parsed = new Date(d);
    if (isNaN(parsed.getTime())) return '-';
    return parsed.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  };

  const downloadSertifikat = async (kegiatan) => {
    if (!kegiatan) return;
    try {
      await generateAndDownloadCertificatePDF({
        templateUrl: kegiatan.certificateTemplateUrl || kegiatan.certificate_template_url,
        recipientName: kegiatan.nama || user?.namaLengkap || user?.name || user?.username || 'Peserta Terdaftar',
        institution: kegiatan.instansi || '',
        certNumber: kegiatan.certificateNumber || `SIPENA/CERT/${new Date().getFullYear()}/XI/0001`,
        eventTitle: kegiatan.judul || 'Kegiatan SiPena',
        eventDateStr: formatTanggal(kegiatan.tanggal),
        eventTimeStr: kegiatan.jamKegiatan || '',
        namePosY: kegiatan.certNamePosY || kegiatan.cert_name_pos_y || 96,
        certFontSize: kegiatan.certFontSize || kegiatan.cert_font_size || 24,
        certFontFamily: kegiatan.certFontFamily || kegiatan.cert_font_family || 'helvetica',
      });
      showToast({ message: 'Sertifikat berhasil diunduh dalam format PDF!', type: 'success' });
    } catch (err) {
      console.error('Gagal mengunduh sertifikat:', err);
      showToast({ message: 'Gagal mengunduh file sertifikat.', type: 'danger' });
    }
  };

  const infoItems = [
    { label: 'Email', value: user.email, icon: <Mail size={16} /> },
    { label: 'Tempat & Tanggal Lahir', value: user.tempatLahir && user.tanggalLahir ? `${user.tempatLahir}, ${new Date(user.tanggalLahir).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}` : '-', icon: <Calendar size={16} /> },
    { label: 'Status', value: user.status || '-', icon: <Briefcase size={16} /> },
    { label: 'Instansi / Lembaga', value: user.instansi || '-', icon: <Building2 size={16} /> },
  ];

  return (
    <main className="dashboard-page">
      <div className="container">
        <div className="dashboard-header">
          <button className="back-link-btn" onClick={() => navigate('/')}>
            <ArrowLeft size={16} /> Kembali ke Beranda
          </button>
          <h1 className="dashboard-title">Profil Saya</h1>
          <p className="dashboard-subtitle">Kelola informasi, naskah, dan sertifikat kegiatan Anda.</p>
        </div>

        <div className="dashboard-grid">

          {/* ── LEFT SIDEBAR ─────────────────────────────────────── */}
          <aside className="dashboard-sidebar">
            {/* Photo */}
            <div className="profile-photo-section">
              <div className="photo-wrapper" onClick={() => fileInputRef.current.click()}>
                {form.fotoProfil ? (
                  <img src={form.fotoProfil} alt="Foto Profil" className="photo-img" />
                ) : (
                  <div className="photo-placeholder">
                    <User size={48} color="#94a3b8" />
                  </div>
                )}
                <div className="photo-overlay">
                  {isUploadingPhoto ? <Loader2 size={20} className="animate-spin" /> : <Camera size={20} />}
                  <span>{isUploadingPhoto ? 'Mengunggah...' : 'Ganti Foto'}</span>
                </div>
              </div>
              <input
                type="file"
                ref={fileInputRef}
                accept="image/*"
                onChange={handlePhotoChange}
                style={{ display: 'none' }}
              />
              <h2 className="sidebar-name">{user.namaLengkap || user.username}</h2>
              <span className="role-badge" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                {hasAuthorAccess ? (
                  <>
                    <PenTool size={13} /> Penulis Terverifikasi
                  </>
                ) : user?.isApplicant || user?.role === 'calon_penulis' ? (
                  <span style={{ color: '#d97706', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Clock size={13} /> Menunggu Verifikasi
                  </span>
                ) : (
                  <>
                    <User size={13} /> Pengunjung
                  </>
                )}
              </span>
            </div>

            {/* Static info */}
            <div className="sidebar-info-list">
              {infoItems.map((item, i) => (
                <div key={i} className="info-row">
                  <span className="info-row-icon">{item.icon}</span>
                  <div>
                    <span className="info-row-label">{item.label}</span>
                    <span className="info-row-value">{item.value}</span>
                  </div>
                </div>
              ))}
            </div>

            <button className="btn-logout" onClick={() => { logout(); navigate('/'); }}>
              Keluar dari Akun
            </button>
          </aside>

          {/* ── RIGHT CONTENT ─────────────────────────────────────── */}
          <div className="dashboard-content">
            {/* Tabs */}
            <div className="dash-tabs">
              <button className={`dash-tab ${activeTab === 'biodata' ? 'active' : ''}`} onClick={() => setActiveTab('biodata')}>
                <User size={16} /> Biodata & Profil
              </button>
              <button className={`dash-tab ${activeTab === 'naskah' ? 'active' : ''}`} onClick={() => setActiveTab('naskah')}>
                <FileText size={16} /> Pengajuan Naskah
              </button>
              <button className={`dash-tab ${activeTab === 'kegiatan' ? 'active' : ''}`} onClick={() => setActiveTab('kegiatan')}>
                <Calendar size={16} /> Kegiatan Saya
                {kegiatanList.length > 0 && (
                  <span style={{ fontSize: '0.72rem', padding: '0.1rem 0.45rem', borderRadius: '10px', background: '#dbeafe', color: '#1e40af', marginLeft: '0.35rem', fontWeight: 700 }}>
                    {kegiatanList.length}
                  </span>
                )}
              </button>
              {hasAuthorAccess ? (
                <button className={`dash-tab ${activeTab === 'karya' ? 'active' : ''}`} onClick={() => setActiveTab('karya')}>
                  <PenTool size={16} /> Profil Penulis Publik
                </button>
              ) : (
                <button className={`dash-tab ${activeTab === 'pengajuan-penulis' ? 'active' : ''}`} onClick={() => setActiveTab('pengajuan-penulis')}>
                  <CheckCircle size={16} /> Verifikasi Penulis
                  {(user?.isApplicant || user?.role === 'calon_penulis') && (
                    <span style={{ fontSize: '0.72rem', padding: '0.1rem 0.45rem', borderRadius: '10px', background: '#fef3c7', color: '#b45309', marginLeft: '0.35rem', fontWeight: 600 }}>
                      Review
                    </span>
                  )}
                </button>
              )}
            </div>

            {/* ── TAB 1: BIODATA ─────────────────────────────────── */}
            {activeTab === 'biodata' && (
              <div className="tab-panel">
                <div className="form-section">
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                    <div className="form-group">
                      <label>Tempat Lahir</label>
                      <div className="input-with-icon">
                        <MapPin size={18} className="input-icon" />
                        <input type="text" name="tempatLahir" value={form.tempatLahir} onChange={handleChange} placeholder="Kota Kelahiran" />
                      </div>
                    </div>
                    <div className="form-group">
                      <label>Tanggal Lahir</label>
                      <div className="input-with-icon">
                        <Calendar size={18} className="input-icon" />
                        <input type="date" name="tanggalLahir" value={form.tanggalLahir} onChange={handleChange} />
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                    <div className="form-group">
                      <label>Status / Pekerjaan</label>
                      <div className="input-with-icon">
                        <Briefcase size={18} className="input-icon" />
                        <select name="pekerjaan" value={form.pekerjaan} onChange={handleChange}>
                          <option value="">-- Pilih --</option>
                          <option value="Pelajar/Mahasiswa">Pelajar/Mahasiswa</option>
                          <option value="PNS">PNS</option>
                          <option value="Pegawai Swasta">Pegawai Swasta</option>
                          <option value="Wiraswasta">Wiraswasta</option>
                          <option value="Lainnya">Lainnya</option>
                        </select>
                      </div>
                    </div>
                    <div className="form-group">
                      <label>Instansi / Lembaga</label>
                      <div className="input-with-icon">
                        <Building2 size={18} className="input-icon" />
                        <input type="text" name="instansi" value={form.instansi} onChange={handleChange} placeholder="Nama Instansi/Lembaga Anda" />
                      </div>
                    </div>
                  </div>

                  <div className="form-group">
                    <label>Alamat Lengkap</label>
                    <div className="input-with-icon textarea-container">
                      <MapPin size={18} className="input-icon textarea-icon" />
                      <textarea name="alamat" value={form.alamat} onChange={handleChange} rows="3" placeholder="Jalan, RT/RW, Nomor Rumah"></textarea>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                    <div className="form-group">
                      <label>Provinsi</label>
                      <div className="input-with-icon">
                        <MapPin size={18} className="input-icon" />
                        <input type="text" name="provinsi" value={form.provinsi} onChange={handleChange} placeholder="Provinsi" />
                      </div>
                    </div>
                    <div className="form-group">
                      <label>Kota/Kabupaten</label>
                      <div className="input-with-icon">
                        <MapPin size={18} className="input-icon" />
                        <input type="text" name="kota" value={form.kota} onChange={handleChange} placeholder="Kota/Kabupaten" />
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                    <div className="form-group">
                      <label>Kecamatan</label>
                      <div className="input-with-icon">
                        <MapPin size={18} className="input-icon" />
                        <input type="text" name="kecamatan" value={form.kecamatan} onChange={handleChange} placeholder="Kecamatan" />
                      </div>
                    </div>
                    <div className="form-group">
                      <label>Kelurahan</label>
                      <div className="input-with-icon">
                        <MapPin size={18} className="input-icon" />
                        <input type="text" name="kelurahan" value={form.kelurahan} onChange={handleChange} placeholder="Kelurahan" />
                      </div>
                    </div>
                  </div>

                  <button className="btn btn-primary" onClick={() => {
                    handleSave();
                    showToast({ message: 'Profil dan biodata berhasil diperbarui!', type: 'success' });
                  }} style={{ marginTop: '1rem' }}>
                    <Save size={16} /> Simpan Perubahan
                  </button>
                </div>
              </div>
            )}

            {/* ── TAB PENGAJUAN / VERIFIKASI PENULIS (Opsi 1 Disempurnakan) ── */}
            {activeTab === 'pengajuan-penulis' && !isAuthor && (
              <div className="tab-panel">
                {(user?.isApplicant || user?.role === 'calon_penulis') ? (
                  <div className="author-draft-card" style={{ borderLeft: '5px solid #f59e0b', background: 'white' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem', marginBottom: '1.25rem' }}>
                      <div style={{ background: '#fef3c7', padding: '0.75rem', borderRadius: '50%', color: '#d97706', display: 'flex' }}>
                        <Clock size={28} />
                      </div>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                          <h3 style={{ margin: 0, color: '#92400e', fontSize: '1.25rem' }}>Pengajuan Verifikasi Sedang Ditinjau</h3>
                          <span style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem', borderRadius: '50px', background: '#fef3c7', color: '#b45309', fontWeight: 600 }}>
                            Dalam Antrean
                          </span>
                        </div>
                        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.92rem', lineHeight: '1.5' }}>
                          Terima kasih! Draf portofolio kepenulisan Anda telah kami terima dan sedang ditelaah oleh Tim Redaksi Perpusnas Press. Begitu disetujui, akun Anda otomatis menjadi <strong>Penulis Terverifikasi</strong> dan tab Profil Publik & Pengajuan Naskah akan langsung aktif.
                        </p>
                      </div>
                    </div>

                    <div style={{ background: 'var(--bg-secondary)', padding: '1.25rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
                      <h4 style={{ margin: '0 0 0.85rem', fontSize: '0.95rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <FileText size={16} color="var(--accent-color)" /> Ringkasan Draf yang Diajukan:
                      </h4>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', fontSize: '0.875rem' }}>
                        <div>
                          <span style={{ color: 'var(--text-tertiary)', display: 'block', fontSize: '0.78rem' }}>Nama Penulis Publik</span>
                          <strong style={{ color: 'var(--text-primary)' }}>{form.namaLengkap || user.namaLengkap}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-tertiary)', display: 'block', fontSize: '0.78rem' }}>Bidang / Profesi Kepenulisan</span>
                          <strong style={{ color: 'var(--text-primary)' }}>{form.profesi || '-'}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-tertiary)', display: 'block', fontSize: '0.78rem' }}>Domisili Publik</span>
                          <strong style={{ color: 'var(--text-primary)' }}>{form.domisili || '-'}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-tertiary)', display: 'block', fontSize: '0.78rem' }}>Jumlah Karya Diajukan</span>
                          <strong style={{ color: 'var(--text-primary)' }}>{form.karyaEksternal.length} buku</strong>
                        </div>
                      </div>

                      {form.bio && (
                        <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px dashed var(--border-color)', fontSize: '0.85rem' }}>
                          <span style={{ color: 'var(--text-tertiary)', display: 'block', fontSize: '0.78rem', marginBottom: '0.2rem' }}>Draf Biografi:</span>
                          <p style={{ margin: 0, color: 'var(--text-secondary)', fontStyle: 'italic', lineHeight: '1.6' }}>"{form.bio}"</p>
                        </div>
                      )}

                      {form.karyaEksternal.length > 0 && (
                        <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px dashed var(--border-color)' }}>
                          <span style={{ color: 'var(--text-tertiary)', display: 'block', fontSize: '0.78rem', marginBottom: '0.5rem' }}>Daftar Buku di Penerbit Lain:</span>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                            {form.karyaEksternal.map(k => (
                              <div key={k.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'white', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)', fontSize: '0.85rem' }}>
                                <div>
                                  <strong>{k.judul}</strong> · <span style={{ color: 'var(--text-secondary)' }}>{k.penerbit} ({k.tahun})</span>
                                </div>
                                <span className="store-link" style={{ fontSize: '0.75rem', padding: '0.2rem 0.6rem' }}>
                                  {k.storeName || 'Beli Buku'} ↗
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div>
                    <div style={{ background: 'linear-gradient(135deg, #1e3a8a, #2563eb)', color: 'white', padding: '1.5rem 2rem', borderRadius: 'var(--radius-lg)', marginBottom: '2rem', boxShadow: 'var(--shadow-md)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
                        <Sparkles size={24} color="#fef08a" />
                        <h3 style={{ margin: 0, fontSize: '1.35rem', color: 'white' }}>Upgrade Menjadi Penulis Terverifikasi</h3>
                      </div>
                      <p style={{ margin: 0, fontSize: '0.92rem', opacity: 0.9, lineHeight: '1.6', maxWidth: '750px' }}>
                        Tingkatkan akun Pengunjung Anda. Sebagai Penulis resmi Perpusnas Press, Anda dapat memiliki laman profil penulis publik, memamerkan portofolio buku di penerbit lain, dan mengajukan draf naskah langsung ke meja redaksi.
                      </p>
                    </div>

                    <div className="form-section">
                      <h4 style={{ fontSize: '1.1rem', color: 'var(--text-primary)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <PenTool size={18} color="var(--accent-color)" /> Langkah 1: Siapkan Draf Profil Kepenulisan Anda
                      </h4>
                      <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
                        Data ini akan langsung menjadi profil publik Anda di SiPena setelah disetujui.
                      </p>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                        <div className="form-group">
                          <label>Nama Penulis / Nama Pena *</label>
                          <div className="input-with-icon">
                            <User size={18} className="input-icon" />
                            <input type="text" name="namaLengkap" value={form.namaLengkap} onChange={handleChange} placeholder="Contoh: Dinda Marlina Carolina" required />
                          </div>
                        </div>

                        <div className="form-group">
                          <label>Bidang / Profesi Kepenulisan *</label>
                          <div className="input-with-icon">
                            <PenTool size={18} className="input-icon" />
                            <input type="text" name="profesi" value={form.profesi} onChange={handleChange} placeholder="Contoh: Penulis & Peneliti Sastra" required />
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                        <div className="form-group">
                          <label>Domisili / Wilayah *</label>
                          <div className="input-with-icon">
                            <MapPin size={18} className="input-icon" />
                            <input type="text" name="domisili" value={form.domisili} onChange={handleChange} placeholder="Contoh: Yogyakarta, Indonesia" required />
                          </div>
                        </div>

                        <div className="form-group">
                          <label>Website / Portofolio / Medsos (Opsional)</label>
                          <div className="input-with-icon">
                            <Globe size={18} className="input-icon" />
                            <input type="text" name="website" value={form.website} onChange={handleChange} placeholder="www.dindamarlina.com atau link medsos" />
                          </div>
                        </div>
                      </div>

                      <div className="form-group">
                        <label>Biografi Singkat Kepenulisan *</label>
                        <div className="input-with-icon textarea-container">
                          <FileText size={18} className="input-icon textarea-icon" />
                          <textarea name="bio" value={form.bio} onChange={handleChange} rows="4" placeholder="Ceritakan ketertarikan sastra, pengalaman menulis, dan latar belakang karya Anda..." required></textarea>
                        </div>
                      </div>

                      {/* Karya Eksternal Tambahan saat Pendaftaran */}
                      <div style={{ marginTop: '1.5rem', background: 'var(--bg-secondary)', padding: '1.25rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
                        <h5 style={{ margin: '0 0 0.5rem', fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                          Buku yang Pernah Diterbitkan di Penerbit Lain (Minimal 1) *
                        </h5>
                        <p style={{ margin: '0 0 1rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                          Sertakan judul buku, penerbit, tahun, dan link toko pembelian agar calon pembaca dapat menjangkau karya Anda.
                        </p>

                        {/* List Karya yang sudah ditambahkan */}
                        {form.karyaEksternal.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1rem' }}>
                            {form.karyaEksternal.map(k => (
                              <div key={k.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'white', padding: '0.6rem 0.85rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}>
                                <div>
                                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{k.judul}</div>
                                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                    {k.penerbit}{k.tahun ? ` (${k.tahun})` : ''} · <span style={{ color: 'var(--accent-color)' }}>Beli di {k.storeName || 'Toko Buku'}</span>
                                  </div>
                                </div>
                                <button type="button" onClick={() => handleRemoveKarya(k.id)} style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '0.3rem' }} title="Hapus">
                                  <Trash2 size={16} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Input tambah karya baru */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.6rem' }}>
                          <input type="text" placeholder="Judul Buku *" value={newKarya.judul} onChange={e => setNewKarya(p => ({ ...p, judul: e.target.value }))} style={{ padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)', fontSize: '0.85rem' }} />
                          <input type="text" placeholder="Penerbit *" value={newKarya.penerbit} onChange={e => setNewKarya(p => ({ ...p, penerbit: e.target.value }))} style={{ padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)', fontSize: '0.85rem' }} />
                          <input type="text" placeholder="Tahun (e.g. 2023)" value={newKarya.tahun} onChange={e => setNewKarya(p => ({ ...p, tahun: e.target.value }))} style={{ padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)', fontSize: '0.85rem' }} />
                          <input type="text" placeholder="Nama Toko (e.g. Gramedia.com)" value={newKarya.storeName} onChange={e => setNewKarya(p => ({ ...p, storeName: e.target.value }))} style={{ padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)', fontSize: '0.85rem' }} />
                          <input type="url" placeholder="URL Link Toko *" value={newKarya.url} onChange={e => setNewKarya(p => ({ ...p, url: e.target.value }))} style={{ padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)', fontSize: '0.85rem' }} />
                        </div>
                        <button type="button" className="btn btn-outline" onClick={handleAddKarya} style={{ marginTop: '0.75rem', padding: '0.4rem 0.8rem', fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                          <Plus size={15} /> Tambahkan Buku ke Draf
                        </button>
                      </div>

                      {/* Langkah 2: Token Akselerasi Opsional */}
                      <div className="token-input-box">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
                          <Key size={18} color="#2563eb" />
                          <h5 style={{ margin: 0, fontSize: '0.95rem', color: '#1e3a8a' }}>Langkah 2: Token Akselerasi Perpusnas Press (Opsional)</h5>
                        </div>
                        <p style={{ margin: '0 0 0.75rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                          Punya kode token undangan khusus dari tim redaksi? Masukkan kode token di bawah untuk langsung diverifikasi secara instan tanpa masa tunggu antrean review.
                        </p>
                        <div style={{ maxWidth: '400px' }}>
                          <input 
                            type="text" 
                            placeholder="Contoh: PERPUSNAS-PENULIS-2026" 
                            value={tokenAkselerasi} 
                            onChange={e => setTokenAkselerasi(e.target.value)}
                            style={{ width: '100%', padding: '0.6rem 0.8rem', borderRadius: 'var(--radius-md)', border: '1px solid #bfdbfe', background: 'white', fontWeight: 600, letterSpacing: '0.5px' }}
                          />
                        </div>
                      </div>

                      {/* Tombol Kirim Pengajuan */}
                      <button 
                        type="button"
                        className="btn btn-primary" 
                        disabled={isSubmittingVerification}
                        onClick={handleKirimPengajuanPenulis}
                        style={{ padding: '0.85rem 2rem', fontSize: '1rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
                      >
                        <CheckCircle size={18} /> {isSubmittingVerification ? 'Mengirim Pengajuan...' : 'Kirim Pengajuan Verifikasi Penulis'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── TAB PENGUJUAN NASKAH ─────────────────────────────────── */}
            {activeTab === 'naskah' && (
              <div className="tab-panel">
                <p className="tab-desc">Ajukan draf naskah baru dan pantau status naskah yang sedang dalam proses review.</p>
                
                {/* Form Pengajuan Naskah */}
                <div className="add-karya-section" style={{marginBottom: '2rem'}}>
                  <h3>Ajukan Naskah Baru</h3>
                  <form onSubmit={handleAjukanNaskah} className="form-section">
                    <div className="form-group">
                      <label>Judul Naskah</label>
                      <div className="input-with-icon">
                        <Type size={18} className="input-icon" />
                        <input type="text" required value={naskahBaru.judul} onChange={e => setNaskahBaru(p => ({...p, judul: e.target.value}))} placeholder="Masukkan judul naskah" />
                      </div>
                    </div>
                    <div className="form-group">
                      <label>Tautan File Naskah (Google Drive) *</label>
                      <div className="input-with-icon">
                        <Link2 size={18} className="input-icon" />
                        <input type="url" placeholder="https://drive.google.com/..." required value={naskahBaru.linkDrive} onChange={e => setNaskahBaru(p => ({...p, linkDrive: e.target.value}))} />
                      </div>
                    </div>
                    <button type="submit" className="btn btn-primary" style={{alignSelf: 'flex-start'}}><Plus size={16}/> Kirim Pengajuan</button>
                  </form>
                </div>

                {/* Tabel Status Naskah */}
                <h3 className="section-title-sm">Status Naskah Diajukan</h3>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', marginTop: '0.2rem' }}>
                  Klik lencana <strong>Status</strong> pada naskah untuk melihat detail dan log tahapan kerja penerbitan.
                </p>
                <div style={{overflowX: 'auto'}}>
                  <table className="admin-table" style={{width: '100%', marginTop: '0.75rem'}}>
                    <thead>
                      <tr>
                        <th>Judul</th>
                        <th>Berkas Naskah</th>
                        <th>Tanggal Masuk</th>
                        <th>Status</th>
                        <th>Catatan / Revisi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {naskahList.length === 0 ? (
                        <tr>
                          <td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-tertiary)', padding: '2rem' }}>
                            Belum ada pengajuan naskah. Gunakan formulir di atas untuk mengajukan naskah pertama Anda.
                          </td>
                        </tr>
                      ) : naskahList.map(n => (
                        <tr key={n.id}>
                          <td style={{fontWeight: 600}}>{n.judul}</td>
                          <td>
                            <a href={n.linkDrive} target="_blank" rel="noopener noreferrer" className="badge badge-blue" style={{textDecoration: 'none'}}>Lihat Berkas</a>
                          </td>
                          <td style={{fontSize: '0.85rem', whiteSpace: 'nowrap'}}>{n.tanggal}</td>
                          <td>
                            <button
                              type="button"
                              onClick={() => setTrackingNaskah(n)}
                              title="Klik untuk melihat detail & log tahapan kerja"
                              className={`badge ${n.status === 'Disetujui' ? 'badge-green' : n.status === 'Sedang Diproses' ? 'badge-blue' : n.status === 'Sudah Terbit' ? 'badge-green' : n.status === 'Ditolak' ? 'badge-red' : 'badge-amber'}`}
                              style={{
                                border: n.status === 'Perlu Revisi' ? '1px solid #fdba74' : '1px solid transparent',
                                background: n.status === 'Perlu Revisi' ? '#ffedd5' : undefined,
                                color: n.status === 'Perlu Revisi' ? '#c2410c' : undefined,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              <span>{n.status}</span>
                              <span style={{ fontSize: '0.7rem', opacity: 0.8 }}>▾</span>
                            </button>
                            {n.projectTracking && (
                              <div style={{ fontSize: '0.72rem', color: '#475569', marginTop: '0.25rem' }}>
                                Progres: <strong>{n.projectTracking.doneStages}/{n.projectTracking.totalStages}</strong> ({n.projectTracking.progress}%)
                              </div>
                            )}
                            {n.status === 'Sudah Terbit' && n.bookId && (
                              <div style={{ marginTop: '0.35rem' }}>
                                <Link to={`/buku/${n.bookId}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.75rem', color: '#059669', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.2rem', textDecoration: 'none' }}>
                                  Lihat Buku <ExternalLink size={11} />
                                </Link>
                              </div>
                            )}
                          </td>
                          <td style={{fontSize: '0.83rem', color: n.status === 'Perlu Revisi' ? '#c2410c' : 'var(--danger)', maxWidth: '220px'}}>
                            {(n.status === 'Ditolak' || n.status === 'Perlu Revisi') ? (
                              <div>
                                <div>{n.alasan || '-'}</div>
                                {n.status === 'Perlu Revisi' && (
                                  <button
                                    type="button"
                                    className="btn btn-outline"
                                    onClick={() => setResubmitModal({ isOpen: true, id: n.id, judul: n.judul, linkDrive: n.linkDrive || '', catatan: n.alasan || '' })}
                                    style={{ marginTop: '0.45rem', padding: '0.25rem 0.6rem', fontSize: '0.75rem', borderColor: '#fdba74', color: '#c2410c', background: '#fff7ed', fontWeight: 600 }}
                                  >
                                    Kirim Ulang Revisi
                                  </button>
                                )}
                              </div>
                            ) : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Modal Detail Log Tahapan Kerja Naskah */}
                <ManuscriptTrackingModal
                  item={trackingNaskah}
                  isAdmin={false}
                  onClose={() => setTrackingNaskah(null)}
                />

                {/* Modal Kirim Ulang Revisi Naskah */}
                {resubmitModal.isOpen && (
                  <div
                    onClick={() => !submittingResubmit && setResubmitModal({ isOpen: false, id: null, judul: '', linkDrive: '', catatan: '' })}
                    style={{
                      position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.55)', zIndex: 1200,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem'
                    }}
                  >
                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        background: '#ffffff', borderRadius: '14px', padding: '1.5rem', width: '100%', maxWidth: '480px',
                        boxShadow: '0 24px 60px rgba(15, 23, 42, 0.25)'
                      }}
                    >
                      <h3 style={{ margin: '0 0 0.4rem', color: '#c2410c', fontSize: '1.05rem' }}>Kirim Ulang Revisi Naskah</h3>
                      <p style={{ margin: '0 0 0.85rem', fontSize: '0.84rem', color: '#475569' }}>
                        <strong>{resubmitModal.judul}</strong>
                      </p>
                      {resubmitModal.catatan && (
                        <div style={{ background: '#fff7ed', border: '1px solid #fdba74', borderRadius: '8px', padding: '0.65rem 0.85rem', fontSize: '0.8rem', color: '#9a3412', marginBottom: '1rem' }}>
                          <strong>Catatan Revisi Redaksi:</strong> {resubmitModal.catatan}
                        </div>
                      )}
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!resubmitModal.linkDrive.trim()) return;
                          try {
                            setSubmittingResubmit(true);
                            await SipenaAPI.resubmitManuscript(resubmitModal.id, { fileUrl: resubmitModal.linkDrive.trim() });
                            setNaskahList(prev => prev.map(item => item.id === resubmitModal.id ? { ...item, linkDrive: resubmitModal.linkDrive.trim(), status: 'Menunggu', rawStatus: 'pending' } : item));
                            setResubmitModal({ isOpen: false, id: null, judul: '', linkDrive: '', catatan: '' });
                            showToast({ message: 'Berkas revisi berhasil dikirim! Naskah kembali masuk antrean peninjauan redaksi.', type: 'success' });
                          } catch (err) {
                            showToast({ message: err.response?.data?.error || 'Gagal mengirim ulang revisi.', type: 'error' });
                          } finally {
                            setSubmittingResubmit(false);
                          }
                        }}
                      >
                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
                          Tautan Berkas Revisi Terbaru (Google Drive) *
                        </label>
                        <input
                          type="url"
                          required
                          value={resubmitModal.linkDrive}
                          onChange={(e) => setResubmitModal(p => ({ ...p, linkDrive: e.target.value }))}
                          placeholder="https://drive.google.com/..."
                          style={{ width: '100%', padding: '0.6rem 0.8rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.88rem', boxSizing: 'border-box', marginBottom: '1rem' }}
                        />
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                          <button type="button" className="btn btn-outline" disabled={submittingResubmit} onClick={() => setResubmitModal({ isOpen: false, id: null, judul: '', linkDrive: '', catatan: '' })}>
                            Batal
                          </button>
                          <button type="submit" className="btn btn-primary" disabled={submittingResubmit} style={{ background: '#ea580c', borderColor: '#ea580c' }}>
                            {submittingResubmit ? 'Mengirim...' : 'Kirim Revisi'}
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── TAB KEGIATAN SAYA ─────────────────────────────────── */}
            {activeTab === 'kegiatan' && (
              <div className="tab-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <p className="tab-desc" style={{ margin: 0 }}>Lihat riwayat kegiatan yang Anda ikuti dan unduh sertifikat kehadiran resmi.</p>
                  <Link to="/event" className="btn btn-outline" style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                    + Jelajahi Kegiatan Baru
                  </Link>
                </div>
                
                {loadingKegiatan ? (
                  <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    <Loader2 size={24} className="spin" style={{ margin: '0 auto 0.5rem', display: 'block', animation: 'spin 1s linear infinite' }} />
                    Memuat riwayat sertifikat...
                  </div>
                ) : kegiatanList.length === 0 ? (
                  <div style={{
                    padding: '3.5rem 2rem', textAlign: 'center', background: 'linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)',
                    borderRadius: '20px', border: '1px solid rgba(226, 232, 240, 0.9)', marginTop: '1rem',
                    boxShadow: '0 4px 20px -2px rgba(15, 23, 42, 0.04)', display: 'flex', flexDirection: 'column', alignItems: 'center'
                  }}>
                    <div style={{
                      width: '60px', height: '60px', borderRadius: '18px',
                      background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
                      border: '1px solid #bfdbfe', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: '#2563eb', marginBottom: '1.25rem',
                      boxShadow: '0 8px 16px -4px rgba(37, 99, 235, 0.15), 0 0 0 6px rgba(239, 246, 255, 0.8)'
                    }}>
                      <Award size={28} />
                    </div>
                    <h4 style={{ margin: '0 0 0.4rem', color: '#0f172a', fontSize: '1.15rem', fontWeight: 700 }}>Belum Ada Sertifikat Kegiatan</h4>
                    <p style={{ margin: '0 0 1.5rem', color: '#64748b', fontSize: '0.9rem', maxWidth: '480px', lineHeight: 1.6 }}>
                      Anda belum mengklaim sertifikat kehadiran untuk kegiatan apapun. Ikuti seminar &amp; webinar literasi resmi Perpusnas Press dan klaim sertifikat kehadiran Anda.
                    </p>
                    <Link to="/event" className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.85rem', padding: '0.65rem 1.25rem', borderRadius: '10px' }}>
                      <Calendar size={15} />
                      <span>Lihat Jadwal Kegiatan SiPena</span>
                    </Link>
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="admin-table" style={{ width: '100%', marginTop: '1rem' }}>
                      <thead>
                        <tr>
                          <th>Kegiatan &amp; Nomor Registrasi</th>
                          <th>Tanggal Acara</th>
                          <th>Status</th>
                          <th>Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {kegiatanList.map(k => (
                          <tr key={k.id}>
                            <td>
                              <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{k.judul}</div>
                              <div style={{ fontSize: '0.75rem', color: '#2563eb', marginTop: '0.2rem' }}>
                                No: <strong>{k.certificateNumber || '-'}</strong>
                              </div>
                            </td>
                            <td style={{ fontSize: '0.85rem' }}>
                              <div>{formatTanggal(k.tanggal)}</div>
                              {k.jamKegiatan && <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>{k.jamKegiatan} WIB</div>}
                            </td>
                            <td>
                              <span className="badge badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                                <Check size={11} /> {k.statusPresensi || 'Hadir'}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                                <button
                                  onClick={() => downloadSertifikat(k)}
                                  className="btn btn-primary"
                                  style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                                >
                                  <Download size={13} /> Unduh PDF
                                </button>
                                {k.eventId && (
                                  <Link
                                    to={`/event/${k.eventId}`}
                                    className="btn btn-outline"
                                    style={{ padding: '0.35rem 0.6rem', fontSize: '0.78rem', textDecoration: 'none' }}
                                  >
                                    Detail
                                  </Link>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── TAB PROFIL PENULIS (Only Verified Author) ─────────── */}
            {activeTab === 'karya' && hasAuthorAccess && (
              <div className="tab-panel">
                <div className="author-tab-header">
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.25rem', color: 'var(--text-primary)' }}>Profil Penulis Publik</h3>
                    <p style={{ margin: '0.25rem 0 0', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                      Kelola profil Anda persis seperti yang tampil pada halaman detail penulis bagi pembaca dan pengunjung SiPena.
                    </p>
                  </div>
                  <button 
                    type="button" 
                    className="author-preview-btn" 
                    onClick={() => navigate(`/penulis/${user.id}`)}
                    title="Buka tampilan publik profil saya"
                  >
                    <ExternalLink size={16} /> Lihat Tampilan Publik Profil Saya
                  </button>
                </div>

                <div className="form-section" style={{ marginBottom: '2rem' }}>
                  <div className="form-group">
                    <label>Foto Profil Publik</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
                      {form.fotoProfil ? (
                        <img src={form.fotoProfil} alt="Foto Profil" style={{ width: '80px', height: '80px', borderRadius: '50%', objectFit: 'cover', border: '3px solid #e2e8f0', boxShadow: 'var(--shadow-sm)' }} />
                      ) : (
                        <div style={{ width: '80px', height: '80px', borderRadius: '50%', backgroundColor: 'var(--bg-tertiary)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '3px solid #e2e8f0' }}>
                          <User size={32} color="#94a3b8" />
                        </div>
                      )}
                      <div>
                        <button 
                          type="button" 
                          className="btn btn-outline" 
                          onClick={() => fileInputRef.current.click()} 
                          disabled={isUploadingPhoto}
                          style={{ padding: '0.45rem 0.9rem', fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                        >
                          {isUploadingPhoto ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />}
                          {isUploadingPhoto ? 'Mengunggah Foto...' : 'Ganti Foto Profil'}
                        </button>
                        <p style={{ margin: '0.35rem 0 0', fontSize: '0.78rem', color: 'var(--text-tertiary)' }}>Format JPG, PNG atau WebP (Disarankan rasio 1:1)</p>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                    <div className="form-group">
                      <label>Nama Penulis Publik *</label>
                      <div className="input-with-icon">
                        <User size={18} className="input-icon" />
                        <input type="text" name="namaLengkap" value={form.namaLengkap} onChange={handleChange} placeholder="Contoh: Dinda Marlina Carolina" required />
                      </div>
                    </div>

                    <div className="form-group">
                      <label>Profesi / Tagline Kepenulisan *</label>
                      <div className="input-with-icon">
                        <PenTool size={18} className="input-icon" />
                        <input type="text" name="profesi" value={form.profesi} onChange={handleChange} placeholder="Contoh: Penulis & Peneliti Sastra" required />
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                    <div className="form-group">
                      <label>Domisili / Wilayah *</label>
                      <div className="input-with-icon">
                        <MapPin size={18} className="input-icon" />
                        <input type="text" name="domisili" value={form.domisili} onChange={handleChange} placeholder="Contoh: Yogyakarta, Indonesia" required />
                      </div>
                    </div>

                    <div className="form-group">
                      <label>Email Kontak Publik</label>
                      <div className="input-with-icon">
                        <Mail size={18} className="input-icon" />
                        <input type="email" name="email" value={form.email} onChange={handleChange} placeholder="email.penulis@example.com" />
                      </div>
                    </div>
                  </div>

                  <div className="form-group">
                    <label>Website / Portofolio / Media Sosial</label>
                    <div className="input-with-icon">
                      <Globe size={18} className="input-icon" />
                      <input type="text" name="website" value={form.website} onChange={handleChange} placeholder="www.dindamarlina.com atau link medsos" />
                    </div>
                  </div>

                  <div className="form-group">
                    <label>Biografi Singkat Penulis</label>
                    <div className="input-with-icon textarea-container">
                      <FileText size={18} className="input-icon textarea-icon" />
                      <textarea name="bio" value={form.bio} onChange={handleChange} rows="5" placeholder="Ceritakan riwayat kepenulisan, fokus karya sastra/riset, dan latar belakang Anda..."></textarea>
                    </div>
                  </div>

                  <button className="btn btn-primary" onClick={handleSave} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Save size={16} /> Simpan Profil Publik
                  </button>
                </div>

                {/* ── KLAIM KARYA DI PERPUSNAS PRESS (STRICT ID + VERIFIKASI ADMIN) ── */}
                <div style={{
                  background: '#f8fafc',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--radius-md)',
                  padding: '1.25rem',
                  marginBottom: '2rem',
                }}>
                  <h3 className="section-title-sm" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: 0 }}>
                    <BookOpen size={18} color="#1c51a1" /> Karya di Perpusnas Press
                  </h3>
                  <p className="tab-desc" style={{ marginTop: '-0.35rem', marginBottom: '1rem', fontSize: '0.84rem' }}>
                    Cari dan klaim buku Anda yang telah terbit di Perpusnas Press. Demi keakuratan data penulis, setiap klaim akan <strong>diverifikasi oleh Admin</strong> terlebih dahulu sebelum tampil di halaman publik Anda.
                  </p>

                  {/* Search Katalog Buku */}
                  <div style={{ position: 'relative', marginBottom: '1rem' }}>
                    <input
                      type="text"
                      value={claimSearch}
                      onChange={(e) => setClaimSearch(e.target.value)}
                      placeholder="Ketik judul buku, nama penulis tercetak, atau ISBN untuk mencari di katalog Perpusnas Press..."
                      style={{
                        width: '100%',
                        padding: '0.65rem 0.9rem',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.875rem',
                        background: '#ffffff',
                        boxSizing: 'border-box',
                      }}
                    />
                    {searchingCatalog && (
                      <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '0.35rem' }}>
                        Mencari buku di katalog Perpusnas Press...
                      </div>
                    )}
                    {!searchingCatalog && claimCatalogResults.length > 0 && (
                      <div style={{
                        marginTop: '0.4rem',
                        background: '#ffffff',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        boxShadow: '0 8px 24px rgba(15,23,42,0.08)',
                        maxHeight: '260px',
                        overflowY: 'auto',
                      }}>
                        {claimCatalogResults.map((b) => {
                          const alreadyClaimed = bookClaims.find(c => c.bookId === b.id);
                          return (
                            <div
                              key={b.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '0.75rem',
                                padding: '0.65rem 0.85rem',
                                borderBottom: '1px solid #f1f5f9',
                              }}
                            >
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ fontWeight: 600, fontSize: '0.86rem', color: '#0f172a' }}>{b.title}</div>
                                <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                                  Penulis tercetak: {b.authorName || '-'} {b.year || b.publishYear ? `• ${b.year || b.publishYear}` : ''}
                                </div>
                              </div>
                              {alreadyClaimed && alreadyClaimed.status !== 'rejected' ? (
                                <span style={{
                                  fontSize: '0.74rem',
                                  fontWeight: 600,
                                  padding: '3px 8px',
                                  borderRadius: '999px',
                                  background: alreadyClaimed.status === 'approved' ? '#dcfce7' : '#fef3c7',
                                  color: alreadyClaimed.status === 'approved' ? '#166534' : '#92400e',
                                  whiteSpace: 'nowrap',
                                }}>
                                  {alreadyClaimed.status === 'approved' ? 'Sudah Terverifikasi' : 'Menunggu Admin'}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={submittingClaimId === b.id}
                                  onClick={() => handleClaimBook(b.id)}
                                  className="btn btn-primary"
                                  style={{ padding: '0.35rem 0.75rem', fontSize: '0.76rem', whiteSpace: 'nowrap' }}
                                >
                                  {submittingClaimId === b.id ? 'Mengajukan...' : '+ Klaim Karya'}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Daftar Karya Perpusnas Press milik Penulis */}
                  {loadingClaims ? (
                    <div style={{ fontSize: '0.84rem', color: '#64748b', padding: '0.75rem 0' }}>Memuat daftar karya Perpusnas Press...</div>
                  ) : bookClaims.length === 0 ? (
                    <div style={{ fontSize: '0.84rem', color: '#64748b', padding: '0.75rem', background: '#ffffff', borderRadius: '8px', border: '1px dashed #cbd5e1', textAlign: 'center' }}>
                      Belum ada buku Perpusnas Press yang tertaut ke profil Anda. Gunakan kolom pencarian di atas untuk mengajukan klaim karya.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                      {bookClaims.map((claim) => {
                        const statusMap = {
                          approved: { label: 'Terverifikasi', bg: '#dcfce7', color: '#166534' },
                          pending: { label: 'Menunggu Persetujuan Admin', bg: '#fef3c7', color: '#92400e' },
                          rejected: { label: 'Ditolak Admin', bg: '#fee2e2', color: '#991b1b' },
                        };
                        const st = statusMap[claim.status] || statusMap.pending;
                        return (
                          <div
                            key={claim.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '0.75rem',
                              background: '#ffffff',
                              padding: '0.75rem 1rem',
                              borderRadius: '8px',
                              border: '1px solid #e2e8f0',
                              flexWrap: 'wrap',
                            }}
                          >
                            <div style={{ flex: 1, minWidth: '200px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                <Link to={`/buku/${claim.bookId}`} style={{ fontWeight: 600, fontSize: '0.9rem', color: '#0f172a', textDecoration: 'none' }}>
                                  {claim.bookTitle}
                                </Link>
                                <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: st.bg, color: st.color }}>
                                  {st.label}
                                </span>
                              </div>
                              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '0.2rem' }}>
                                Tercetak: {claim.bookAuthorName || '-'}{claim.bookPublishYear ? ` • ${claim.bookPublishYear}` : ''}
                              </div>
                              {claim.status === 'rejected' && claim.notes && (
                                <div style={{ fontSize: '0.76rem', color: '#b91c1c', marginTop: '0.25rem' }}>
                                  Catatan Admin: {claim.notes}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveBookClaim(claim.bookId, claim.bookTitle)}
                              className="karya-delete"
                              title={claim.status === 'pending' ? 'Batalkan pengajuan' : 'Lepas dari profil'}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <h3 className="section-title-sm" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <BookOpen size={18} color="var(--accent-color)" /> Karya di Penerbit Lain
                </h3>
                <p className="tab-desc" style={{ marginTop: '-0.5rem', marginBottom: '1.25rem' }}>
                  Tambahkan buku-buku Anda yang telah diterbitkan di luar Perpusnas Press beserta tautan toko online (Gramedia, Tokopedia, Shopee, dll).
                </p>

                {/* List existing */}
                <div className="karya-list" style={{ marginBottom: '1.75rem' }}>
                  {form.karyaEksternal.length === 0 && (
                    <div className="empty-state">
                      <FileText size={40} color="#cbd5e1" />
                      <p>Belum ada karya eksternal yang ditambahkan.</p>
                    </div>
                  )}
                  {form.karyaEksternal.map((k) => (
                    <div key={k.id} className="karya-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'white', padding: '1rem 1.25rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', marginBottom: '0.75rem' }}>
                      <div className="karya-info">
                        <h4 style={{ margin: '0 0 0.25rem', fontSize: '1.05rem', color: 'var(--text-primary)' }}>{k.judul}</h4>
                        <p style={{ margin: '0 0 0.5rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                          {k.penerbit}{k.tahun ? ` (${k.tahun})` : ''}
                        </p>
                        {k.url && (
                          <a href={k.url} target="_blank" rel="noopener noreferrer" className="store-link">
                            Beli di {k.storeName || 'Toko Buku'} <ExternalLink size={13} />
                          </a>
                        )}
                      </div>
                      <button className="karya-delete" onClick={() => handleRemoveKarya(k.id)} title="Hapus Karya">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Add new */}
                <div className="add-karya-section">
                  <h3 style={{ fontSize: '1rem', marginBottom: '0.75rem' }}>Tambah Karya Baru</h3>
                  <div className="add-karya-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
                    <input type="text" placeholder="Judul Buku *" value={newKarya.judul} onChange={e => setNewKarya(p => ({ ...p, judul: e.target.value }))} />
                    <input type="text" placeholder="Nama Penerbit *" value={newKarya.penerbit} onChange={e => setNewKarya(p => ({ ...p, penerbit: e.target.value }))} />
                    <input type="text" placeholder="Tahun Terbit (e.g. 2022)" value={newKarya.tahun} onChange={e => setNewKarya(p => ({ ...p, tahun: e.target.value }))} />
                    <input type="text" placeholder="Nama Toko (e.g. Gramedia.com, Tokopedia)" value={newKarya.storeName} onChange={e => setNewKarya(p => ({ ...p, storeName: e.target.value }))} />
                    <input type="url" placeholder="URL Tautan Pembelian *" value={newKarya.url} onChange={e => setNewKarya(p => ({ ...p, url: e.target.value }))} style={{ gridColumn: '1 / -1' }} />
                  </div>
                  <button className="btn btn-outline add-btn" onClick={handleAddKarya} style={{ marginTop: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Plus size={16} /> Tambahkan Karya ke Profil
                  </button>
                </div>
              </div>
            )}

            {/* Save button */}
            <div className="dashboard-footer-actions">
              {saved && (
                <span className="save-success" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <CheckCircle size={15} /> Perubahan berhasil disimpan!
                </span>
              )}
              <button className="btn btn-primary save-btn" onClick={handleSave}>
                <Save size={18} /> Simpan Perubahan
              </button>
            </div>
          </div>
        </div>
      </div>

      <ImageCropModal
        isOpen={cropModal.isOpen}
        imageSrc={cropModal.imageSrc}
        aspectRatio={1}
        cropShape="round"
        title="Sesuaikan & Potong Foto Profil"
        fileName={cropModal.fileName}
        onConfirm={handleCropConfirm}
        onCancel={() => setCropModal(prev => ({ ...prev, isOpen: false, imageSrc: null }))}
      />
    </main>
  );
};

export default AuthorDashboard;
