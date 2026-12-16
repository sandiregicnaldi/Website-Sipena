import React, { useState, useEffect } from 'react';

export default function PjActionAlertModal({
    isOpen,
    onClose,
    revisions = [],
    proposals = [],
    reviews = [],
    initialTab = null,
    navigate,
    projectRoutePrefix = '/admin/manajemen/proyek/',
}) {
    const totalUrgent = revisions.length + proposals.length + reviews.length;

    // Default tab: gunakan initialTab jika ditentukan, jika tidak pilih tab pertama yang memiliki item
    const getInitialTab = () => {
        if (initialTab) return initialTab;
        if (revisions.length > 0) return 'revisions';
        if (proposals.length > 0) return 'proposals';
        if (reviews.length > 0) return 'reviews';
        return 'revisions';
    };

    const [activeTab, setActiveTab] = useState(getInitialTab);
    const [dontShowAgainThisSession, setDontShowAgainThisSession] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setActiveTab(getInitialTab());
        }
    }, [isOpen, initialTab, revisions.length, proposals.length, reviews.length]);

    if (!isOpen || totalUrgent === 0) return null;

    const handleClose = () => {
        if (dontShowAgainThisSession) {
            sessionStorage.setItem('sipena_pj_awareness_dismissed', 'true');
        }
        onClose();
    };

    const handleNavigate = (projectId) => {
        if (dontShowAgainThisSession) {
            sessionStorage.setItem('sipena_pj_awareness_dismissed', 'true');
        }
        onClose();
        if (navigate) {
            navigate(`${projectRoutePrefix}${projectId}`);
        }
    };

    const formatDate = (iso) => {
        if (!iso) return '—';
        return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
            <div 
                className="bg-white rounded-2xl w-full max-w-2xl max-h-[88vh] shadow-2xl flex flex-col overflow-hidden border border-slate-200 animate-in zoom-in-95 duration-200"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header dengan Dominan Biru Gelap */}
                <div 
                    className="bg-[#1c51a1] text-white px-6 py-5 flex items-center justify-between relative shrink-0"
                    style={{ flexShrink: 0 }}
                >
                    <div className="absolute -right-8 -top-8 w-32 h-32 bg-white/10 rounded-full blur-2xl pointer-events-none" />
                    <div className="flex items-center gap-3.5 z-10 flex-1 min-w-0 pr-2">
                        <div className="w-11 h-11 rounded-xl bg-white/15 backdrop-blur-md border border-white/20 flex items-center justify-center flex-shrink-0 shadow-inner">
                            <span className="material-symbols-outlined text-[24px] text-amber-300">
                                notifications_active
                            </span>
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-base sm:text-lg font-black tracking-tight text-white leading-tight">
                                    Pemberitahuan Tugas Penting PJ
                                </h3>
                                <span className="bg-amber-400 text-slate-900 font-extrabold text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wider shadow-xs shrink-0">
                                    {totalUrgent} Perlu Aksi
                                </span>
                            </div>
                            <p className="text-xs text-blue-100/90 mt-1 leading-relaxed">
                                Terdapat tahapan proyek yang membutuhkan perhatian, revisi, atau tinjauan Anda segera.
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={handleClose}
                        className="text-white/70 hover:text-white bg-white/10 hover:bg-white/20 w-8 h-8 rounded-lg flex items-center justify-center transition-all flex-shrink-0 ml-2"
                        title="Tutup Modal"
                    >
                        <span className="material-symbols-outlined text-[18px]">close</span>
                    </button>
                </div>

                {/* Tabs Kategori */}
                <div 
                    className="flex border-b border-slate-100 bg-slate-50/80 px-6 pt-3 gap-2 overflow-x-auto shrink-0"
                    style={{ flexShrink: 0 }}
                >
                    <button
                        onClick={() => setActiveTab('revisions')}
                        className={`flex items-center gap-2 px-4 py-2.5 font-bold text-xs rounded-t-xl transition-all border-b-2 whitespace-nowrap ${
                            activeTab === 'revisions'
                                ? 'bg-white border-[#1c51a1] text-[#1c51a1] shadow-xs'
                                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/60'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[16px]">rate_review</span>
                        Perlu Revisi
                        {revisions.length > 0 && (
                            <span className={`px-2 py-0.2 rounded-full text-[10px] font-black ${
                                activeTab === 'revisions' ? 'bg-[#1c51a1] text-white' : 'bg-slate-200 text-slate-700'
                            }`}>
                                {revisions.length}
                            </span>
                        )}
                    </button>

                    <button
                        onClick={() => setActiveTab('proposals')}
                        className={`flex items-center gap-2 px-4 py-2.5 font-bold text-xs rounded-t-xl transition-all border-b-2 whitespace-nowrap ${
                            activeTab === 'proposals'
                                ? 'bg-white border-[#1c51a1] text-[#1c51a1] shadow-xs'
                                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/60'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[16px]">dashboard_customize</span>
                        Usulan Tata Letak
                        {proposals.length > 0 && (
                            <span className={`px-2 py-0.2 rounded-full text-[10px] font-black ${
                                activeTab === 'proposals' ? 'bg-[#1c51a1] text-white' : 'bg-slate-200 text-slate-700'
                            }`}>
                                {proposals.length}
                            </span>
                        )}
                    </button>

                    <button
                        onClick={() => setActiveTab('reviews')}
                        className={`flex items-center gap-2 px-4 py-2.5 font-bold text-xs rounded-t-xl transition-all border-b-2 whitespace-nowrap ${
                            activeTab === 'reviews'
                                ? 'bg-white border-[#1c51a1] text-[#1c51a1] shadow-xs'
                                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/60'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[16px]">schedule</span>
                        Menunggu Review
                        {reviews.length > 0 && (
                            <span className={`px-2 py-0.2 rounded-full text-[10px] font-black ${
                                activeTab === 'reviews' ? 'bg-[#1c51a1] text-white' : 'bg-slate-200 text-slate-700'
                            }`}>
                                {reviews.length}
                            </span>
                        )}
                    </button>
                </div>

                {/* Body Content */}
                <div 
                    className="p-6 overflow-y-auto flex-1 min-h-0 space-y-3 bg-[#fafafa]"
                    style={{ minHeight: 0 }}
                >
                    {/* TAB: PERLU REVISI */}
                    {activeTab === 'revisions' && (
                        revisions.length === 0 ? (
                            <div className="py-10 text-center bg-white rounded-xl border border-slate-100 p-6">
                                <div className="w-12 h-12 bg-blue-50 text-[#1c51a1] rounded-full flex items-center justify-center mx-auto mb-3">
                                    <span className="material-symbols-outlined text-[24px]">verified</span>
                                </div>
                                <h4 className="font-bold text-slate-800 text-sm">Tidak ada tugas revisi</h4>
                                <p className="text-xs text-slate-500 mt-1">Seluruh tahapan tugas Anda berjalan lancar.</p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {revisions.map((item, idx) => {
                                    const stage = item._revisionStage;
                                    const revisionNote = (stage?.notes || [])
                                        .filter(n => n.text?.startsWith('[REVISI]'))
                                        .slice(-1)[0];
                                    const reason = revisionNote
                                        ? revisionNote.text.replace('[REVISI]', '').trim()
                                        : (stage?.revisionReason || 'Mohon cek catatan perbaikan di lembar proyek.');

                                    return (
                                        <div
                                            key={`${item.id}-${idx}`}
                                            className="bg-white rounded-xl p-4 border border-slate-200/90 hover:border-[#1c51a1] shadow-xs hover:shadow-md transition-all flex flex-col gap-2.5"
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <span className="inline-block text-[10px] font-mono font-bold text-slate-400 mb-0.5">
                                                        {item.id}
                                                    </span>
                                                    <h4 className="font-black text-slate-900 text-sm hover:text-[#1c51a1] transition-colors leading-snug">
                                                        {item.title}
                                                    </h4>
                                                </div>
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-black uppercase bg-rose-50 text-rose-700 border border-rose-200/80 flex-shrink-0">
                                                    <span className="material-symbols-outlined text-[12px]">rate_review</span>
                                                    {stage?.label || 'Tahapan'}
                                                </span>
                                            </div>

                                            {/* Kotak Catatan Revisi */}
                                            <div className="bg-amber-50/70 border border-amber-200/70 rounded-lg p-3 flex items-start gap-2.5">
                                                <span className="material-symbols-outlined text-amber-600 text-[18px] flex-shrink-0 mt-0.5">
                                                    info
                                                </span>
                                                <div className="text-xs text-amber-900 min-w-0">
                                                    <span className="font-bold block mb-0.5">Catatan Perbaikan:</span>
                                                    <p className="leading-relaxed line-clamp-3">{reason}</p>
                                                </div>
                                            </div>

                                            <div className="flex items-center justify-between pt-1 border-t border-slate-100 mt-1">
                                                <div className="text-[11px] text-slate-500 font-mono">
                                                    {stage?.deadline ? `Target: ${formatDate(stage.deadline)}` : 'Segera selesaikan'}
                                                </div>
                                                <a
                                                    href={`${projectRoutePrefix}${item.id}`}
                                                    onClick={(e) => {
                                                        if (!e.ctrlKey && !e.metaKey && e.button === 0) {
                                                            e.preventDefault();
                                                            handleNavigate(item.id);
                                                        }
                                                    }}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#1c51a1] text-white hover:bg-[#163d7a] transition-all shadow-xs"
                                                >
                                                    <span>Buka & Perbaiki</span>
                                                    <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
                                                </a>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )
                    )}

                    {/* TAB: USULAN TATA LETAK */}
                    {activeTab === 'proposals' && (
                        proposals.length === 0 ? (
                            <div className="py-10 text-center bg-white rounded-xl border border-slate-100 p-6">
                                <div className="w-12 h-12 bg-blue-50 text-[#1c51a1] rounded-full flex items-center justify-center mx-auto mb-3">
                                    <span className="material-symbols-outlined text-[24px]">verified</span>
                                </div>
                                <h4 className="font-bold text-slate-800 text-sm">Tidak ada usulan tata letak pending</h4>
                                <p className="text-xs text-slate-500 mt-1">Semua usulan telah disetujui atau belum diajukan.</p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {proposals.map((item, idx) => {
                                    const stage = item._proposalStage;
                                    return (
                                        <div
                                            key={`${item.id}-${idx}`}
                                            className="bg-white rounded-xl p-4 border border-slate-200/90 hover:border-[#1c51a1] shadow-xs hover:shadow-md transition-all flex flex-col gap-2.5"
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <span className="inline-block text-[10px] font-mono font-bold text-slate-400 mb-0.5">
                                                        {item.id}
                                                    </span>
                                                    <h4 className="font-black text-slate-900 text-sm hover:text-[#1c51a1] transition-colors leading-snug">
                                                        {item.title}
                                                    </h4>
                                                </div>
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-black uppercase bg-blue-50 text-[#1c51a1] border border-blue-200 flex-shrink-0">
                                                    <span className="material-symbols-outlined text-[12px]">dashboard_customize</span>
                                                    Tata Letak Naskah
                                                </span>
                                            </div>

                                            <div className="bg-blue-50/60 border border-blue-100 rounded-lg p-3 text-xs text-slate-700 flex items-start gap-2.5">
                                                <span className="material-symbols-outlined text-[#1c51a1] text-[18px] flex-shrink-0 mt-0.5">
                                                    palette
                                                </span>
                                                <div>
                                                    <p className="font-bold text-[#1c51a1]">Menunggu Persetujuan PJ Penyuntingan</p>
                                                    <p className="mt-0.5 text-slate-600">
                                                        Penata letak telah mengajukan usulan tata letak/dummy awal untuk buku ini. Silakan periksa dan berikan persetujuan atau catatan.
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="flex items-center justify-between pt-1 border-t border-slate-100 mt-1">
                                                <span className="text-[11px] text-slate-500 font-medium">
                                                    Kategori: <strong className="text-slate-700">Terbitan</strong>
                                                </span>
                                                <a
                                                    href={`${projectRoutePrefix}${item.id}`}
                                                    onClick={(e) => {
                                                        if (!e.ctrlKey && !e.metaKey && e.button === 0) {
                                                            e.preventDefault();
                                                            handleNavigate(item.id);
                                                        }
                                                    }}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#1c51a1] text-white hover:bg-[#163d7a] transition-all shadow-xs"
                                                >
                                                    <span>Tinjau Usulan</span>
                                                    <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
                                                </a>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )
                    )}

                    {/* TAB: MENUNGGU REVIEW */}
                    {activeTab === 'reviews' && (
                        reviews.length === 0 ? (
                            <div className="py-10 text-center bg-white rounded-xl border border-slate-100 p-6">
                                <div className="w-12 h-12 bg-blue-50 text-[#1c51a1] rounded-full flex items-center justify-center mx-auto mb-3">
                                    <span className="material-symbols-outlined text-[24px]">verified</span>
                                </div>
                                <h4 className="font-bold text-slate-800 text-sm">Tidak ada tahapan menunggu review</h4>
                                <p className="text-xs text-slate-500 mt-1">Semua review telah diselesaikan.</p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {reviews.map((item, idx) => {
                                    const stage = item._reviewStage;
                                    const subTime = stage?.submittedAt;

                                    return (
                                        <div
                                            key={`${item.id}-${idx}`}
                                            className="bg-white rounded-xl p-4 border border-slate-200/90 hover:border-[#1c51a1] shadow-xs hover:shadow-md transition-all flex flex-col gap-2.5"
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <span className="inline-block text-[10px] font-mono font-bold text-slate-400 mb-0.5">
                                                        {item.id}
                                                    </span>
                                                    <h4 className="font-black text-slate-900 text-sm hover:text-[#1c51a1] transition-colors leading-snug">
                                                        {item.title}
                                                    </h4>
                                                </div>
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-black uppercase bg-amber-50 text-amber-700 border border-amber-200 flex-shrink-0">
                                                    <span className="material-symbols-outlined text-[12px]">schedule</span>
                                                    {stage?.label || 'Tahap Review'}
                                                </span>
                                            </div>

                                            <div className="text-xs text-slate-600 flex items-center gap-3">
                                                {stage?.pj && (
                                                    <span>Oleh: <strong className="text-slate-800">{stage.pj.name}</strong></span>
                                                )}
                                                {subTime && (
                                                    <span className="font-mono text-slate-500">Diajukan: {formatDate(subTime)}</span>
                                                )}
                                            </div>

                                            <div className="flex items-center justify-between pt-1 border-t border-slate-100 mt-1">
                                                <span className="text-[11px] text-slate-500">
                                                    Periksa hasil pengerjaan sebelum disetujui.
                                                </span>
                                                <a
                                                    href={`${projectRoutePrefix}${item.id}`}
                                                    onClick={(e) => {
                                                        if (!e.ctrlKey && !e.metaKey && e.button === 0) {
                                                            e.preventDefault();
                                                            handleNavigate(item.id);
                                                        }
                                                    }}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#1c51a1] text-white hover:bg-[#163d7a] transition-all shadow-xs"
                                                >
                                                    <span>Periksa Naskah</span>
                                                    <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
                                                </a>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )
                    )}
                </div>

                {/* Footer */}
                <div 
                    className="p-4 bg-white border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0"
                    style={{ flexShrink: 0 }}
                >
                    <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-600 hover:text-slate-900">
                        <input
                            type="checkbox"
                            checked={dontShowAgainThisSession}
                            onChange={(e) => setDontShowAgainThisSession(e.target.checked)}
                            className="rounded border-slate-300 text-[#1c51a1] focus:ring-[#1c51a1]"
                        />
                        <span>Jangan ingatkan lagi otomatis selama sesi ini</span>
                    </label>

                    <button
                        onClick={handleClose}
                        className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
                    >
                        Tutup & Ingatkan Nanti
                    </button>
                </div>
            </div>
        </div>
    );
}
