import jsPDF from 'jspdf';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

/**
 * Sanitasi karakter non-WinAnsi agar pdf-lib StandardFonts tidak gagal encode.
 */
function sanitizeWinAnsi(str) {
  if (!str) return '';
  return String(str)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function triggerBlobDownload(bytes, fileName) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Muat gambar dari URL dan konversi ke PNG dataURL lewat canvas agar
 * JPG / WEBP / PNG semua kompatibel 100% dengan jsPDF.
 */
function loadImageAsPngDataUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width || 1754;
        canvas.height = img.naturalHeight || img.height || 1240;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      } catch (err) {
        // Fallback jika canvas tainted
        resolve(img);
      }
    };
    img.onerror = reject;
    img.src = url;
  });
}

/**
 * Generate dan unduh Sertifikat Kehadiran dalam format PDF.
 * Mendukung:
 * 1. Template kustom berformat PDF (mempertahankan vektor asli via pdf-lib)
 * 2. Template kustom berformat gambar (PNG, JPG, WEBP via jsPDF)
 * 3. Format standar resmi Perpusnas Press jika tidak ada template kustom
 */
export async function generateAndDownloadCertificatePDF({
  templateUrl,
  recipientName = 'Peserta Terdaftar',
  institution = '',
  certNumber = `SIPENA/CERT/${new Date().getFullYear()}/XI/0001`,
  eventTitle = 'Kegiatan SiPena',
  eventDateStr = '',
  eventTimeStr = '',
  namePosY = 96,
  certFontSize = 24,
  certFontFamily = 'helvetica',
}) {
  const safeNamePosY = Number(namePosY) || 96;
  const safeFontSize = Number(certFontSize) || 24;
  const rawFont = String(certFontFamily || 'helvetica').toLowerCase();
  const validFont = ['helvetica', 'times', 'courier'].includes(rawFont) ? rawFont : 'helvetica';
  const fileName = `Sertifikat_${String(eventTitle || 'Kegiatan').replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;

  const cleanTemplateUrl = templateUrl ? String(templateUrl).trim() : '';
  const isPdfTemplate = cleanTemplateUrl.toLowerCase().split('?')[0].endsWith('.pdf');

  // ── 1. TEMPLATE KUSTOM BERFORMAT PDF (pdf-lib) ──
  if (cleanTemplateUrl && isPdfTemplate) {
    try {
      const response = await fetch(cleanTemplateUrl, { credentials: 'include' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} saat memuat template PDF`);
      }
      const existingPdfBytes = await response.arrayBuffer();
      const pdfDoc = await PDFDocument.load(existingPdfBytes);
      const pages = pdfDoc.getPages();
      if (!pages || pages.length === 0) {
        throw new Error('Berkas template PDF tidak memiliki halaman');
      }

      const page = pages[0];
      const { width: pageWidth, height: pageHeight } = page.getSize();

      // Pilih StandardFont yang sesuai
      let boldFontKey = StandardFonts.HelveticaBold;
      let italicFontKey = StandardFonts.HelveticaOblique;
      let regularFontKey = StandardFonts.Helvetica;

      if (validFont === 'times') {
        boldFontKey = StandardFonts.TimesRomanBold;
        italicFontKey = StandardFonts.TimesRomanItalic;
        regularFontKey = StandardFonts.TimesRoman;
      } else if (validFont === 'courier') {
        boldFontKey = StandardFonts.CourierBold;
        italicFontKey = StandardFonts.CourierOblique;
        regularFontKey = StandardFonts.Courier;
      }

      const boldFont = await pdfDoc.embedFont(boldFontKey);
      const italicFont = await pdfDoc.embedFont(italicFontKey);
      const regularFont = await pdfDoc.embedFont(regularFontKey);

      // Skala proporsional terhadap A4 Landscape (297 x 210 mm = 841.89 x 595.28 pt)
      const scaleY = pageHeight / 210;
      const fontScale = pageHeight / 595.28;

      // Nama Peserta (posisi Y dari atas dalam mm -> koordinat PDF bottom-up)
      const safeName = sanitizeWinAnsi(recipientName);
      const scaledNameSize = Math.max(10, safeFontSize * fontScale);
      const nameTextWidth = boldFont.widthOfTextAtSize(safeName, scaledNameSize);
      const nameX = Math.max(20, (pageWidth - nameTextWidth) / 2);
      const nameY = pageHeight - (safeNamePosY * scaleY);

      page.drawText(safeName, {
        x: nameX,
        y: nameY,
        size: scaledNameSize,
        font: boldFont,
        color: rgb(30 / 255, 58 / 255, 138 / 255),
      });

      // Instansi jika tersedia
      if (institution && String(institution).trim()) {
        const safeInst = sanitizeWinAnsi(institution.trim());
        const instSize = Math.max(9, Math.round(safeFontSize * 0.45) * fontScale);
        const instWidth = italicFont.widthOfTextAtSize(safeInst, instSize);
        const instX = Math.max(20, (pageWidth - instWidth) / 2);
        const instY = nameY - (safeFontSize * 0.35 * scaleY) - (instSize * 0.3);

        page.drawText(safeInst, {
          x: instX,
          y: instY,
          size: instSize,
          font: italicFont,
          color: rgb(71 / 255, 85 / 255, 105 / 255),
        });
      }

      // Nomor Registrasi Sertifikat (di posisi guideline Y = 62 mm)
      const safeCertNumText = sanitizeWinAnsi(`Nomor Registrasi: ${certNumber}`);
      const regSize = Math.max(8, 9.5 * fontScale);
      const regWidth = regularFont.widthOfTextAtSize(safeCertNumText, regSize);
      const regX = Math.max(20, (pageWidth - regWidth) / 2);
      const regY = pageHeight - (62 * scaleY);

      page.drawText(safeCertNumText, {
        x: regX,
        y: regY,
        size: regSize,
        font: regularFont,
        color: rgb(71 / 255, 85 / 255, 105 / 255),
      });

      const modifiedPdfBytes = await pdfDoc.save();
      triggerBlobDownload(modifiedPdfBytes, fileName);
      return;
    } catch (pdfErr) {
      console.warn('Gagal memproses template PDF kustom, fallback ke standar:', pdfErr);
    }
  }

  // ── 2. TEMPLATE GAMBAR KUSTOM ATAU FORMAT STANDAR (jsPDF) ──
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const width = 297;
  const height = 210;

  let hasCustomImageTemplate = false;
  if (cleanTemplateUrl && !isPdfTemplate) {
    try {
      const imgData = await loadImageAsPngDataUrl(cleanTemplateUrl);
      doc.addImage(imgData, 'PNG', 0, 0, width, height);
      hasCustomImageTemplate = true;
    } catch (imgErr) {
      console.warn('Template sertifikat kustom tidak dapat dimuat sebagai gambar, menggunakan format standar:', imgErr);
    }
  }

  if (!hasCustomImageTemplate) {
    // Background
    doc.setFillColor(250, 250, 252);
    doc.rect(0, 0, width, height, 'F');

    // Bingkai ganda elegan (Biru Perpusnas & Emas)
    doc.setDrawColor(30, 58, 138);
    doc.setLineWidth(2.5);
    doc.rect(10, 10, width - 20, height - 20);

    doc.setDrawColor(202, 138, 4);
    doc.setLineWidth(0.8);
    doc.rect(14, 14, width - 28, height - 28);

    // Header Lembaga
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 58, 138);
    doc.text('PERPUSNAS PRESS • PERPUSTAKAAN NASIONAL REPUBLIK INDONESIA', 148.5, 30, { align: 'center' });

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text('Sistem Informasi & Pengelolaan Penerbitan Buku SiPena', 148.5, 36, { align: 'center' });

    // Judul Sertifikat
    doc.setFontSize(26);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('SERTIFIKAT KEHADIRAN', 148.5, 54, { align: 'center' });

    // Nomor Registrasi
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`Nomor Registrasi: ${certNumber}`, 148.5, 62, { align: 'center' });

    // Diberikan kepada
    doc.setFontSize(12);
    doc.setTextColor(100, 116, 139);
    doc.text('Diberikan dengan hormat kepada:', 148.5, 80, { align: 'center' });

    // Keterangan Partisipasi
    doc.setFontSize(12);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Atas partisipasi aktif dan kehadirannya dalam kegiatan:', 148.5, 120, { align: 'center' });

    // Judul Kegiatan
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(eventTitle || 'Kegiatan SiPena', 148.5, 134, { align: 'center' });

    // Tanggal & Waktu
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    const scheduleLine = [eventDateStr, eventTimeStr].filter(Boolean).join(' • ');
    if (scheduleLine) {
      doc.text(`Diselenggarakan pada ${scheduleLine}`, 148.5, 144, { align: 'center' });
    }

    // Tanda Tangan
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.line(40, 168, 100, 168);
    doc.line(197, 168, 257, 168);

    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 58, 138);
    doc.text('Panitia Pelaksana', 70, 175, { align: 'center' });
    doc.text('Perpusnas Press', 227, 175, { align: 'center' });

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(148, 163, 184);
    doc.text('Dokumen ini resmi diterbitkan secara elektronik melalui Portal SiPena Perpusnas Press.', 148.5, 194, { align: 'center' });
  } else {
    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`Nomor Registrasi: ${certNumber}`, 148.5, 62, { align: 'center' });
  }

  // Nama Peserta
  doc.setFontSize(safeFontSize);
  doc.setFont(validFont, 'bold');
  doc.setTextColor(30, 58, 138);
  doc.text(recipientName, 148.5, safeNamePosY, { align: 'center' });

  // Instansi
  if (institution && String(institution).trim()) {
    doc.setFontSize(Math.max(9, Math.round(safeFontSize * 0.45)));
    doc.setFont(validFont, 'italic');
    doc.setTextColor(71, 85, 105);
    doc.text(String(institution).trim(), 148.5, safeNamePosY + (safeFontSize * 0.35), { align: 'center' });
  }

  doc.save(fileName);
}
