import { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../../context/AppContext'
import { useDialog } from '../../../context/DialogContext'
import { api } from '../../../services/api'
import { SOURCE_KEGIATAN, FORMAT_BUKU } from '../../../data/ddc'
import { PROVINSI, KABUPATEN } from '../../../data/wilayah'
import { utils, writeFile } from 'xlsx'
import JsBarcode from 'jsbarcode'
import PopupModal from '../../../components/PopupModal'

export default function NIPGenerator() {
    const { ddcList } = useApp()
    const { showConfirm, showToast } = useDialog()
    // Only show active DDC codes in the generator dropdown
    const ACTIVE_DDC = ddcList.filter(d => d.active)
    const [ddcCode, setDdcCode] = useState('')
    const [ddcSearch, setDdcSearch] = useState('')
    const [showDdcDropdown, setShowDdcDropdown] = useState(false)
    const [selectedDate, setSelectedDate] = useState('')
    const [sumber, setSumber] = useState('')
    const [format, setFormat] = useState('')
    const [provinsi, setProvinsi] = useState('')
    const [kabupaten, setKabupaten] = useState('')
    const [title, setTitle] = useState('')
    const [generatedNip, setGeneratedNip] = useState(null)
    const [nipHistory, setNipHistory] = useState([])
    const [isGenerating, setIsGenerating] = useState(false)
    const [copied, setCopied] = useState(false)
    const [showSuccess, setShowSuccess] = useState(false)
    const [showAllHistory, setShowAllHistory] = useState(false)
    const [popupMessage, setPopupMessage] = useState(null)
    const [historySearch, setHistorySearch] = useState('')

    const barcodeRef = useRef(null)
    const ddcRef = useRef(null)
    const provinsiRef = useRef(null)
    const kabupatenRef = useRef(null)

    // Searchable wilayah state
    const [provinsiSearch, setProvinsiSearch] = useState('')
    const [showProvinsiDropdown, setShowProvinsiDropdown] = useState(false)
    const [kabupatenSearch, setKabupatenSearch] = useState('')
    const [showKabupatenDropdown, setShowKabupatenDropdown] = useState(false)

    const selectedProvinsi = PROVINSI.find(p => p.code === provinsi)
    const selectedKabupaten = (KABUPATEN[provinsi] || []).find(k => k.code === kabupaten)

    const filteredProvinsi = PROVINSI.filter(p => {
        const term = provinsiSearch.toLowerCase()
        return p.code.includes(term) || p.label.toLowerCase().includes(term)
    })

    const filteredKabupaten = (KABUPATEN[provinsi] || []).filter(k => {
        const term = kabupatenSearch.toLowerCase()
        return k.code.includes(term) || k.label.toLowerCase().includes(term)
    })

    // Load history
    useEffect(() => {
        api.nip.getHistory()
            .then(data => setNipHistory(data.map(item => ({
                ...item,
                // Enrich ddcLabel dari local list jika API tidak mengembalikannya
                ddcLabel: item.ddcLabel || ddcList.find(d => d.code === item.ddcCode)?.label || ''
            }))))
            .catch(err => console.error('Failed to load history', err))
    }, [ddcList])

    // Close dropdowns on outside click
    useEffect(() => {
        function handleClick(e) {
            if (ddcRef.current && !ddcRef.current.contains(e.target)) setShowDdcDropdown(false)
            if (provinsiRef.current && !provinsiRef.current.contains(e.target)) setShowProvinsiDropdown(false)
            if (kabupatenRef.current && !kabupatenRef.current.contains(e.target)) setShowKabupatenDropdown(false)
        }
        document.addEventListener('mousedown', handleClick)
        return () => document.removeEventListener('mousedown', handleClick)
    }, [])

    // Generate barcode when NIP changes
    useEffect(() => {
        if (generatedNip && barcodeRef.current) {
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
            } catch (e) {
                console.log('Barcode error:', e)
            }
        }
    }, [generatedNip])

    const filteredDDC = ACTIVE_DDC.filter(d => {
        const term = ddcSearch.toLowerCase()
        return d.code.includes(term) || d.label.toLowerCase().includes(term)
    })

    const selectedDDC = ACTIVE_DDC.find(d => d.code === ddcCode)

    const filteredHistory = historySearch.trim()
        ? nipHistory.filter(nip => {
            const term = historySearch.toLowerCase()
            return (
                (nip.title || '').toLowerCase().includes(term) ||
                (nip.visualFormat || nip.visual || '').toLowerCase().includes(term) ||
                (nip.ddcCode || '').toLowerCase().includes(term) ||
                (nip.ddcLabel || '').toLowerCase().includes(term)
            )
        })
        : nipHistory

    const handleGenerate = async (e) => {
        e.preventDefault()
        if (!ddcCode || !selectedDate || !sumber || !format || !provinsi || !kabupaten || !title) {
            setPopupMessage({ type: 'error', text: 'Mohon lengkapi semua field termasuk Asal Provinsi dan Kota/Kabupaten!' })
            return
        }
        const wilayahCode = `${provinsi}${kabupaten}`
        setIsGenerating(true)
        try {
            const record = await api.nip.generate({ ddcCode, date: selectedDate, sourceCode: sumber, formatCode: format, wilayahCode, title })
            const result = {
                id: record.id,
                visual: record.visualFormat,
                barcode: record.barcode,
                title: record.title,
                ddcCode: record.ddcCode,
                ddcLabel: record.ddcLabel || selectedDDC?.label || '',
                yearMonth: record.yearMonth,
                formattedDate: record.formattedDate,
                sumber: record.sourceCode,
                nomorUrut: record.serialNumber?.toString().padStart(3, '0'),
                format: record.formatCode,
                wilayahCode: record.wilayahCode || wilayahCode,
                provinsiLabel: PROVINSI.find(p => p.code === provinsi)?.label || provinsi,
                kabupatenLabel: (KABUPATEN[provinsi] || []).find(k => k.code === kabupaten)?.label || kabupaten,
                createdAt: record.createdAt || new Date().toISOString(),
            }
            setGeneratedNip(result)
            setNipHistory(prev => [result, ...prev])
            // Reset semua isian form
            setTitle('')
            setDdcCode('')
            setDdcSearch('')
            setSelectedDate('')
            setSumber('')
            setFormat('')
            setProvinsi('')
            setKabupaten('')
            setProvinsiSearch('')
            setKabupatenSearch('')
            // Tampilkan popup sukses
            setShowSuccess(true)
            setTimeout(() => setShowSuccess(false), 4000)
        } catch (e) {
            console.error('NIP generate error:', e)
            setPopupMessage({ type: 'error', text: 'Gagal generate NIP: ' + (e.message || 'Unknown error') })
        }
        setIsGenerating(false)
    }

    const handleExport = () => {
        if (nipHistory.length === 0) {
            setPopupMessage({ type: 'error', text: 'Tidak ada data untuk diekspor' })
            return
        }
        const SUMBER_MAP = { '0': 'Umum', '1': 'Inkubator', '2': 'DAK' }
        const FORMAT_MAP = { '1': 'Cetak', '2': 'Digital', '3': 'Keduanya' }
        const data = nipHistory.map((item, idx) => {
            const provCode = item.wilayahCode?.slice(0, 2) || ''
            const kabCode = item.wilayahCode?.slice(2, 4) || ''
            const provLabel = PROVINSI.find(p => p.code === provCode)?.label || provCode || '-'
            const kabLabel = (KABUPATEN[provCode] || []).find(k => k.code === kabCode)?.label || kabCode || '-'
            // handle both API field names (sourceCode/formatCode) and in-session names (sumber/format)
            const sumberCode = item.sourceCode ?? item.sumber ?? ''
            const formatCode = item.formatCode ?? item.format ?? ''
            const sumberLabel = SUMBER_MAP[String(sumberCode)] || sumberCode || '-'
            const formatLabel = FORMAT_MAP[String(formatCode)] || formatCode || '-'
            return {
                No: idx + 1,
                'Judul Buku': item.title || '-',
                'NIP (Visual)': item.visualFormat || item.visual,
                'NIP (Barcode)': item.barcode,
                'Kode DDC': item.ddcCode,
                'Label DDC': item.ddcLabel || '-',
                'Tanggal Terbit': item.formattedDate || item.yearMonth,
                'Sumber Kegiatan': `${sumberCode} - ${sumberLabel}`,
                'Format Buku': `${formatCode} - ${formatLabel}`,
                'Kode Wilayah': item.wilayahCode || '-',
                'Provinsi': provLabel,
                'Kota/Kabupaten': kabLabel,
                'Nomor Urut': item.serialNumber?.toString().padStart(3, '0') || item.nomorUrut || '-',
                'Dibuat Pada': item.createdAt ? new Date(item.createdAt).toLocaleString('id-ID') : '-',
            }
        })
        const ws = utils.json_to_sheet(data)
        const wb = utils.book_new()
        utils.book_append_sheet(wb, ws, 'Riwayat NIP')
        writeFile(wb, `Riwayat_NIP_${new Date().toISOString().split('T')[0]}.xlsx`)
    }

    const copyToClipboard = (text) => {
        navigator.clipboard.writeText(text)
            .then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) })
            .catch(() => {
                const el = document.createElement('textarea')
                el.value = text
                document.body.appendChild(el)
                el.select()
                document.execCommand('copy')
                document.body.removeChild(el)
                setCopied(true)
                setTimeout(() => setCopied(false), 2000)
            })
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
            const gapAfterLabel = 1.5 * scale // mepet di atas barcode
            const gapAfterBarcode = 3.5 * scale // mepet di bawah barcode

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
            const ddcText = `${generatedNip.ddcCode}${generatedNip.ddcLabel ? ' — ' + generatedNip.ddcLabel : ''}`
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

    const handleDeleteNip = async (id, idx) => {
        const ok = await showConfirm({
            title: 'Hapus NIP',
            message: 'Hapus NIP ini dari riwayat? Nomor urut tidak akan terpengaruh.',
            type: 'danger',
            confirmText: 'Ya, Hapus'
        })
        if (!ok) return
        try {
            await api.nip.deleteOne(id)
            setNipHistory(prev => prev.filter((_, i) => i !== idx))
            showToast({ message: 'NIP berhasil dihapus dari riwayat.', type: 'info' })
        } catch (e) {
            setPopupMessage({ type: 'error', text: 'Gagal menghapus NIP: ' + e.message })
        }
    }

    const handleResetNip = async () => {
        const ok = await showConfirm({
            title: 'Reset Nomor Urut NIP',
            message: 'Reset nomor urut NIP? Seluruh riwayat akan dihapus dan nomor urut berikutnya akan dimulai dari 001.',
            type: 'danger',
            confirmText: 'Ya, Reset Nomor Urut'
        })
        if (!ok) return
        try {
            await api.nip.reset()
            setNipHistory([])
            setGeneratedNip(null)
            showToast({ message: 'Nomor urut NIP berhasil di-reset.', type: 'success' })
        } catch (e) {
            setPopupMessage({ type: 'error', text: 'Gagal reset NIP: ' + e.message })
        }
    }

    const handleSelectFromHistory = (nip) => {
        const provCode = nip.wilayahCode?.slice(0, 2) || ''
        const kabCode = nip.wilayahCode?.slice(2, 4) || ''
        // Fallback: lookup label DDC dari list lokal jika tidak ada di data history
        const resolvedDdcLabel = nip.ddcLabel || ddcList.find(d => d.code === nip.ddcCode)?.label || ''
        setGeneratedNip({
            visual: nip.visualFormat || nip.visual,
            barcode: nip.barcode,
            title: nip.title,
            ddcCode: nip.ddcCode,
            ddcLabel: resolvedDdcLabel,
            yearMonth: nip.yearMonth,
            formattedDate: nip.formattedDate,
            sumber: nip.sourceCode ?? nip.sumber,
            nomorUrut: nip.serialNumber?.toString().padStart(3, '0') || nip.nomorUrut,
            format: nip.formatCode ?? nip.format,
            wilayahCode: nip.wilayahCode,
            provinsiLabel: PROVINSI.find(p => p.code === provCode)?.label || provCode,
            kabupatenLabel: (KABUPATEN[provCode] || []).find(k => k.code === kabCode)?.label || kabCode,
            createdAt: nip.createdAt,
        })
        window.scrollTo({ top: 0, behavior: 'smooth' })
    }

    const handleEditFromHistory = (nip) => {
        // Ambil kode dari wilayah
        const provCode = nip.wilayahCode?.slice(0, 2) || ''
        const kabCode = nip.wilayahCode?.slice(2, 4) || ''
        // Ubah yearMonth (YYYYMM) atau formattedDate (DD/MM/YYYY) ke YYYY-MM-DD untuk input date
        let dateVal = ''
        if (nip.formattedDate) {
            const [d, m, y] = nip.formattedDate.split('/')
            if (y && m && d) dateVal = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
        } else if (nip.yearMonth && nip.yearMonth.length >= 6) {
            dateVal = `${nip.yearMonth.slice(0, 4)}-${nip.yearMonth.slice(4, 6)}-01`
        }
        // Prefill semua field form
        setTitle(nip.title || '')
        setDdcCode(nip.ddcCode || '')
        setDdcSearch('')
        setSelectedDate(dateVal)
        setSumber(String(nip.sourceCode ?? nip.sumber ?? ''))
        setFormat(String(nip.formatCode ?? nip.format ?? ''))
        setProvinsi(provCode)
        setKabupaten(kabCode)
        setProvinsiSearch('')
        setKabupatenSearch('')
        // Scroll ke form
        window.scrollTo({ top: 0, behavior: 'smooth' })
    }

    // NIP structure breakdown segments
    const nipParts = generatedNip ? [
        { code: generatedNip.ddcCode, desc: 'Kode DDC (3 digit)' },
        { code: generatedNip.yearMonth, desc: 'Tahun & Bulan Terbit (YYYYMM)' },
        { code: generatedNip.sumber || '—', desc: 'Sumber Kegiatan (1 digit)' },
        { code: generatedNip.format || '—', desc: 'Format Buku (1 digit)' },
        { code: generatedNip.wilayahCode || '——', desc: `Kode Wilayah - ${generatedNip.provinsiLabel || '?'} / ${generatedNip.kabupatenLabel || '?'}` },
        { code: generatedNip.nomorUrut, desc: 'Nomor Urut (3 digit)' },
    ] : []

    const formatDateTime = (iso) => {
        if (!iso) return '—'
        return new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    }



    return (
        <div className="p-6 space-y-6 max-w-7xl mx-auto">
            {/* Page Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 mb-1">Riwayat NIP</h2>
                    <p className="text-sm font-medium text-slate-500">Arsip 18 digit Nomor Induk Penerbitan yang telah digenerate dari proyek terbitan</p>
                </div>
                <Link
                    to="/admin/manajemen/proyek"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold text-white bg-[#1c51a1] hover:bg-[#163d7a] transition-colors self-start sm:self-auto"
                    style={{ textDecoration: 'none' }}
                >
                    <span className="material-symbols-outlined text-[16px]">folder_open</span>
                    Buka Daftar Proyek
                </Link>
            </div>

            {/* Info Banner: Generate NIP dipusatkan di Detail Proyek */}
            <div className="bg-blue-50/80 border border-blue-200 rounded-xl px-5 py-4 flex items-start gap-3">
                <span className="material-symbols-outlined text-[#1c51a1] text-[20px] mt-0.5 shrink-0">info</span>
                <div className="text-xs text-slate-700 leading-relaxed">
                    <strong className="text-[#1e3a8a]">Pembuatan NIP kini terpusat di Detail Proyek.</strong>{' '}
                    Untuk menerbitkan nomor NIP baru, buka proyek terbitan terkait lalu pilih tahap{' '}
                    <strong className="text-slate-900">Penginputan Nomor Induk Penerbitan</strong> dan klik{' '}
                    <strong className="text-[#1c51a1]">Buka Generator NIP</strong>. Judul buku dan kode wilayah penulis akan terisi otomatis serta mencegah duplikasi NIP dalam satu judul buku.
                </div>
            </div>

            {/* History Table */}
            <div className="bg-white rounded-xl border border-slate-200/60 overflow-hidden" style={{ boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
                <div className="px-7 py-5 border-b border-slate-50 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div className="flex items-center gap-2.5">
                        <div className="w-1 h-6 bg-amber-500 rounded-full" />
                        <h3 className="text-base font-bold text-slate-900 tracking-tight flex-shrink-0">Riwayat NIP</h3>
                    </div>
                    <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
                        {/* Search Bar */}
                        <div className="w-full sm:w-64 flex items-center bg-slate-50/60 hover:bg-slate-50 focus-within:bg-white border border-slate-200 hover:border-slate-300 focus-within:border-[#0b5cd5] rounded-lg px-2.5 py-1.5 focus-within:ring-2 focus-within:ring-[#0b5cd5]/15 transition-all shadow-xs gap-2 group">
                            <svg className="text-slate-400 group-focus-within:text-[#0b5cd5] shrink-0 transition-colors pointer-events-none" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="11" cy="11" r="8" />
                                <line x1="21" y1="21" x2="16.65" y2="16.65" />
                            </svg>
                            <input
                                type="text"
                                value={historySearch}
                                onChange={e => setHistorySearch(e.target.value)}
                                placeholder="Cari NIP, judul, DDC..."
                                className="w-full bg-transparent border-none outline-none p-0 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-0 leading-normal"
                            />
                            {historySearch && (
                                <button
                                    type="button"
                                    onClick={() => setHistorySearch('')}
                                    className="p-0.5 text-slate-400 hover:text-slate-600 rounded hover:bg-slate-100 transition-colors shrink-0"
                                    title="Hapus pencarian"
                                >
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <line x1="18" y1="6" x2="6" y2="18" />
                                        <line x1="6" y1="6" x2="18" y2="18" />
                                    </svg>
                                </button>
                            )}
                        </div>
                        
                        <div className="h-6 w-px bg-slate-200 hidden sm:block"></div>

                        <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
                            <button
                                onClick={handleResetNip}
                                className="flex items-center gap-1.5 text-xs font-semibold text-rose-500 hover:text-rose-700 transition-colors"
                                title="Reset nomor urut ke 001 (hapus semua riwayat)"
                            >
                                <span className="material-symbols-outlined text-[16px]">restart_alt</span>
                                Reset Urut
                            </button>
                            <button
                                onClick={handleExport}
                                disabled={nipHistory.length === 0}
                                className="flex items-center gap-1.5 text-xs font-semibold text-[#1c51a1] hover:text-[#163d7a] transition-colors disabled:opacity-40"
                            >
                                <span className="material-symbols-outlined text-[16px]">download</span>
                                Unduh Excel
                            </button>
                        </div>
                    </div>
                </div>

                {filteredHistory.length === 0 ? (
                    <div className="px-7 py-10 text-center text-sm text-slate-400">
                        {historySearch ? 'Tidak ada riwayat yang cocok dengan pencarian' : 'Belum ada riwayat NIP yang digenerate'}
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead>
                                <tr className="text-[11px] font-bold text-slate-500 uppercase tracking-widest bg-slate-50/50">
                                    <th className="px-7 py-4">Judul Buku</th>
                                    <th className="px-6 py-4">NIP</th>
                                    <th className="px-6 py-4">DDC</th>
                                    <th className="px-6 py-4">Tanggal</th>
                                    <th className="px-6 py-4 text-center">Aksi</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50">
                                {(showAllHistory ? filteredHistory : filteredHistory.slice(0, 10)).map((nip, idx) => (
                                    <tr
                                        key={idx}
                                        onClick={() => handleSelectFromHistory(nip)}
                                        className="hover:bg-[#eef4fc]/60 transition-colors cursor-pointer group"
                                        title="Klik untuk melihat & mengunduh barcode PNG"
                                    >
                                        <td className="px-7 py-4">
                                            <span className="font-semibold text-slate-900 text-sm line-clamp-1 group-hover:text-[#163d7a] transition-colors">{nip.title || '—'}</span>
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className="font-mono text-[#1c51a1] font-medium text-xs tracking-tight">
                                                {nip.visualFormat || nip.visual}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className="font-mono text-[11px] bg-[#eef4fc] text-[#163d7a] px-2 py-1 rounded font-bold">{nip.ddcCode}</span>
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className="font-mono text-[11px] text-slate-400">
                                                {nip.createdAt ? formatDateTime(nip.createdAt) : (nip.formattedDate || nip.yearMonth || '—')}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 text-center" onClick={e => e.stopPropagation()}>
                                            <div className="flex items-center justify-center gap-1">
                                                <button
                                                    onClick={() => handleSelectFromHistory(nip)}
                                                    className="p-1.5 text-slate-400 hover:text-[#1c51a1] transition-colors rounded-lg hover:bg-[#eef4fc]"
                                                    title="Lihat & unduh barcode PNG"
                                                >
                                                    <span className="material-symbols-outlined text-[18px]">qr_code_2</span>
                                                </button>
                                                <button
                                                    onClick={() => copyToClipboard(nip.visualFormat || nip.visual || nip.barcode)}
                                                    className="p-1.5 text-slate-400 hover:text-[#1c51a1] transition-colors rounded-lg hover:bg-[#eef4fc]"
                                                    title="Salin nomor NIP"
                                                >
                                                    <span className="material-symbols-outlined text-[18px]">content_copy</span>
                                                </button>
                                                <button
                                                    onClick={() => handleDeleteNip(nip.id, idx)}
                                                    className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors rounded-lg hover:bg-rose-50"
                                                    title="Hapus NIP ini"
                                                >
                                                    <span className="material-symbols-outlined text-[18px]">delete</span>
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                {filteredHistory.length > 10 && (
                    <div className="px-7 py-4 border-t border-slate-100 flex justify-center bg-slate-50/30">
                        <button
                            onClick={() => setShowAllHistory(!showAllHistory)}
                            className="flex items-center gap-1.5 text-xs font-bold text-[#1c51a1] hover:text-[#163d7a] transition-all bg-white hover:bg-[#eef4fc] px-4.5 py-2 rounded-full border border-slate-200/80 shadow-sm"
                        >
                            <span className="material-symbols-outlined text-[18px]">
                                {showAllHistory ? 'keyboard_arrow_up' : 'keyboard_arrow_down'}
                            </span>
                            {showAllHistory ? 'Tampilkan Lebih Sedikit' : `Lihat Semua (${filteredHistory.length} Riwayat)`}
                        </button>
                    </div>
                )}
            </div>

            {/* Modal Pratinjau & Unduh Barcode saat baris Riwayat NIP diklik */}
            {generatedNip && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4"
                    style={{ background: 'rgba(15, 23, 42, 0.5)' }}
                    onClick={() => setGeneratedNip(null)}
                >
                    <div
                        className="bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 max-w-md w-full space-y-4"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <div className="text-[11px] font-bold text-[#1c51a1] uppercase tracking-wider">Pratinjau Barcode NIP</div>
                                <h4 className="text-base font-bold text-slate-900 mt-0.5">{generatedNip.title || '—'}</h4>
                            </div>
                            <button
                                type="button"
                                onClick={() => setGeneratedNip(null)}
                                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                                title="Tutup"
                            >
                                <span className="material-symbols-outlined text-[20px]">close</span>
                            </button>
                        </div>

                        <div className="bg-white rounded-xl p-4 border border-slate-200 flex flex-col items-center text-center">
                            <div className="text-xs font-bold text-slate-900 mb-1.5">
                                {generatedNip.ddcCode}{generatedNip.ddcLabel ? ` — ${generatedNip.ddcLabel}` : ''}
                            </div>
                            <svg ref={barcodeRef} className="max-w-full" />
                            <div className="font-mono text-xs font-bold text-slate-800 tracking-widest mt-1.5">
                                {generatedNip.visual}
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 pt-1">
                            <button
                                type="button"
                                onClick={() => copyToClipboard(generatedNip.visual)}
                                className="py-2.5 px-3 rounded-lg bg-[#eef4fc] text-[#1c51a1] hover:bg-[#dce8f8] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                            >
                                <span className="material-symbols-outlined text-[16px]">content_copy</span>
                                Salin NIP
                            </button>
                            <button
                                type="button"
                                onClick={handleDownloadBarcode}
                                className="py-2.5 px-3 rounded-lg bg-[#1c51a1] text-white hover:bg-[#163d7a] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                            >
                                <span className="material-symbols-outlined text-[16px]">download</span>
                                Unduh Barcode PNG
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Copy toast */}
            {copied && (
                <div className="fixed bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-2 px-5 py-3 bg-slate-900 text-white text-sm font-medium rounded-full shadow-xl z-50 animate-pulse">
                    <span className="material-symbols-outlined text-[16px] text-emerald-400">check_circle</span>
                    Tersalin ke clipboard!
                </div>
            )}

            {/* NIP Success popup */}
            {showSuccess && generatedNip && (
                <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.25)' }}>
                    <div
                        className="bg-white rounded-2xl shadow-2xl border border-emerald-100 px-8 py-7 flex flex-col items-center gap-3 max-w-sm w-full mx-4"
                        style={{ animation: 'fadeInScale 0.3s ease-out' }}
                    >
                        <div className="w-14 h-14 bg-emerald-50 rounded-full flex items-center justify-center">
                            <span className="material-symbols-outlined text-4xl text-emerald-500">task_alt</span>
                        </div>
                        <p className="text-base font-bold text-slate-800">NIP Berhasil Digenerate!</p>
                        <p className="text-xs text-slate-500 text-center font-medium">{generatedNip.title}</p>
                        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-5 py-3 text-center w-full">
                            <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest mb-1">Nomor Induk Penerbitan</p>
                            <span className="font-mono text-sm font-bold text-emerald-700 tracking-wider break-all">
                                {generatedNip.visual}
                            </span>
                        </div>
                        <p className="text-[11px] text-slate-400">Hasil tersimpan di Riwayat NIP</p>
                        <button
                            onClick={() => setShowSuccess(false)}
                            className="text-xs font-semibold text-slate-400 hover:text-slate-700 transition-colors"
                        >
                            Tutup
                        </button>
                    </div>
                </div>
            )}

            <style>{`
                @keyframes fadeInScale {
                    from { opacity: 0; transform: scale(0.88); }
                    to   { opacity: 1; transform: scale(1); }
                }
            `}</style>
            
            <PopupModal
                isOpen={!!popupMessage}
                type={popupMessage?.type}
                message={popupMessage?.text}
                onClose={() => setPopupMessage(null)}
            />
        </div>
    )
}
