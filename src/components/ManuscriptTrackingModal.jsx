import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  X, CheckCircle2, Clock, AlertCircle, Eye, Circle, ExternalLink, FileText, Layers, MessageSquare, Loader2, RotateCcw
} from 'lucide-react';
import { SipenaAPI } from '../lib/api';

const STAGE_STATUS_META = {
  done: { label: 'Selesai', color: '#15803d', bg: '#dcfce7', border: '#86efac', icon: CheckCircle2 },
  archived: { label: 'Selesai', color: '#15803d', bg: '#dcfce7', border: '#86efac', icon: CheckCircle2 },
  active: { label: 'Sedang Dikerjakan', color: '#1d4ed8', bg: '#dbeafe', border: '#93c5fd', icon: Clock },
  review: { label: 'Menunggu Review', color: '#7e22ce', bg: '#f3e8ff', border: '#d8b4fe', icon: Eye },
  revision: { label: 'Perlu Revisi', color: '#b45309', bg: '#fef3c7', border: '#fde68a', icon: AlertCircle },
  draft: { label: 'Belum Mulai', color: '#64748b', bg: '#f1f5f9', border: '#cbd5e1', icon: Circle },
};

const ManuscriptTrackingModal = ({ item, isAdmin = false, onClose }) => {
  const [liveTracking, setLiveTracking] = useState(null);
  const [liveProjectId, setLiveProjectId] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!item?.id) {
      setLiveTracking(null);
      setLiveProjectId(null);
      return;
    }
    let mounted = true;
    setLiveTracking(item.projectTracking || null);
    setLiveProjectId(item.projectId || null);
    setLoading(true);
    SipenaAPI.getManuscriptTracking(item.id)
      .then((res) => {
        if (!mounted) return;
        if (res?.projectTracking) {
          setLiveTracking(res.projectTracking);
        }
        if (res?.projectId) {
          setLiveProjectId(res.projectId);
        }
      })
      .catch(() => {
        // Fallback ke item.projectTracking jika endpoint gagal
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => { mounted = false; };
  }, [item]);

  if (!item) return null;

  const tracking = liveTracking || item.projectTracking;
  const effectiveProjectId = liveProjectId || item.projectId;
  const stages = Array.isArray(tracking?.stages) ? tracking.stages : [];

  const getMainBadgeStyle = (status) => {
    if (status === 'Sudah Terbit' || status === 'Disetujui') return { bg: '#dcfce7', color: '#166534', border: '#86efac' };
    if (status === 'Sedang Diproses') return { bg: '#dbeafe', color: '#1e40af', border: '#93c5fd' };
    if (status === 'Perlu Revisi') return { bg: '#ffedd5', color: '#c2410c', border: '#fdba74' };
    if (status === 'Ditolak') return { bg: '#fee2e2', color: '#b91c1c', border: '#fca5a5' };
    return { bg: '#fef3c7', color: '#92400e', border: '#fde68a' };
  };

  const mainBadge = getMainBadgeStyle(item.status);

  const preSteps = [
    {
      label: 'Pengajuan Naskah Diterima',
      desc: `Diajukan pada ${item.tanggal || '-'}`,
      done: true,
      active: false,
    },
    {
      label: 'Telaah & Seleksi Tim Redaksi',
      desc: item.status === 'Perlu Revisi'
        ? 'Memerlukan perbaikan dari penulis sesuai catatan redaksi'
        : item.status === 'Ditolak'
          ? 'Pengajuan tidak dilanjutkan'
          : item.status === 'Menunggu'
            ? 'Sedang dalam antrean peninjauan redaksi'
            : 'Naskah telah disetujui Tim Redaksi',
      done: ['Disetujui', 'Sedang Diproses', 'Sudah Terbit'].includes(item.status),
      active: ['Menunggu', 'Perlu Revisi'].includes(item.status),
      rejected: item.status === 'Ditolak',
    },
    {
      label: 'Produksi Penerbitan (Penyuntingan, Tata Letak, Sampul & ISBN)',
      desc: item.status === 'Disetujui'
        ? 'Menunggu penjadwalan proyek produksi redaksi'
        : item.status === 'Sudah Terbit'
          ? 'Seluruh proses produksi selesai'
          : 'Akan dimulai setelah naskah disetujui',
      done: item.status === 'Sudah Terbit',
      active: item.status === 'Disetujui' || item.status === 'Sedang Diproses',
    },
    {
      label: 'Terbit di Katalog SiPena',
      desc: item.status === 'Sudah Terbit' ? 'Buku telah dipublikasikan di portal SiPena' : 'Belum dipublikasikan',
      done: item.status === 'Sudah Terbit',
      active: false,
    },
  ];

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(3px)',
        zIndex: 1200,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: '#ffffff',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '680px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 25px 60px rgba(15, 23, 42, 0.25)',
          border: '1px solid #e2e8f0',
        }}
      >
        {/* Header */}
        <div style={{
          background: 'linear-gradient(135deg, #1e3a8a, #2563eb)',
          padding: '1.15rem 1.4rem',
          color: '#ffffff',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '1rem',
        }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.74rem', color: 'rgba(255,255,255,0.88)', display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.25rem' }}>
              <Layers size={13} /> Detail Status &amp; Log Tahapan Kerja
            </div>
            <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 700, lineHeight: 1.35, color: '#ffffff' }}>
              {item.judul}
            </h3>
            <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.9)', marginTop: '0.25rem' }}>
              {item.penulis ? `Penulis: ${item.penulis} • ` : ''}Masuk: {item.tanggal || '-'}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.2)',
              border: 'none',
              color: '#ffffff',
              borderRadius: '50%',
              width: 30,
              height: 30,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '1.25rem 1.4rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Status Summary Bar */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            padding: '0.8rem 1rem',
            background: '#f8fafc',
            borderRadius: '10px',
            border: '1px solid #e2e8f0',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>Status Saat Ini:</span>
              <span style={{
                padding: '0.22rem 0.65rem',
                borderRadius: '999px',
                fontSize: '0.78rem',
                fontWeight: 700,
                background: mainBadge.bg,
                color: mainBadge.color,
                border: `1px solid ${mainBadge.border}`,
              }}>
                {item.status}
              </span>
            </div>
            {loading ? (
              <span style={{ fontSize: '0.78rem', color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <Loader2 size={13} className="spin" style={{ animation: 'spin 1s linear infinite' }} /> Memuat tahapan...
              </span>
            ) : tracking ? (
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#1e3a8a' }}>
                Progres Produksi: {tracking.doneStages}/{tracking.totalStages} tahap ({tracking.progress}%)
              </div>
            ) : null}
          </div>

          {/* Catatan Revisi / Alasan Penolakan Naskah */}
          {(item.status === 'Perlu Revisi' || item.status === 'Ditolak') && item.alasan && (
            <div style={{
              padding: '0.85rem 1rem',
              borderRadius: '10px',
              background: item.status === 'Perlu Revisi' ? '#fff7ed' : '#fef2f2',
              border: `1px solid ${item.status === 'Perlu Revisi' ? '#fdba74' : '#fecaca'}`,
              color: item.status === 'Perlu Revisi' ? '#9a3412' : '#991b1b',
              fontSize: '0.85rem',
              lineHeight: 1.5,
            }}>
              <div style={{ fontWeight: 700, marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <AlertCircle size={15} />
                {item.status === 'Perlu Revisi' ? 'Catatan Revisi dari Tim Redaksi:' : 'Alasan Penolakan:'}
              </div>
              <div>{item.alasan}</div>
            </div>
          )}

          {/* Progress Bar & Detailed Live Stage Log (seperti Manajemen Penerbitan) */}
          {stages.length > 0 ? (
            <div>
              <div style={{ marginBottom: '0.95rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: '#475569', marginBottom: '0.35rem' }}>
                  <span>Tahap Berjalan: <strong>{tracking.currentStageLabel}</strong></span>
                  <strong>{tracking.progress}%</strong>
                </div>
                <div style={{ width: '100%', height: '8px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden' }}>
                  <div style={{
                    width: `${tracking.progress}%`,
                    height: '100%',
                    background: tracking.progress === 100 ? '#16a34a' : 'linear-gradient(90deg, #2563eb, #3b82f6)',
                    transition: 'width 0.3s ease',
                  }} />
                </div>
              </div>

              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.65rem' }}>
                Log Tahapan Kerja &amp; Catatan Proyek ({stages.length} Tahap)
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {stages.map((st, idx) => {
                  const meta = STAGE_STATUS_META[st.status] || STAGE_STATUS_META.draft;
                  const Icon = meta.icon;
                  const isCurrent = ['active', 'review', 'revision'].includes(st.status);
                  const stageNotes = Array.isArray(st.notes) ? st.notes.filter(n => n?.text) : [];
                  const hasRevisionInfo = Boolean(st.revisionReason || (st.revisionCount && st.revisionCount > 0));

                  return (
                    <div
                      key={st.id || idx}
                      style={{
                        padding: '0.75rem 0.9rem',
                        borderRadius: '11px',
                        background: isCurrent ? '#f8fafc' : '#ffffff',
                        border: `1px solid ${isCurrent ? meta.border : '#e2e8f0'}`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.55rem',
                      }}
                    >
                      {/* Top Row: Stage title + Status */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                          <div style={{
                            width: 28,
                            height: 28,
                            borderRadius: '50%',
                            background: meta.bg,
                            color: meta.color,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}>
                            <Icon size={15} />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: '0.88rem', fontWeight: isCurrent ? 700 : 600, color: '#0f172a' }}>
                              {idx + 1}. {st.label}
                            </div>
                            <div style={{ fontSize: '0.74rem', color: '#64748b', display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.1rem' }}>
                              {st.pjName && <span>PJ: <strong>{st.pjName}</strong></span>}
                              {st.progress > 0 && st.status !== 'done' && st.status !== 'archived' && (
                                <span>Progres: <strong>{st.progress}%</strong></span>
                              )}
                              {st.deadline && (
                                <span>Target: {new Date(st.deadline).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                              )}
                              {st.approvedAt ? (
                                <span style={{ color: '#15803d' }}>Selesai: {new Date(st.approvedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                              ) : st.updatedAt && st.status !== 'draft' ? (
                                <span>Update: {new Date(st.updatedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                        <span style={{
                          padding: '0.2rem 0.6rem',
                          borderRadius: '999px',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          background: meta.bg,
                          color: meta.color,
                          border: `1px solid ${meta.border}`,
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}>
                          {meta.label}
                        </span>
                      </div>

                      {/* Catatan Revisi Tahapan */}
                      {hasRevisionInfo && (
                        <div style={{
                          marginLeft: '2.35rem',
                          padding: '0.55rem 0.75rem',
                          borderRadius: '8px',
                          background: '#fff7ed',
                          border: '1px solid #fdba74',
                          fontSize: '0.78rem',
                          color: '#9a3412',
                          lineHeight: 1.45,
                        }}>
                          <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.3rem', marginBottom: st.revisionReason ? '0.2rem' : 0 }}>
                            <RotateCcw size={12} />
                            <span>Catatan Revisi{st.revisionCount > 0 ? ` (Revisi ke-${st.revisionCount})` : ''}</span>
                          </div>
                          {st.revisionReason && <div>{st.revisionReason}</div>}
                        </div>
                      )}

                      {/* Catatan & Diskusi Proyek pada Tahapan Ini */}
                      {stageNotes.length > 0 && (
                        <div style={{
                          marginLeft: '2.35rem',
                          padding: '0.55rem 0.75rem',
                          borderRadius: '8px',
                          background: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.4rem',
                        }}>
                          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#475569', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                            <MessageSquare size={12} color="#2563eb" /> Catatan Proyek ({stageNotes.length})
                          </div>
                          {stageNotes.map((note, nIdx) => (
                            <div
                              key={nIdx}
                              style={{
                                fontSize: '0.78rem',
                                color: '#334155',
                                lineHeight: 1.45,
                                paddingTop: nIdx > 0 ? '0.35rem' : 0,
                                borderTop: nIdx > 0 ? '1px dashed #e2e8f0' : 'none',
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', fontSize: '0.72rem', color: '#64748b', marginBottom: '0.1rem' }}>
                                <strong style={{ color: '#1e3a8a' }}>{note.from}</strong>
                                {note.time && <span>{note.time}</span>}
                              </div>
                              <div>{note.text}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.6rem' }}>
                Alur Status Pengajuan Naskah
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {preSteps.map((step, idx) => {
                  const color = step.rejected ? '#dc2626' : step.done ? '#16a34a' : step.active ? '#2563eb' : '#94a3b8';
                  const bg = step.rejected ? '#fee2e2' : step.done ? '#dcfce7' : step.active ? '#dbeafe' : '#f1f5f9';
                  return (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '0.7rem',
                        padding: '0.65rem 0.85rem',
                        borderRadius: '10px',
                        background: step.active ? '#f8fafc' : '#ffffff',
                        border: `1px solid ${step.active ? '#bfdbfe' : '#e2e8f0'}`,
                      }}
                    >
                      <div style={{
                        width: 26,
                        height: 26,
                        borderRadius: '50%',
                        background: bg,
                        color,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        flexShrink: 0,
                        marginTop: '0.05rem',
                      }}>
                        {step.done ? <CheckCircle2 size={14} /> : step.rejected ? <X size={14} /> : idx + 1}
                      </div>
                      <div>
                        <div style={{ fontSize: '0.86rem', fontWeight: 600, color: '#0f172a' }}>{step.label}</div>
                        <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '0.1rem' }}>{step.desc}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: '0.9rem 1.4rem',
          borderTop: '1px solid #e2e8f0',
          background: '#f8fafc',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.5rem',
        }}>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {isAdmin && effectiveProjectId && (
              <Link
                to={`/admin/manajemen/proyek/${effectiveProjectId}`}
                className="btn btn-outline"
                style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem', borderColor: '#93c5fd', color: '#1d4ed8', background: '#eff6ff', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', textDecoration: 'none' }}
              >
                <FileText size={13} /> Buka Proyek Redaksi <ExternalLink size={12} />
              </Link>
            )}
            {item.bookId && (
              <Link
                to={`/buku/${item.bookId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline"
                style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem', borderColor: '#86efac', color: '#15803d', background: '#f0fdf4', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', textDecoration: 'none' }}
              >
                Lihat Buku Terbit <ExternalLink size={12} />
              </Link>
            )}
          </div>
          <button type="button" onClick={onClose} className="btn btn-primary" style={{ padding: '0.42rem 1rem', fontSize: '0.82rem' }}>
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};

export default ManuscriptTrackingModal;
