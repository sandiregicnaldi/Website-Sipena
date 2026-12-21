import { useState, useEffect, useRef } from 'react'
import { useApp } from '../context/AppContext'
import { useDialog } from '../context/DialogContext'
import { api } from '../services/api'
import { SOURCE_KEGIATAN, FORMAT_BUKU } from '../data/ddc'
import { PROVINSI, KABUPATEN } from '../data/wilayah'
import JsBarcode from 'jsbarcode'

/**
 * Helper: cocokkan kode/nama provinsi & kota dari profil user ke kode wilayah Kemendagri (PROVINSI & KABUPATEN)
 */
function resolveWilayahFromProfile(rawProv, rawKota, rawDomisili) {
    let provCode = ''
    let kabCode = ''

    const cleanProv = (rawProv || '').trim()
    const cleanKota = (rawKota || '').trim()
    const cleanDom = (rawDomisili || '').trim()

    // 1. Cocokkan Provinsi (bisa kode 2 digit "32" atau nama "Jawa Barat")
    if (cleanProv) {
        const byCode = PROVINSI.find(p => p.code === cleanProv.slice(0, 2))
        if (byCode) {
            provCode = byCode.code
        } else {
            const byLabel = PROVINSI.find(p => p.label.toLowerCase().includes(cleanProv.toLowerCase()) || cleanProv.toLowerCase().includes(p.label.toLowerCase()))
            if (byLabel) provCode = byLabel.code
        }
    }

    // Fallback dari kode kota 4 digit (misal "3208" -> prov "32", kab "08")
    if (!provCode && /^\d{4}$/.test(cleanKota)) {
        const byPrefix = PROVINSI.find(p => p.code === cleanKota.slice(0, 2))
        if (byPrefix) provCode = byPrefix.code
    }

    // 2. Cocokkan Kabupaten/Kota
    if (provCode && KABUPATEN[provCode]) {
        const kabList = KABUPATEN[provCode]
        if (cleanKota) {
            // Jika 4 digit (misal "3208") -> ambil 2 digit terakhir ("08")
            const twoDigit = /^\d{4}$/.test(cleanKota) ? cleanKota.slice(2, 4) : cleanKota
            const byCode = kabList.find(k => k.code === twoDigit)
            if (byCode) {
                kabCode = byCode.code
            } else {
                const byLabel = kabList.find(k =>
                    k.label.toLowerCase().includes(cleanKota.toLowerCase()) ||
                    cleanKota.toLowerCase().includes(k.label.toLowerCase().replace(/^(kab\.|kota)\s+/i, ''))
                )
                if (byLabel) kabCode = byLabel.code
            }
        }
    }

    // Fallback dari teks domisili (bisa teks "Kuningan, Jawa Barat" ATAU kode angka "3208, 32")
    if (!provCode && cleanDom) {
        const byDomProv = PROVINSI.find(p => cleanDom.toLowerCase().includes(p.label.toLowerCase()))
        if (byDomProv) {
            provCode = byDomProv.code
            const kabList = KABUPATEN[provCode] || []
            const byDomKab = kabList.find(k => cleanDom.toLowerCase().includes(k.label.toLowerCase().replace(/^(kab\.|kota)\s+/i, '')))
            if (byDomKab) kabCode = byDomKab.code
        } else {
            // Cek kode angka 4 digit (misal "3208") atau 2 digit ("32") di dalam domisili
            const match4 = cleanDom.match(/\b(\d{2})(\d{2})\b/)
            if (match4 && PROVINSI.some(p => p.code === match4[1])) {
                provCode = match4[1]
                const kabList = KABUPATEN[provCode] || []
                if (kabList.some(k => k.code === match4[2])) {
                    kabCode = match4[2]
                }
            } else {
                const match2 = cleanDom.match(/\b(\d{2})\b/)
                if (match2 && PROVINSI.some(p => p.code === match2[1])) {
                    provCode = match2[1]
                }
            }
        }
    }

    return { provCode, kabCode }
}

export default function InlineNipGenerator({
    project,
    existingNip = '',
    disabled = false,
    onGenerated,
}) {
    const { ddcList, nipHistory } = useApp()
    const { showConfirm, showToast } = useDialog()

    const [isOpen, setIsOpen] = useState(false)
    const [ddcCode, setDdcCode] = useState('')
    const [ddcSearch, setDdcSearch] = useState('')
    const [showDdcDropdown, setShowDdcDropdown] = useState(false)
    const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split('T')[0])
    const [sumber, setSumber] = useState(() => {
        if (project?.type === 'inkubator') return '1'
        if (project?.type === 'dak') return '2'
        return '0'
    })
    const [format, setFormat] = useState('3') // Default Keduanya (Cetak + Digital)
    const [provinsi, setProvinsi] = useState('')
    const [kabupaten, setKabupaten] = useState('')
    const [title, setTitle] = useState(project?.title || '')
    const [wilayahSourceInfo, setWilayahSourceInfo] = useState('')
    const [loadingRegion, setLoadingRegion] = useState(false)
    const [isGenerating, setIsGenerating] = useState(false)
    const [generatedNip, setGeneratedNip] = useState(null)
    const [showBarcodeStrip, setShowBarcodeStrip] = useState(true)
    const [errorMsg, setErrorMsg] = useState('')

    const ddcRef = useRef(null)
    const barcodeRef = useRef(null)

    const ACTIVE_DDC = (ddcList || []).filter(d => d.active !== false)
    const selectedDDC = ACTIVE_DDC.find(d => d.code === ddcCode)
    const filteredDDC = ACTIVE_DDC.filter(d => {
        const term = ddcSearch.toLowerCase()
        return d.code.includes(term) || d.label.toLowerCase().includes(term)
    })

    // Cek apakah judul buku ini sudah pernah memiliki NIP di riwayat (anti-duplikat!)
    const duplicateInHistory = (nipHistory || []).find(
        (item) => item.title && project?.title && item.title.trim().toLowerCase() === project.title.trim().toLowerCase()
    )

    // Sinkronkan judul saat project berubah
    useEffect(() => {
        if (project?.title) setTitle(project.title)
    }, [project?.title])

    // Otomatis muat data barcode dari existingNip yang sudah tersimpan di tahap (bertahan setelah refresh)
    useEffect(() => {
        const cleanNip = (existingNip || '').trim()
        if (!cleanNip) return
        const digitsOnly = cleanNip.replace(/[^0-9]/g, '')
        if (!digitsOnly) return
        const matchedHist = (nipHistory || []).find(
            (item) => (item.visualFormat || item.visual || '').trim() === cleanNip || item.barcode === digitsOnly
        )
        const resolvedDdcCode = matchedHist?.ddcCode || cleanNip.split('-')[0]?.trim() || digitsOnly.slice(0, 3)
        const resolvedDdcLabel = matchedHist?.ddcLabel || ACTIVE_DDC.find(d => d.code === resolvedDdcCode)?.label || ''
        setGeneratedNip((prev) => {
            if (prev && prev.visual === cleanNip && prev.barcode === (matchedHist?.barcode || digitsOnly)) return prev
            return {
                visual: cleanNip,
                barcode: matchedHist?.barcode || digitsOnly,
                title: matchedHist?.title || project?.title || '',
                ddcCode: resolvedDdcCode,
                ddcLabel: resolvedDdcLabel,
            }
        })
    }, [existingNip, nipHistory, project?.title, ddcList])

    // Muat wilayah penulis otomatis dari backend saat form dibuka pertama kali
    useEffect(() => {
        if (!isOpen || !project?.id || provinsi) return
        let mounted = true
        setLoadingRegion(true)
        api.projects.getAuthorRegion(project.id)
            .then((info) => {
                if (!mounted || !info) return
                const { provCode, kabCode } = resolveWilayahFromProfile(info.provinsi, info.kota, info.domisili)
                if (provCode) {
                    setProvinsi(provCode)
                    if (kabCode) setKabupaten(kabCode)
                    const pLabel = PROVINSI.find(p => p.code === provCode)?.label || provCode
                    const kLabel = (KABUPATEN[provCode] || []).find(k => k.code === kabCode)?.label || ''
                    setWilayahSourceInfo(`Otomatis dari profil penulis (${info.authorName || 'Penulis'}: ${kLabel ? `${kLabel}, ` : ''}${pLabel})`)
                }
            })
            .catch(() => {})
            .finally(() => {
                if (mounted) setLoadingRegion(false)
            })
        return () => { mounted = false }
    }, [isOpen, project?.id])

    // Tutup dropdown DDC saat klik di luar
    useEffect(() => {
        const handleOutside = (e) => {
            if (ddcRef.current && !ddcRef.current.contains(e.target)) {
                setShowDdcDropdown(false)
            }
        }
        document.addEventListener('mousedown', handleOutside)
        return () => document.removeEventListener('mousedown', handleOutside)
    }, [])

    // Render barcode saat hasil tampil (parameter identik dengan dasbor-penerbitan2)
    useEffect(() => {
        if (generatedNip?.barcode && showBarcodeStrip && barcodeRef.current) {
            try {
                JsBarcode(barcodeRef.current, generatedNip.barcode, {
                    format: 'CODE128',
                    width: 2,
                    height: 56,
                    displayValue: false,
                    margin: 0,
                    background: '#ffffff',
                    lineColor: '#000000',
                })
            } catch {
                // ignore
            }
        }
    }, [generatedNip, showBarcodeStrip])

    const handleUseExistingHistoryNip = () => {
        if (!duplicateInHistory) return
        const nipVisual = duplicateInHistory.visualFormat || duplicateInHistory.visual || ''
        const yearStr = duplicateInHistory.yearMonth ? `20${String(duplicateInHistory.yearMonth).slice(0, 2)}` : String(new Date().getFullYear())
        const parsedYear = Number(yearStr) || new Date().getFullYear()
        const resolvedDdcCode = duplicateInHistory.ddcCode || nipVisual.split('-')[0]?.trim() || ''
        const resolvedDdcLabel = duplicateInHistory.ddcLabel || ACTIVE_DDC.find(d => d.code === resolvedDdcCode)?.label || ''
        setGeneratedNip({
            visual: nipVisual,
            barcode: duplicateInHistory.barcode || nipVisual.replace(/[^0-9]/g, ''),
            title: duplicateInHistory.title || title,
            ddcCode: resolvedDdcCode,
            ddcLabel: resolvedDdcLabel,
        })
        onGenerated?.({
            nip: nipVisual,
            publishYear: parsedYear,
            barcode: duplicateInHistory.barcode || '',
            fromHistory: true,
        })
        setIsOpen(false)
        setShowBarcodeStrip(true)
        showToast?.(`NIP yang sudah ada (${nipVisual}) berhasil diterapkan ke tahap ini!`, 'success')
    }

    const handleGenerate = async (e) => {
        e.preventDefault()
        setErrorMsg('')

        if (!ddcCode || !selectedDate || !sumber || !format || !provinsi || !kabupaten || !title.trim()) {
            setErrorMsg('Mohon lengkapi seluruh kolom (DDC, Tanggal, Sumber, Format, Provinsi, Kota/Kabupaten, dan Judul Buku).')
            return
        }

        // Anti-duplikat: konfirmasi tegas jika tahap ini sudah punya NIP atau judul sama sudah ada di riwayat
        if (existingNip || duplicateInHistory) {
            const existingCode = existingNip || duplicateInHistory?.visualFormat || duplicateInHistory?.visual
            const ok = await showConfirm({
                title: 'NIP untuk Judul Ini Sudah Ada',
                message: `Judul "${title.trim()}" sudah memiliki NIP (${existingCode}). Yakin ingin menerbitkan nomor NIP baru lagi?`,
                type: 'warning',
                confirmText: 'Ya, Tetap Buat Baru',
                cancelText: 'Batal',
            })
            if (!ok) return
        }

        const wilayahCode = `${provinsi}${kabupaten}`
        setIsGenerating(true)
        try {
            const record = await api.nip.generate({
                ddcCode,
                date: selectedDate,
                sourceCode: sumber,
                formatCode: format,
                wilayahCode,
                title: title.trim(),
            })

            const nipVisual = record.visualFormat || record.visual || ''
            const publishYear = Number(selectedDate.split('-')[0]) || new Date().getFullYear()

            setGeneratedNip({
                visual: nipVisual,
                barcode: record.barcode,
                title: record.title,
                ddcCode: record.ddcCode || ddcCode,
                ddcLabel: record.ddcLabel || selectedDDC?.label || '',
            })

            // Otomatis isi kolom NIP & Tahun Terbit di tahap + simpan metadata
            await onGenerated?.({
                nip: nipVisual,
                publishYear,
                barcode: record.barcode,
                fromHistory: false,
            })

            // Otomatis ciutkan form generator setelah berhasil
            setIsOpen(false)
            setShowBarcodeStrip(true)
        } catch (err) {
            console.error('[InlineNipGenerator] Generate error:', err)
            setErrorMsg(err.message || 'Gagal men-generate NIP. Silakan coba lagi.')
        } finally {
            setIsGenerating(false)
        }
    }

    const handleDownloadBarcode = () => {
        const svg = barcodeRef.current
        if (!svg || !generatedNip) return
        const svgData = new XMLSerializer().serializeToString(svg)
        const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' })
        const url = URL.createObjectURL(svgBlob)
        const img = new Image()
        img.onload = () => {
            const scale = 3
            const barcodeW = img.width * scale
            const barcodeH = img.height * scale
            const padX = 24 * scale
            const padTop = 14 * scale
            const padBottom = 14 * scale
            const labelH = 12 * scale
            const visualH = 12 * scale
            const gapAfterLabel = 1.5 * scale
            const gapAfterBarcode = 3.5 * scale

            const canvasW = barcodeW + padX * 2
            const canvasH = padTop + labelH + gapAfterLabel + barcodeH + gapAfterBarcode + visualH + padBottom

            const canvas = document.createElement('canvas')
            canvas.width = canvasW
            canvas.height = canvasH
            const ctx = canvas.getContext('2d')

            // White background
            ctx.fillStyle = '#ffffff'
            ctx.fillRect(0, 0, canvasW, canvasH)

            // DDC Label (above barcode - mepet)
            const ddcText = `${generatedNip.ddcCode || ''}${generatedNip.ddcLabel ? ' — ' + generatedNip.ddcLabel : ''}`
            ctx.fillStyle = '#111111'
            ctx.font = `bold ${11.5 * scale}px Arial, sans-serif`
            ctx.textAlign = 'center'
            ctx.textBaseline = 'top'
            ctx.fillText(ddcText, canvasW / 2, padTop)

            // Barcode image
            const barcodeY = padTop + labelH + gapAfterLabel
            ctx.drawImage(img, padX, barcodeY, barcodeW, barcodeH)

            // Visual NIP (below barcode - rata kiri & rata kanan presisi selebar batang barcode)
            ctx.fillStyle = '#111111'
            ctx.font = `bold ${10.5 * scale}px 'Courier New', monospace`
            ctx.textBaseline = 'top'

            const visualText = generatedNip.visual
            const chars = visualText.split('')
            const totalChars = chars.length
            const visualY = barcodeY + barcodeH + gapAfterBarcode

            if (totalChars > 1) {
                const charWidths = chars.map(c => ctx.measureText(c).width)
                const sumCharW = charWidths.reduce((a, b) => a + b, 0)
                const totalGapSpace = barcodeW - sumCharW
                const extraSpacingPerChar = totalGapSpace / (totalChars - 1)

                let currentX = padX
                ctx.textAlign = 'left'
                chars.forEach((c, idx) => {
                    ctx.fillText(c, currentX, visualY)
                    currentX += charWidths[idx] + extraSpacingPerChar
                })
            } else {
                ctx.textAlign = 'center'
                ctx.fillText(visualText, canvasW / 2, visualY)
            }

            URL.revokeObjectURL(url)
            const a = document.createElement('a')
            a.href = canvas.toDataURL('image/png')
            a.download = `barcode-NIP-${generatedNip.barcode}.png`
            a.click()
        }
        img.src = url
    }

    const kabOptions = provinsi ? (KABUPATEN[provinsi] || []) : []

    return (
        <div style={{ marginBottom: '0.9rem' }}>
            {/* Bar Toggle Generator NIP */}
            <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                flexWrap: 'wrap',
                padding: '0.6rem 0.85rem',
                background: isOpen ? '#eff6ff' : '#ffffff',
                border: `1px solid ${isOpen ? '#93c5fd' : '#cbd5e1'}`,
                borderRadius: isOpen ? '0.6rem 0.6rem 0 0' : '0.6rem',
                transition: 'all 0.15s ease',
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.78rem', color: '#1e3a8a', fontWeight: 700 }}>
                    <span>⚡ Generator NIP Terintegrasi</span>
                    {existingNip && !isOpen && (
                        <span style={{ fontSize: '0.7rem', fontWeight: 600, background: '#dcfce7', color: '#166534', padding: '1px 7px', borderRadius: '999px' }}>
                            ✓ NIP Terisi
                        </span>
                    )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    {generatedNip && !isOpen && (
                        <button
                            type="button"
                            onClick={() => setShowBarcodeStrip(v => !v)}
                            className="btn btn-outline btn-sm"
                            style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem' }}
                        >
                            {showBarcodeStrip ? 'Sembunyikan Barcode' : 'Tampilkan Barcode'}
                        </button>
                    )}
                    <button
                        type="button"
                        disabled={disabled}
                        onClick={() => setIsOpen(v => !v)}
                        className={isOpen ? 'btn btn-outline btn-sm' : 'btn btn-primary btn-sm'}
                        style={{
                            fontSize: '0.74rem',
                            padding: '0.3rem 0.75rem',
                            background: isOpen ? '#ffffff' : '#1c51a1',
                            borderColor: '#1c51a1',
                            color: isOpen ? '#1c51a1' : '#ffffff',
                        }}
                    >
                        {isOpen ? '▲ Sembunyikan Generator' : '⚡ Buka Generator NIP'}
                    </button>
                </div>
            </div>

            {/* Strip Barcode Ringkas setelah berhasil generate & form tertutup */}
            {generatedNip && showBarcodeStrip && !isOpen && (
                <div style={{
                    marginTop: '0.5rem',
                    padding: '0.75rem 1rem',
                    background: '#ffffff',
                    border: '1px solid #bfdbfe',
                    borderRadius: '0.5rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '1rem',
                    flexWrap: 'wrap',
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem', flexWrap: 'wrap' }}>
                        <svg ref={barcodeRef} />
                        <div>
                            <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>NIP Berhasil Digenerate &amp; Diterapkan</div>
                            <div style={{ fontFamily: 'monospace', fontSize: '0.92rem', fontWeight: 800, color: '#0f172a' }}>{generatedNip.visual}</div>
                        </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ fontSize: '0.72rem', padding: '0.28rem 0.65rem' }}
                            onClick={() => {
                                navigator.clipboard?.writeText(generatedNip.visual)
                                showToast?.('Nomor NIP disalin ke clipboard!', 'success')
                            }}
                        >
                            Salin NIP
                        </button>
                        <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ fontSize: '0.72rem', padding: '0.28rem 0.65rem' }}
                            onClick={handleDownloadBarcode}
                        >
                            Unduh Barcode PNG
                        </button>
                    </div>
                </div>
            )}

            {/* Panel Formulir Generator NIP (Expandable) */}
            {isOpen && (
                <div style={{
                    padding: '1rem',
                    background: '#ffffff',
                    border: '1px solid #93c5fd',
                    borderTop: 'none',
                    borderRadius: '0 0 0.6rem 0.6rem',
                }}>
                    {/* Peringatan Anti-Duplikat jika judul sudah pernah punya NIP di riwayat */}
                    {duplicateInHistory && !existingNip && (
                        <div style={{
                            background: '#fffbeb',
                            border: '1px solid #fcd34d',
                            borderRadius: '8px',
                            padding: '0.65rem 0.85rem',
                            marginBottom: '0.85rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.75rem',
                            flexWrap: 'wrap',
                            fontSize: '0.78rem',
                            color: '#92400e',
                        }}>
                            <div>
                                <strong>⚠️ NIP untuk judul ini sudah pernah digenerate:</strong>{' '}
                                <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{duplicateInHistory.visualFormat || duplicateInHistory.visual}</span>
                            </div>
                            <button
                                type="button"
                                onClick={handleUseExistingHistoryNip}
                                className="btn btn-primary btn-sm"
                                style={{ fontSize: '0.73rem', padding: '0.3rem 0.7rem', background: '#d97706', borderColor: '#d97706' }}
                            >
                                Gunakan NIP Ini (Anti-Duplikat)
                            </button>
                        </div>
                    )}

                    {wilayahSourceInfo && (
                        <div style={{
                            background: '#ecfdf5',
                            border: '1px solid #a7f3d0',
                            color: '#065f46',
                            borderRadius: '6px',
                            padding: '0.45rem 0.75rem',
                            fontSize: '0.74rem',
                            marginBottom: '0.85rem',
                            fontWeight: 600,
                        }}>
                            ✓ {wilayahSourceInfo}
                        </div>
                    )}

                    {errorMsg && (
                        <div style={{
                            background: '#fef2f2',
                            border: '1px solid #fecaca',
                            color: '#b91c1c',
                            borderRadius: '6px',
                            padding: '0.5rem 0.75rem',
                            fontSize: '0.76rem',
                            marginBottom: '0.85rem',
                        }}>
                            {errorMsg}
                        </div>
                    )}

                    <form onSubmit={handleGenerate} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                        {/* Judul Buku (auto-fill dari nama proyek) */}
                        <div>
                            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '0.25rem', color: '#334155' }}>
                                Judul Buku (Otomatis dari Nama Proyek) *
                            </label>
                            <input
                                type="text"
                                value={title}
                                onChange={e => setTitle(e.target.value)}
                                required
                                style={{ width: '100%', padding: '0.45rem 0.7rem', fontSize: '0.82rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#f8fafc' }}
                            />
                        </div>

                        {/* Baris 1: DDC + Tanggal */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                            <div ref={ddcRef} style={{ position: 'relative' }}>
                                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '0.25rem', color: '#334155' }}>
                                    Kode Klasifikasi DDC *
                                </label>
                                <input
                                    type="text"
                                    value={showDdcDropdown ? ddcSearch : (selectedDDC ? `${selectedDDC.code} — ${selectedDDC.label}` : ddcSearch)}
                                    onFocus={() => { setShowDdcDropdown(true); setDdcSearch('') }}
                                    onChange={e => { setDdcSearch(e.target.value); setShowDdcDropdown(true) }}
                                    placeholder="Cari kode/subjek DDC (misal: 020, 813)..."
                                    style={{ width: '100%', padding: '0.45rem 0.7rem', fontSize: '0.82rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                />
                                {showDdcDropdown && (
                                    <div style={{
                                        position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 30,
                                        maxHeight: '180px', overflowY: 'auto', background: '#ffffff',
                                        border: '1px solid #cbd5e1', borderRadius: '6px', boxShadow: '0 8px 20px rgba(0,0,0,0.12)', marginTop: '2px'
                                    }}>
                                        {filteredDDC.slice(0, 40).map(d => (
                                            <button
                                                key={d.code}
                                                type="button"
                                                onClick={() => { setDdcCode(d.code); setDdcSearch(`${d.code} — ${d.label}`); setShowDdcDropdown(false) }}
                                                style={{
                                                    width: '100%', textAlign: 'left', padding: '0.4rem 0.65rem',
                                                    border: 'none', borderBottom: '1px solid #f1f5f9',
                                                    background: ddcCode === d.code ? '#eff6ff' : '#ffffff',
                                                    cursor: 'pointer', fontSize: '0.78rem'
                                                }}
                                            >
                                                <strong>{d.code}</strong> — {d.label}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div>
                                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '0.25rem', color: '#334155' }}>
                                    Tanggal Terbit / Registrasi *
                                </label>
                                <input
                                    type="date"
                                    value={selectedDate}
                                    onChange={e => setSelectedDate(e.target.value)}
                                    required
                                    style={{ width: '100%', padding: '0.45rem 0.7rem', fontSize: '0.82rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                />
                            </div>
                        </div>

                        {/* Baris 2: Sumber Kegiatan + Format Buku */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '0.25rem', color: '#334155' }}>
                                    Sumber Kegiatan *
                                </label>
                                <select
                                    value={sumber}
                                    onChange={e => setSumber(e.target.value)}
                                    required
                                    style={{ width: '100%', padding: '0.45rem 0.7rem', fontSize: '0.82rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#ffffff' }}
                                >
                                    <option value="">-- Pilih Sumber --</option>
                                    {SOURCE_KEGIATAN.map(s => (
                                        <option key={s.code} value={s.code}>{s.code} — {s.label}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '0.25rem', color: '#334155' }}>
                                    Format Buku *
                                </label>
                                <select
                                    value={format}
                                    onChange={e => setFormat(e.target.value)}
                                    required
                                    style={{ width: '100%', padding: '0.45rem 0.7rem', fontSize: '0.82rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#ffffff' }}
                                >
                                    <option value="">-- Pilih Format --</option>
                                    {FORMAT_BUKU.map(f => (
                                        <option key={f.code} value={f.code}>{f.code} — {f.label}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* Baris 3: Asal Provinsi + Kota/Kabupaten (Prefill dari Profil Penulis) */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '0.25rem', color: '#334155' }}>
                                    Asal Provinsi {loadingRegion ? '(Memuat...)' : '*'}
                                </label>
                                <select
                                    value={provinsi}
                                    onChange={e => { setProvinsi(e.target.value); setKabupaten('') }}
                                    required
                                    style={{ width: '100%', padding: '0.45rem 0.7rem', fontSize: '0.82rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#ffffff' }}
                                >
                                    <option value="">-- Pilih Provinsi --</option>
                                    {PROVINSI.map(p => (
                                        <option key={p.code} value={p.code}>{p.code} — {p.label}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, marginBottom: '0.25rem', color: '#334155' }}>
                                    Asal Kota / Kabupaten *
                                </label>
                                <select
                                    value={kabupaten}
                                    onChange={e => setKabupaten(e.target.value)}
                                    required
                                    disabled={!provinsi}
                                    style={{ width: '100%', padding: '0.45rem 0.7rem', fontSize: '0.82rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: !provinsi ? '#f1f5f9' : '#ffffff' }}
                                >
                                    <option value="">{provinsi ? '-- Pilih Kota/Kabupaten --' : '-- Pilih Provinsi Dulu --'}</option>
                                    {kabOptions.map(k => (
                                        <option key={k.code} value={k.code}>{k.code} — {k.label}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
                            <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() => setIsOpen(false)}
                                style={{ fontSize: '0.76rem' }}
                            >
                                Tutup
                            </button>
                            <button
                                type="submit"
                                disabled={isGenerating || disabled}
                                className="btn btn-primary btn-sm"
                                style={{ fontSize: '0.76rem', background: '#1c51a1', borderColor: '#1c51a1' }}
                            >
                                {isGenerating ? 'Memproses NIP...' : '⚡ Generate & Terapkan Otomatis'}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    )
}
