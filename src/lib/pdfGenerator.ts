import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import type {
  FieldOverlaySpec,
  MonitoringCutiRow,
  PdfCoordinateMap,
  PengajuanCuti,
  Pengaturan,
} from '../types/cuti';
import { formatIDDate, todayISO } from './dateUtils';
import { NAMA_BULAN_ID, STATUS_MONITORING_META, type RosterMatrixResult } from './monitoringUtils';
import { getPdfTemplate } from './templateStore';

function safeText(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/[^\x20-\x7E]/g, ' ')
    .trim();
}

function drawOverlayText(
  page: PDFPage,
  font: PDFFont,
  spec: FieldOverlaySpec | undefined,
  text: string,
  maskExisting = false
) {
  if (!spec) return;
  const clean = safeText(text);
  if (maskExisting && spec.maskWidth && spec.maskHeight) {
    page.drawRectangle({
      x: spec.x - 2,
      y: spec.y - 3,
      width: spec.maskWidth,
      height: spec.maskHeight,
      color: rgb(1, 1, 1),
    });
  }
  if (!clean) return;
  page.drawText(clean, {
    x: spec.x,
    y: spec.y,
    size: spec.size || 9,
    font,
    color: rgb(0.06, 0.09, 0.16),
  });
}

function buildSuratCutiFields(pg: PengajuanCuti, pengaturan: Pengaturan): Record<string, string> {
  const k = pg.karyawanSnapshot || {};
  const p = pg.penggantiSnapshot || {};
  const kalk = pg.kalkulasi;
  const mm = kalk?.majuMundur || 'Tepat';

  const rincianParts: string[] = [];
  if (pg.hariPeriodik > 0) rincianParts.push(`Periodik: ${pg.hariPeriodik} hr`);
  if (pg.hariTahunan > 0) rincianParts.push(`Tahunan: ${pg.hariTahunan} hr`);
  if (pg.hariIjinMelahirkan > 0) rincianParts.push(`Ijin Melahirkan: ${pg.hariIjinMelahirkan} hr`);
  if (pg.hariPerjalanan > 0) rincianParts.push(`Perjalanan: ${pg.hariPerjalanan} hr`);
  rincianParts.push(`Total: ${pg.totalHari} hari`);

  const tiketParts: string[] = [];
  if (pg.jenisTiket) tiketParts.push(pg.jenisTiket);
  if (pg.ruteTiket) tiketParts.push(`(${pg.ruteTiket})`);
  if (pg.jurusan) tiketParts.push(`Rute: ${pg.jurusan}`);
  if (pg.tanggalBerangkat) tiketParts.push(`Berangkat: ${formatIDDate(pg.tanggalBerangkat)}`);

  return {
    nomorSurat: pg.nomorSurat || '(Belum diterbitkan)',
    jobsiteCheck: 'X',
    nama: k.name || '-',
    nik: pg.nik,
    jabatan: k.jobTitle || '-',
    departemen: [k.department, k.section].filter(Boolean).join(' / ') || '-',
    poh: k.poh || '-',
    doh: formatIDDate(k.doh),
    masaKerja: kalk?.masaKerja?.label || '-',
    onSiteTerakhir: formatIDDate(kalk?.onSiteTerakhir),
    jatuhTempoPeriodik: formatIDDate(kalk?.jatuhTempoPeriodik),
    jatuhTempoTahunan: formatIDDate(kalk?.jatuhTempoTahunan),
    sisaTahunan: `${kalk?.sisaTahunanSesudah ?? 0} hari`,
    majuCheck: mm === 'Maju' ? 'X' : '',
    mundurCheck: mm === 'Mundur' ? 'X' : '',
    alasanPerubahan: pg.alasanPerubahan || '-',
    tanggalMulai: formatIDDate(pg.tanggalMulaiCuti),
    tanggalAktif: formatIDDate(pg.tanggalAktif),
    rincianHari: rincianParts.join(' | '),
    lokasiTujuan: pg.lokasiTujuan || '-',
    transportasi: `${pg.transportasi || '-'} | Rumah: ${pg.fasilitasRumah || 'Tidak'}`,
    tiketInfo: tiketParts.join('  ') || '-',
    pengganti: pg.nikPengganti
      ? `${p.name || '(NIK belum ditemukan)'} (${pg.nikPengganti})`
      : '-',
    alamatTelp: `${pg.alamatSaatCuti || '-'} | Telp: ${pg.telpSaatCuti || k.phone || '-'}`,
    tanggalPengajuan: `${pengaturan.siteName} / ${formatIDDate(pg.tanggalPengajuan)}`,
  };
}

function buildSaranaFields(pg: PengajuanCuti, pengaturan: Pengaturan): Record<string, string> {
  const k = pg.karyawanSnapshot || {};
  const emergency = [k.emergencyNama1, k.emergencyTelepon1].filter(Boolean).join(' - ') || '-';
  const b = pg.saranaBerangkat;
  const r = pg.saranaKembali;

  const legLine = (tgl: string, pukul: string, dari: string, tujuan: string) =>
    [tgl ? formatIDDate(tgl) : '', pukul, dari && tujuan ? `${dari} -> ${tujuan}` : dari || tujuan]
      .filter(Boolean)
      .join('  |  ');

  return {
    nama: k.name || '-',
    nik: pg.nik,
    poh: k.poh || '-',
    phone: pg.telpSaatCuti || k.phone || '-',
    emergency,
    department: k.department || '-',
    jabatan: k.jobTitle || '-',
    site: `${pengaturan.siteName} / ${pengaturan.jobsite}`,
    kepentingan: pg.kepentingan || `Cuti ${pg.jenisCuti.join(', ')}`,
    tanggalPengajuan: formatIDDate(pg.tanggalPengajuan),
    tiketSesuai: pg.jenisTiket === 'Sesuai POH' ? 'X' : '',
    tiketTidakSesuai: pg.jenisTiket === 'Tidak Sesuai POH' ? 'X' : '',
    tiketPinjaman: pg.jenisTiket === 'Pinjaman' ? 'X' : '',
    ruteOW: pg.ruteTiket === 'OW' ? 'X' : '',
    ruteVV: pg.ruteTiket === 'VV' ? 'X' : '',
    plafon: pg.plafonTiket || '-',
    berangkatTravel: legLine(b.travelTanggal, b.travelPukul, b.travelDari, b.travelTujuan),
    berangkatPesawat: legLine(b.pesawatTanggal, b.pesawatPukul, b.pesawatDari, b.pesawatTujuan),
    kembaliTravel: legLine(r.travelTanggal, r.travelPukul, r.travelDari, r.travelTujuan),
    kembaliPesawat: legLine(r.pesawatTanggal, r.pesawatPukul, r.pesawatDari, r.pesawatTujuan),
  };
}

function downloadBytes(bytes: Uint8Array, fileName: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Fallback resmi A4 jika template PDF asli belum diunggah */
async function buildFallbackSuratCuti(pg: PengajuanCuti, pengaturan: Pengaturan): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fields = buildSuratCutiFields(pg, pengaturan);

  const ink = rgb(0.06, 0.09, 0.16);
  const muted = rgb(0.39, 0.45, 0.55);
  const line = rgb(0.8, 0.84, 0.88);
  const blue = rgb(0.11, 0.31, 0.85);

  let y = 795;
  page.drawText('PT. KARUNIA ARMADA INDONESIA', { x: 40, y, size: 13, font: bold, color: ink });
  page.drawText(`SITE ${pengaturan.siteName}  |  JOBSITE ${pengaturan.jobsite}`, {
    x: 40,
    y: y - 15,
    size: 8.5,
    font,
    color: muted,
  });
  page.drawRectangle({ x: 40, y: y - 24, width: 515, height: 1.5, color: blue });

  y -= 48;
  page.drawText('SURAT PERMOHONAN CUTI', { x: 190, y, size: 13, font: bold, color: ink });
  page.drawText(`Nomor: ${fields.nomorSurat}`, { x: 190, y: y - 15, size: 9.5, font, color: ink });
  page.drawText(`[ X ] Jobsite ${pengaturan.jobsite}`, { x: 425, y: y - 15, size: 8.5, font: bold, color: blue });

  y -= 40;
  const drawRow = (label: string, val: string, label2?: string, val2?: string) => {
    page.drawRectangle({ x: 40, y: y - 6, width: 515, height: 22, borderColor: line, borderWidth: 0.7 });
    page.drawText(label, { x: 46, y: y + 2, size: 8, font: bold, color: muted });
    page.drawText(safeText(val), { x: 155, y: y + 2, size: 8.8, font, color: ink });
    if (label2) {
      page.drawLine({ start: { x: 315, y: y - 6 }, end: { x: 315, y: y + 16 }, thickness: 0.7, color: line });
      page.drawText(label2, { x: 321, y: y + 2, size: 8, font: bold, color: muted });
      page.drawText(safeText(val2), { x: 418, y: y + 2, size: 8.8, font, color: ink });
    }
    y -= 22;
  };

  page.drawText('I. DATA KARYAWAN', { x: 40, y: y + 2, size: 9.5, font: bold, color: blue });
  y -= 18;
  drawRow('Nama', fields.nama, 'NIK', fields.nik);
  drawRow('Jabatan', fields.jabatan, 'Dept / Section', fields.departemen);
  drawRow('Penerimaan (POH)', fields.poh, 'Tgl Masuk KAI', fields.doh);
  drawRow('Masa Kerja', fields.masaKerja, 'On Site Terakhir', fields.onSiteTerakhir);

  y -= 18;
  page.drawText('II. HAK, JATUH TEMPO & PELAKSANAAN CUTI', { x: 40, y: y + 2, size: 9.5, font: bold, color: blue });
  y -= 18;
  drawRow('JT Periodik', fields.jatuhTempoPeriodik, 'JT Tahunan', fields.jatuhTempoTahunan);
  drawRow(
    'Sisa Cuti Tahunan',
    fields.sisaTahunan,
    'Perubahan',
    `[${fields.majuCheck || ' '}] Maju   [${fields.mundurCheck || ' '}] Mundur`
  );
  drawRow('Alasan Maju/Mundur', fields.alasanPerubahan);
  drawRow('Tanggal Mulai Cuti', fields.tanggalMulai, 'Tgl Aktif Kembali', fields.tanggalAktif);
  drawRow('Rincian Hari', fields.rincianHari);
  drawRow('Lokasi Tujuan', fields.lokasiTujuan, 'Transportasi', pg.transportasi || '-');
  drawRow('Fasilitas Rumah', pg.fasilitasRumah || 'Tidak', 'Jenis Cuti', pg.jenisCuti.join(', '));
  drawRow('Info Tiket', fields.tiketInfo);

  y -= 18;
  page.drawText('III. PENGGANTI & KONTAK SELAMA CUTI', { x: 40, y: y + 2, size: 9.5, font: bold, color: blue });
  y -= 18;
  drawRow('Karyawan Pengganti', fields.pengganti);
  drawRow('Alamat & No. Telp', fields.alamatTelp);

  y -= 34;
  page.drawText(`Tanggal Pengajuan: ${fields.tanggalPengajuan}`, { x: 40, y, size: 8.8, font, color: ink });

  // Kolom tanda tangan dibiarkan kosong sesuai ketentuan
  y -= 28;
  const boxes = ['Pemohon', 'Karyawan Pengganti', 'Atasan Langsung', 'Mengetahui HC / Ops'];
  const boxW = 128.75;
  boxes.forEach((title, idx) => {
    const x = 40 + idx * boxW;
    page.drawRectangle({ x, y: y - 78, width: boxW, height: 78, borderColor: line, borderWidth: 0.8 });
    page.drawText(title, { x: x + 8, y: y - 14, size: 8, font: bold, color: muted });
    page.drawText('(                                   )', { x: x + 12, y: y - 68, size: 7.5, font, color: muted });
  });

  page.drawText(
    'Catatan: Template PDF resmi (form_cuti_kosong.pdf) belum diunggah di menu Pengaturan; dokumen ini memakai format standar A4.',
    { x: 40, y: 36, size: 7, font, color: muted }
  );

  return pdf.save();
}

async function buildFallbackSarana(pg: PengajuanCuti, pengaturan: Pengaturan): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fields = buildSaranaFields(pg, pengaturan);

  const ink = rgb(0.06, 0.09, 0.16);
  const muted = rgb(0.39, 0.45, 0.55);
  const line = rgb(0.8, 0.84, 0.88);
  const blue = rgb(0.11, 0.31, 0.85);

  let y = 795;
  page.drawText('PT. KARUNIA ARMADA INDONESIA', { x: 40, y, size: 13, font: bold, color: ink });
  page.drawText(`SITE ${pengaturan.siteName}  |  JOBSITE ${pengaturan.jobsite}`, {
    x: 40,
    y: y - 15,
    size: 8.5,
    font,
    color: muted,
  });
  page.drawRectangle({ x: 40, y: y - 24, width: 515, height: 1.5, color: blue });

  y -= 48;
  page.drawText('FORM PEMESANAN SARANA DARAT & TIKET PESAWAT', {
    x: 112,
    y,
    size: 12.5,
    font: bold,
    color: ink,
  });
  page.drawText(`Tgl Pengajuan: ${fields.tanggalPengajuan}`, {
    x: 230,
    y: y - 15,
    size: 9,
    font,
    color: muted,
  });

  y -= 38;
  const drawRow = (label: string, val: string, label2?: string, val2?: string) => {
    page.drawRectangle({ x: 40, y: y - 6, width: 515, height: 22, borderColor: line, borderWidth: 0.7 });
    page.drawText(label, { x: 46, y: y + 2, size: 8, font: bold, color: muted });
    page.drawText(safeText(val), { x: 145, y: y + 2, size: 8.8, font, color: ink });
    if (label2) {
      page.drawLine({ start: { x: 315, y: y - 6 }, end: { x: 315, y: y + 16 }, thickness: 0.7, color: line });
      page.drawText(label2, { x: 321, y: y + 2, size: 8, font: bold, color: muted });
      page.drawText(safeText(val2), { x: 408, y: y + 2, size: 8.8, font, color: ink });
    }
    y -= 22;
  };

  drawRow('Nama', fields.nama, 'NIK', fields.nik);
  drawRow('POH', fields.poh, 'No. Telp', fields.phone);
  drawRow('No. Emergency', fields.emergency, 'Department', fields.department);
  drawRow('Jabatan', fields.jabatan, 'Site', fields.site);
  drawRow('Kepentingan', fields.kepentingan, 'Tgl Pengajuan', fields.tanggalPengajuan);

  y -= 18;
  page.drawText('CHECKLIST PENGAJUAN TIKET', { x: 40, y: y + 2, size: 9.5, font: bold, color: blue });
  y -= 18;
  drawRow(
    'Jenis Tiket',
    `[${fields.tiketSesuai || ' '}] Sesuai POH    [${fields.tiketTidakSesuai || ' '}] Tidak Sesuai POH    [${fields.tiketPinjaman || ' '}] Pinjaman`
  );
  drawRow(
    'Rute & Plafon',
    `[${fields.ruteOW || ' '}] OW    [${fields.ruteVV || ' '}] VV     |     Plafon: ${fields.plafon}`
  );

  y -= 18;
  page.drawText('SARANA KEBERANGKATAN', { x: 40, y: y + 2, size: 9.5, font: bold, color: blue });
  y -= 18;
  drawRow('Travel / Bus', fields.berangkatTravel || '-');
  drawRow('Pesawat', fields.berangkatPesawat || '-');

  y -= 18;
  page.drawText('SARANA KEMBALI', { x: 40, y: y + 2, size: 9.5, font: bold, color: blue });
  y -= 18;
  drawRow('Travel / Bus', fields.kembaliTravel || '-');
  drawRow('Pesawat', fields.kembaliPesawat || '-');

  // Kolom paraf, tanda tangan, Diterima Dept HC, dan HO Process dibiarkan kosong
  y -= 36;
  const cols = ['Pemohon / Paraf', 'Atasan Langsung', 'Diterima Dept HC', 'HO Process'];
  const w = 128.75;
  cols.forEach((c, idx) => {
    const x = 40 + idx * w;
    page.drawRectangle({ x, y: y - 90, width: w, height: 90, borderColor: line, borderWidth: 0.8 });
    page.drawText(c, { x: x + 8, y: y - 15, size: 8, font: bold, color: muted });
  });

  page.drawText(
    'Catatan: Kolom Paraf, Tanda Tangan, Diterima Dept HC, dan HO Process sengaja dibiarkan kosong.',
    { x: 40, y: 36, size: 7, font, color: muted }
  );

  return pdf.save();
}

async function fillOverlayTemplate(
  templateBytes: ArrayBuffer,
  coords: PdfCoordinateMap,
  values: Record<string, string>,
  maskExisting = true
): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(templateBytes);
  const page = pdf.getPages()[0];
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  for (const [key, val] of Object.entries(values)) {
    drawOverlayText(page, font, coords[key], val, maskExisting);
  }
  return pdf.save();
}

export async function generateAndDownloadSuratCuti(
  pg: PengajuanCuti,
  pengaturan: Pengaturan
): Promise<'overlay' | 'fallback'> {
  const template = await getPdfTemplate('form_cuti_kosong');
  const safeName = (pg.nomorSurat || pg.nik || 'cuti').replace(/[^a-zA-Z0-9_-]+/g, '_');
  if (template) {
    const fields = buildSuratCutiFields(pg, pengaturan);
    const bytes = await fillOverlayTemplate(template.bytes, pengaturan.pdfKoordinatCuti, fields, true);
    downloadBytes(bytes, `Surat_Cuti_${safeName}.pdf`);
    return 'overlay';
  }
  const bytes = await buildFallbackSuratCuti(pg, pengaturan);
  downloadBytes(bytes, `Surat_Cuti_${safeName}.pdf`);
  return 'fallback';
}

export async function generateAndDownloadFormSarana(
  pg: PengajuanCuti,
  pengaturan: Pengaturan
): Promise<'overlay' | 'fallback'> {
  const template = await getPdfTemplate('sarana_kosong');
  const safeName = (pg.nomorSurat || pg.nik || 'sarana').replace(/[^a-zA-Z0-9_-]+/g, '_');
  if (template) {
    const fields = buildSaranaFields(pg, pengaturan);
    const bytes = await fillOverlayTemplate(template.bytes, pengaturan.pdfKoordinatSarana, fields, true);
    downloadBytes(bytes, `Form_Sarana_${safeName}.pdf`);
    return 'overlay';
  }
  const bytes = await buildFallbackSarana(pg, pengaturan);
  downloadBytes(bytes, `Form_Sarana_${safeName}.pdf`);
  return 'fallback';
}

/** Export PDF Laporan Monitoring Cuti & Onsite (A4 Landscape) */
export async function generateAndDownloadMonitoringPdf(
  rows: MonitoringCutiRow[],
  pengaturan: Pengaturan
): Promise<void> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const pageW = 841.89;
  const pageH = 595.28;
  const ink = rgb(0.06, 0.09, 0.16);
  const muted = rgb(0.39, 0.45, 0.55);
  const line = rgb(0.82, 0.86, 0.9);
  const blue = rgb(0.11, 0.31, 0.85);
  const red = rgb(0.75, 0.12, 0.12);
  const green = rgb(0.09, 0.5, 0.28);
  const amber = rgb(0.71, 0.45, 0.04);

  let page = pdf.addPage([pageW, pageH]);
  let y = pageH - 40;

  const drawHeader = () => {
    page.drawText('PT. KARUNIA ARMADA INDONESIA', { x: 32, y, size: 12, font: bold, color: ink });
    page.drawText(
      `LAPORAN MONITORING CUTI & KEDATANGAN ONSITE  |  SITE ${pengaturan.siteName} (${pengaturan.jobsite})  |  CETAK: ${formatIDDate(todayISO())}`,
      { x: 32, y: y - 14, size: 8, font, color: muted }
    );
    y -= 28;
    const cols = [
      { x: 32, w: 68, title: 'NIK' },
      { x: 100, w: 128, title: 'Nama' },
      { x: 228, w: 92, title: 'Dept' },
      { x: 320, w: 72, title: 'Mulai Cuti' },
      { x: 392, w: 72, title: 'Target Onsite' },
      { x: 464, w: 72, title: 'Aktual Onsite' },
      { x: 536, w: 145, title: 'Reminder Waktu' },
      { x: 681, w: 128, title: 'Status Onsite' },
    ];
    page.drawRectangle({ x: 32, y: y - 14, width: 777, height: 18, color: rgb(0.95, 0.96, 0.98), borderColor: line, borderWidth: 0.5 });
    for (const c of cols) {
      page.drawText(c.title, { x: c.x + 4, y: y - 9, size: 7.5, font: bold, color: ink });
    }
    y -= 18;
  };

  drawHeader();

  for (const r of rows) {
    if (y < 42) {
      page = pdf.addPage([pageW, pageH]);
      y = pageH - 40;
      drawHeader();
    }
    const meta = STATUS_MONITORING_META[r.statusOnsite];
    const toneColor =
      meta.tone === 'red' ? red : meta.tone === 'emerald' ? green : meta.tone === 'amber' ? amber : meta.tone === 'blue' ? blue : ink;

    page.drawLine({ start: { x: 32, y: y - 12 }, end: { x: 809, y: y - 12 }, thickness: 0.4, color: line });
    page.drawText(safeText(r.nik).slice(0, 14), { x: 36, y: y - 8, size: 7, font, color: ink });
    page.drawText(safeText(r.nama).slice(0, 26), { x: 104, y: y - 8, size: 7, font: bold, color: ink });
    page.drawText(safeText(r.department).slice(0, 18), { x: 232, y: y - 8, size: 7, font, color: muted });
    page.drawText(formatIDDate(r.mulaiCuti), { x: 324, y: y - 8, size: 7, font, color: ink });
    page.drawText(formatIDDate(r.targetOnsite), { x: 396, y: y - 8, size: 7, font: bold, color: ink });
    page.drawText(r.aktualOnsite ? formatIDDate(r.aktualOnsite) : '-', { x: 468, y: y - 8, size: 7, font, color: ink });
    page.drawText(safeText(r.reminderLabel).slice(0, 30), { x: 540, y: y - 8, size: 7, font, color: ink });
    page.drawText(safeText(meta.label), { x: 685, y: y - 8, size: 7, font: bold, color: toneColor });
    y -= 16;
  }

  downloadBytes(await pdf.save(), `Monitoring_Cuti_${pengaturan.siteName}_${todayISO()}.pdf`);
}

/** Export PDF Kalender Roster Cuti Bulanan (A4 Landscape) */
export async function generateAndDownloadRosterPdf(
  matrix: RosterMatrixResult,
  pengaturan: Pengaturan
): Promise<void> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const pageW = 841.89;
  const pageH = 595.28;
  const ink = rgb(0.06, 0.09, 0.16);
  const muted = rgb(0.39, 0.45, 0.55);
  const line = rgb(0.84, 0.87, 0.91);
  const monthLabel = `${NAMA_BULAN_ID[matrix.month - 1]} ${matrix.year}`;

  const leftW = 165;
  const cellW = (785 - leftW) / matrix.daysInMonth;

  let page = pdf.addPage([pageW, pageH]);
  let y = pageH - 36;

  const drawHeader = () => {
    page.drawText('PT. KARUNIA ARMADA INDONESIA — ROSTER CUTI KARYAWAN', {
      x: 28,
      y,
      size: 11,
      font: bold,
      color: ink,
    });
    page.drawText(
      `PERIODE: ${monthLabel.toUpperCase()}  |  SITE ${pengaturan.siteName} (${pengaturan.jobsite})  |  Keterangan: C = Cuti Approved, M = Menunggu, T = Target Onsite, L = Mundur Onsite`,
      { x: 28, y: y - 13, size: 7, font, color: muted }
    );
    y -= 28;
    page.drawRectangle({ x: 28, y: y - 12, width: 785, height: 15, color: rgb(0.95, 0.96, 0.98), borderColor: line, borderWidth: 0.4 });
    page.drawText('Nama / NIK', { x: 32, y: y - 8, size: 7, font: bold, color: ink });
    for (let d = 1; d <= matrix.daysInMonth; d += 1) {
      const x = 28 + leftW + (d - 1) * cellW;
      page.drawText(String(d), { x: x + (d < 10 ? 5.5 : 3.5), y: y - 8, size: 6.5, font: bold, color: ink });
    }
    y -= 15;
  };

  drawHeader();

  for (const row of matrix.rows) {
    if (y < 46) {
      page = pdf.addPage([pageW, pageH]);
      y = pageH - 36;
      drawHeader();
    }
    page.drawRectangle({ x: 28, y: y - 12, width: 785, height: 13, borderColor: line, borderWidth: 0.3 });
    page.drawText(`${safeText(row.karyawan.name).slice(0, 22)} (${safeText(row.karyawan.nik).slice(0, 10)})`, {
      x: 31,
      y: y - 8.5,
      size: 6,
      font,
      color: ink,
    });

    row.days.forEach((code, idx) => {
      const x = 28 + leftW + idx * cellW;
      if (code === 'C') {
        page.drawRectangle({ x: x + 0.5, y: y - 11.5, width: cellW - 1, height: 12, color: rgb(0.11, 0.31, 0.85) });
        page.drawText('C', { x: x + cellW / 2 - 2.2, y: y - 8.5, size: 6, font: bold, color: rgb(1, 1, 1) });
      } else if (code === 'M') {
        page.drawRectangle({ x: x + 0.5, y: y - 11.5, width: cellW - 1, height: 12, color: rgb(0.95, 0.78, 0.35) });
        page.drawText('M', { x: x + cellW / 2 - 2.5, y: y - 8.5, size: 6, font: bold, color: ink });
      } else if (code === 'T') {
        page.drawRectangle({ x: x + 0.5, y: y - 11.5, width: cellW - 1, height: 12, color: rgb(0.1, 0.58, 0.34) });
        page.drawText('T', { x: x + cellW / 2 - 2, y: y - 8.5, size: 6, font: bold, color: rgb(1, 1, 1) });
      } else if (code === 'L') {
        page.drawRectangle({ x: x + 0.5, y: y - 11.5, width: cellW - 1, height: 12, color: rgb(0.84, 0.16, 0.16) });
        page.drawText('L', { x: x + cellW / 2 - 2, y: y - 8.5, size: 6, font: bold, color: rgb(1, 1, 1) });
      }
    });
    y -= 13;
  }

  downloadBytes(await pdf.save(), `Roster_Cuti_${matrix.year}_${String(matrix.month).padStart(2, '0')}.pdf`);
}

