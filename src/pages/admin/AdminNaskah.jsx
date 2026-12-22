import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import './AdminLayout.css';
import { ExternalLink, Check, X, FileText, FileDown, RotateCcw, Edit3, Eye } from 'lucide-react';
import { SipenaAPI } from '../../lib/api';
import { useDialog } from '../../context/DialogContext';
import AdminPagination from '../../components/AdminPagination';
import ManuscriptTrackingModal from '../../components/ManuscriptTrackingModal';

const AdminNaskah = () => {
  const { showConfirm, showAlert, showToast } = useDialog();
  const [naskah, setNaskah] = useState([]);
  const [rejectModal, setRejectModal] = useState({ isOpen: false, id: null, alasan: '' });
  const [revisionModal, setRevisionModal] = useState({ isOpen: false, id: null, catatan: '' });
  const [trackingItem, setTrackingItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter, yearFilter]);

  useEffect(() => {
    fetchNaskah();
  }, []);

  const fetchNaskah = async () => {
    try {
      setLoading(true);
      const data = await SipenaAPI.getManuscripts();
      const mapped = data.map(n => ({
        id: n.id,
        judul: n.title,
        penulis: n.author ? n.author.name : 'Anonim',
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
        alasan: n.reviewerNotes || '',
        linkDrive: n.fileUrl
      }));
      setNaskah(mapped);
    } catch (err) {
      console.error("Gagal mengambil data naskah", err);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (id) => {
    const ok = await showConfirm({
      title: 'Setujui Naskah',
      message: 'Apakah Anda yakin ingin menyetujui naskah ini? Naskah yang disetujui akan diproses ke tahap penerbitan.',
      type: 'info',
      confirmText: 'Ya, Setujui'
    });
    if (ok) {
      try {
        await SipenaAPI.updateManuscriptStatus(id, { status: 'approved' });
        showToast({ message: 'Naskah berhasil disetujui.', type: 'success' });
        fetchNaskah();
      } catch (err) {
        showAlert({ title: 'Gagal Menyetujui', message: err.message || 'Terjadi kesalahan saat menyetujui naskah.', type: 'error' });
      }
    }
  };

  const handleOpenReject = (id) => {
    setRejectModal({ isOpen: true, id, alasan: '' });
  };

  const handleConfirmReject = async () => {
    try {
      await SipenaAPI.updateManuscriptStatus(rejectModal.id, { status: 'rejected', reviewerNotes: rejectModal.alasan });
      setRejectModal({ isOpen: false, id: null, alasan: '' });
      showToast({ message: 'Naskah telah ditolak dengan catatan evaluasi.', type: 'info' });
      fetchNaskah();
    } catch (err) {
      showAlert({ title: 'Gagal Menolak', message: err.message || 'Terjadi kesalahan saat menolak naskah.', type: 'error' });
    }
  };

  const handleOpenRevision = (id, currentNote = '') => {
    setRevisionModal({ isOpen: true, id, catatan: currentNote });
  };

  const handleConfirmRevision = async () => {
    try {
      await SipenaAPI.updateManuscriptStatus(revisionModal.id, { status: 'revision', reviewerNotes: revisionModal.catatan });
      setRevisionModal({ isOpen: false, id: null, catatan: '' });
      showToast({ message: 'Permintaan revisi naskah berhasil dikirim ke penulis.', type: 'success' });
      fetchNaskah();
    } catch (err) {
      showAlert({ title: 'Gagal Mengirim Revisi', message: err.response?.data?.error || err.message || 'Terjadi kesalahan saat meminta revisi.', type: 'error' });
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'Disetujui': return 'badge-green';
      case 'Sedang Diproses': return 'badge-blue';
      case 'Sudah Terbit': return 'badge-green';
      case 'Perlu Revisi': return 'badge-amber';
      case 'Ditolak': return 'badge-red';
      default: return 'badge-amber'; // Menunggu
    }
  };

  const availableYears = Array.from(
    new Set(naskah.map(item => (item.tanggal && item.tanggal !== '-' ? item.tanggal.slice(0, 4) : null)).filter(Boolean))
  ).sort((a, b) => Number(b) - Number(a));

  const hasActiveFilter = Boolean(search.trim() || statusFilter !== 'all' || yearFilter !== 'all');

  const filtered = naskah.filter(item => {
    const q = search.trim().toLowerCase();
    const matchSearch = !q ||
      item.judul.toLowerCase().includes(q) ||
      item.penulis.toLowerCase().includes(q);
    const matchStatus = statusFilter === 'all' || item.status === statusFilter;
    const matchYear = yearFilter === 'all' || (item.tanggal && item.tanggal.startsWith(yearFilter));
    return matchSearch && matchStatus && matchYear;
  });

  const handleExportExcel = () => {
    if (filtered.length === 0) {
      showToast({ message: 'Tidak ada data naskah untuk diunduh.', type: 'info' });
      return;
    }
    const rows = filtered.map((item, idx) => ({
      'No': idx + 1,
      'Judul Naskah': item.judul || '-',
      'Penulis': item.penulis || '-',
      'Tanggal Masuk': item.tanggal || '-',
      'Status': item.status || '-',
      'Berkas Naskah (Drive)': item.linkDrive || '-',
      'Catatan / Revisi': (item.status === 'Ditolak' || item.status === 'Perlu Revisi') ? (item.alasan || '-') : '-'
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 5 }, { wch: 38 }, { wch: 24 }, { wch: 15 }, { wch: 18 }, { wch: 42 }, { wch: 30 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Manajemen Naskah');
    const dateStamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `Manajemen_Naskah_SiPena_${dateStamp}.xlsx`);
    showToast({ message: `Berhasil mengunduh ${filtered.length} data naskah ke Excel (.xlsx).`, type: 'success' });
  };

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const paginatedNaskah = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="admin-page">
      <div className="admin-page-header">
        <h1 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <FileText size={24} color="var(--accent-color)" /> Manajemen Naskah Masuk
        </h1>
        <p>Tinjau, setujui, atau tolak naskah yang diajukan oleh pengunjung/calon penulis.</p>
      </div>

      <div className="admin-card">
        <div className="admin-card-header" style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              placeholder="Cari judul atau penulis..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{ padding: '0.45rem 0.75rem', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', fontSize: '0.85rem', width: '240px', maxWidth: '100%' }}
            />
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              aria-label="Filter status naskah"
              style={{ padding: '0.45rem 0.7rem', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', fontSize: '0.84rem', background: '#fff', cursor: 'pointer' }}
            >
              <option value="all">Semua Status</option>
              <option value="Menunggu">Menunggu</option>
              <option value="Perlu Revisi">Perlu Revisi</option>
              <option value="Disetujui">Disetujui</option>
              <option value="Sedang Diproses">Sedang Diproses</option>
              <option value="Sudah Terbit">Sudah Terbit</option>
              <option value="Ditolak">Ditolak</option>
            </select>
            <select
              value={yearFilter}
              onChange={e => setYearFilter(e.target.value)}
              aria-label="Filter tahun masuk naskah"
              style={{ padding: '0.45rem 0.7rem', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', fontSize: '0.84rem', background: '#fff', cursor: 'pointer' }}
            >
              <option value="all">Semua Tahun</option>
              {availableYears.map(yr => (
                <option key={yr} value={yr}>{yr}</option>
              ))}
            </select>
            {hasActiveFilter && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => { setSearch(''); setStatusFilter('all'); setYearFilter('all'); }}
                style={{ padding: '0.42rem 0.65rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
              >
                <RotateCcw size={13} /> Reset
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Total: <strong>{filtered.length}</strong>{hasActiveFilter ? ` / ${naskah.length}` : ''} naskah
            </span>
            <button
              type="button"
              className="btn btn-outline"
              onClick={handleExportExcel}
              disabled={filtered.length === 0}
              style={{ padding: '0.45rem 0.85rem', fontSize: '0.84rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: '#047857', borderColor: '#a7f3d0', background: '#ecfdf5', fontWeight: 600 }}
            >
              <FileDown size={15} /> Unduh Excel
            </button>
          </div>
        </div>

        {loading ? (
           <p style={{ padding: '2rem', textAlign: 'center' }}>Memuat naskah...</p>
        ) : (
        <>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th style={{ width: '48px', textAlign: 'center' }}>No</th>
                  <th>Judul Naskah</th>
                  <th>Penulis</th>
                  <th>Berkas Naskah</th>
                  <th>Tanggal Masuk</th>
                  <th>Status</th>
                  <th>Catatan / Revisi</th>
                  <th style={{ width: '235px' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan="8" style={{ textAlign: 'center', color: 'var(--text-tertiary)', padding: '2rem' }}>
                      {naskah.length === 0 ? 'Belum ada naskah yang diajukan.' : 'Tidak ada naskah yang sesuai pencarian/filter.'}
                    </td>
                  </tr>
                ) : (
                  paginatedNaskah.map((item, idx) => (
                    <tr key={item.id}>
                      <td style={{ textAlign: 'center', color: 'var(--text-tertiary)', fontWeight: 600, fontSize: '0.82rem' }}>
                        {(safePage - 1) * pageSize + idx + 1}
                      </td>
                      <td style={{ fontWeight: 600 }}>{item.judul}</td>
                      <td>{item.penulis}</td>
                      <td>
                        <a href={item.linkDrive} target="_blank" rel="noopener noreferrer" className="badge badge-blue" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', textDecoration: 'none', whiteSpace: 'nowrap' }}>
                          <ExternalLink size={12} /> Buka Drive
                        </a>
                      </td>
                      <td style={{ fontSize: '0.85rem', whiteSpace: 'nowrap' }}>{item.tanggal}</td>
                      <td>
                        <button
                          type="button"
                          onClick={() => setTrackingItem(item)}
                          title="Klik untuk melihat detail & log tahapan kerja"
                          className={`badge ${getStatusBadge(item.status)}`}
                          style={{
                            whiteSpace: 'nowrap',
                            border: item.status === 'Perlu Revisi' ? '1px solid #fdba74' : '1px solid transparent',
                            background: item.status === 'Perlu Revisi' ? '#ffedd5' : undefined,
                            color: item.status === 'Perlu Revisi' ? '#c2410c' : undefined,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                          }}
                        >
                          <span>{item.status}</span>
                          <Eye size={11} style={{ opacity: 0.75 }} />
                        </button>
                        {item.projectTracking && (
                          <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '0.2rem' }}>
                            {item.projectTracking.doneStages}/{item.projectTracking.totalStages} tahap ({item.projectTracking.progress}%)
                          </div>
                        )}
                      </td>
                      <td style={{ fontSize: '0.83rem', color: item.status === 'Perlu Revisi' ? '#c2410c' : 'var(--danger)', maxWidth: '220px' }}>
                        {(item.status === 'Ditolak' || item.status === 'Perlu Revisi') ? (item.alasan || '-') : '-'}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                          {(item.status === 'Menunggu' || item.status === 'Perlu Revisi') && (
                            <>
                              <button className="btn btn-primary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }} onClick={() => handleApprove(item.id)}>
                                <Check size={13} /> Setujui
                              </button>
                              <button className="btn btn-outline" style={{ padding: '0.3rem 0.6rem', fontSize: '0.76rem', color: '#c2410c', borderColor: '#fdba74', background: '#fff7ed', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }} onClick={() => handleOpenRevision(item.id, item.alasan || '')}>
                                <Edit3 size={12} /> Revisi
                              </button>
                              <button className="btn btn-outline" style={{ padding: '0.3rem 0.6rem', fontSize: '0.76rem', color: 'var(--danger)', borderColor: '#fca5a5', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }} onClick={() => handleOpenReject(item.id)}>
                                <X size={13} /> Tolak
                              </button>
                            </>
                          )}
                          {item.status === 'Disetujui' && (
                            <Link 
                              to={`/admin/manajemen/proyek/baru?title=${encodeURIComponent(item.judul)}&author=${encodeURIComponent(item.penulis)}&drive=${encodeURIComponent(item.linkDrive || '')}&manuscriptId=${item.id}&category=terbitan&type=reguler`} 
                              className="btn btn-outline"
                              style={{ padding: '0.32rem 0.7rem', fontSize: '0.78rem', fontWeight: 600, borderColor: '#93c5fd', background: '#eff6ff', color: '#1d4ed8', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', textDecoration: 'none', whiteSpace: 'nowrap' }}
                            >
                              Buat Proyek <ExternalLink size={12} />
                            </Link>
                          )}
                          {item.status === 'Sedang Diproses' && (
                            item.projectId ? (
                              <Link 
                                to={`/admin/manajemen/proyek/${item.projectId}`} 
                                className="btn btn-outline"
                                style={{ padding: '0.32rem 0.7rem', fontSize: '0.78rem', fontWeight: 600, borderColor: '#93c5fd', background: '#eff6ff', color: '#1d4ed8', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', textDecoration: 'none', whiteSpace: 'nowrap' }}
                              >
                                Lihat Proyek <ExternalLink size={12} />
                              </Link>
                            ) : (
                              <span style={{ color: 'var(--text-tertiary)', fontSize: '0.8rem' }}>—</span>
                            )
                          )}
                          {item.status === 'Sudah Terbit' && (
                            item.bookId ? (
                              <Link 
                                to={`/buku/${item.bookId}`} 
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn btn-outline"
                                style={{ padding: '0.32rem 0.7rem', fontSize: '0.78rem', fontWeight: 600, borderColor: '#86efac', background: '#f0fdf4', color: '#15803d', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', textDecoration: 'none', whiteSpace: 'nowrap' }}
                              >
                                Lihat Buku <ExternalLink size={12} />
                              </Link>
                            ) : (
                              <span style={{ color: 'var(--text-tertiary)', fontSize: '0.8rem' }}>—</span>
                            )
                          )}
                          {item.status === 'Ditolak' && (
                             <span style={{ color: 'var(--text-tertiary)', fontSize: '0.8rem' }}>—</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <AdminPagination
            currentPage={safePage}
            totalItems={filtered.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            itemName="naskah"
          />
        </>
        )}
      </div>

      {/* Revision Modal */}
      {revisionModal.isOpen && (
        <div style={{
          position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1000,
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem'
        }}>
          <div style={{
            background: 'white', padding: '1.75rem', borderRadius: 'var(--radius-lg)',
            width: '100%', maxWidth: '500px', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)'
          }}>
            <h3 style={{ marginTop: 0, marginBottom: '0.5rem', color: '#c2410c', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Edit3 size={18} /> Minta Revisi Naskah
            </h3>
            <p style={{ marginBottom: '0.75rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              Tuliskan poin perbaikan yang perlu direvisi oleh penulis. Catatan ini akan tampil di akun penulis beserta tombol kirim ulang revisi.
            </p>
            <textarea
              style={{
                width: '100%', padding: '0.75rem', borderRadius: 'var(--radius-md)',
                border: '1px solid #fdba74', marginBottom: '1.25rem', minHeight: '110px',
                fontFamily: 'inherit', fontSize: '0.9rem', boxSizing: 'border-box'
              }}
              value={revisionModal.catatan}
              onChange={(e) => setRevisionModal(prev => ({ ...prev, catatan: e.target.value }))}
              placeholder="Contoh: Mohon lengkapi daftar pustaka, rapikan format bab 2, dan pastikan file dapat diakses publik di Google Drive..."
            />
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button className="btn btn-outline" onClick={() => setRevisionModal({ isOpen: false, id: null, catatan: '' })}>Batal</button>
              <button
                className="btn btn-primary"
                style={{ backgroundColor: '#ea580c', borderColor: '#ea580c' }}
                onClick={handleConfirmRevision}
                disabled={!revisionModal.catatan.trim()}
              >
                Kirim Permintaan Revisi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tracking Detail Modal */}
      <ManuscriptTrackingModal
        item={trackingItem}
        isAdmin={true}
        onClose={() => setTrackingItem(null)}
      />

      {/* Reject Modal */}
      {rejectModal.isOpen && (
        <div style={{
          position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1000, 
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem'
        }}>
          <div style={{
            background: 'white', padding: '2rem', borderRadius: 'var(--radius-lg)', 
            width: '100%', maxWidth: '500px', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)'
          }}>
            <h3 style={{ marginTop: 0, marginBottom: '1rem', color: 'var(--text-primary)' }}>Tolak Naskah</h3>
            <p style={{ marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Berikan alasan singkat mengapa naskah ini ditolak:</p>
            <textarea 
              style={{
                width: '100%', padding: '0.75rem', borderRadius: 'var(--radius-md)', 
                border: '1px solid var(--border-color)', marginBottom: '1.5rem', minHeight: '100px',
                fontFamily: 'inherit', fontSize: '0.9rem'
              }}
              value={rejectModal.alasan}
              onChange={(e) => setRejectModal(prev => ({...prev, alasan: e.target.value}))}
              placeholder="Contoh: Tema tidak sesuai..."
            ></textarea>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button className="btn btn-outline" onClick={() => setRejectModal({isOpen:false, id:null, alasan:''})}>Batal</button>
              <button className="btn btn-primary" style={{ backgroundColor: 'var(--danger)', borderColor: 'var(--danger)' }} onClick={handleConfirmReject} disabled={!rejectModal.alasan.trim()}>
                Konfirmasi Penolakan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminNaskah;
