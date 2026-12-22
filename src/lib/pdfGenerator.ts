import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import {
  getApprovalChain,
  STATUS_PENGAJUAN_LABEL,
  type FieldOverlaySpec,
  type MonitoringCutiRow,
  type PdfCoordinateMap,
  type PengajuanCuti,
  type Pengaturan,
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

function fitText(font: PDFFont, text: string, maxWidth: number, size: number): string {
  const clean = safeText(text);
  if (!clean) return '';
  if (font.widthOfTextAtSize(clean, size) <= maxWidth) return clean;
  let cut = clean;
  while (cut.length > 0 && font.widthOfTextAtSize(`${cut}...`, size) > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return cut ? `${cut.trimEnd()}...` : '';
}

function wrapText(font: PDFFont, text: string, maxWidth: number, size: number, maxLines = 3): string[] {
  const clean = safeText(text);
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length === maxLines - 1) {
        current = words.slice(i).join(' ');
        break;
      }
      current = word;
    }
  }
  if (current) {
    lines.push(fitText(font, current, maxWidth, size));
  }
  return lines.slice(0, maxLines);
}

function drawCheckBox(
  page: PDFPage,
  bold: PDFFont,
  x: number,
  y: number,
  checked: boolean,
  label: string,
  font: PDFFont,
  size = 7.5
) {
  const box = 9;
  const ink = rgb(0.07, 0.1, 0.14);
  page.drawRectangle({
    x,
    y,
    width: box,
    height: box,
    borderColor: ink,
    borderWidth: 0.7,
    color: checked ? rgb(0.91, 0.96, 0.92) : rgb(1, 1, 1),
  });
  if (checked) {
    page.drawText('X', {
      x: x + 2,
      y: y + 1.5,
      size: 7.5,
      font: bold,
      color: rgb(0.055, 0.435, 0.173),
    });
  }
  if (label) {
    page.drawText(safeText(label), { x: x + box + 4, y: y + 1.5, size, font, color: ink });
  }
}

function hasPesawatData(pg: PengajuanCuti): boolean {
  const trans = (pg.transportasi || '').toLowerCase();
  if (trans.includes('pesawat')) return true;
  const b = pg.saranaBerangkat || ({} as PengajuanCuti['saranaBerangkat']);
  const r = pg.saranaKembali || ({} as PengajuanCuti['saranaKembali']);
  return Boolean(
    b.pesawatTanggal ||
      b.pesawatPukul ||
      b.pesawatDari ||
      b.pesawatTujuan ||
      r.pesawatTanggal ||
      r.pesawatPukul ||
      r.pesawatDari ||
      r.pesawatTujuan
  );
}

/** Surat Permohonan Cuti resmi A4 PT. Karunia Armada Indonesia (presisi & bebas tumpang tindih) */
async function buildFallbackSuratCuti(pg: PengajuanCuti, pengaturan: Pengaturan): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const k = pg.karyawanSnapshot || {};
  const p = pg.penggantiSnapshot || {};
  const kalk = pg.kalkulasi;
  const mm = kalk?.majuMundur || 'Tepat';
  const pakaiPesawat = hasPesawatData(pg);

  const brandGreen = rgb(0.055, 0.435, 0.173);
  const brandDark = rgb(0.035, 0.255, 0.11);
  const headerTint = rgb(0.91, 0.96, 0.92);
  const grayTint = rgb(0.94, 0.95, 0.96);
  const redTint = rgb(0.99, 0.95, 0.95);
  const ink = rgb(0.07, 0.1, 0.14);
  const muted = rgb(0.35, 0.4, 0.48);
  const border = rgb(0.18, 0.22, 0.28);
  const line = rgb(0.78, 0.82, 0.86);
  const danger = rgb(0.72, 0.11, 0.11);

  const L = 32;
  const W = 531.28;
  const gap = 11.28;
  const colW = (W - gap) / 2; // 260
  const RX = L + colW + gap; // 303.28

  // Frame outer subtle border header
  page.drawRectangle({ x: L, y: 766, width: W, height: 46, color: rgb(1, 1, 1), borderColor: brandGreen, borderWidth: 1.2 });
  page.drawRectangle({ x: L, y: 766, width: 7, height: 46, color: brandGreen });
  page.drawText('PT. KARUNIA ARMADA INDONESIA', { x: L + 16, y: 794, size: 11, font: bold, color: brandGreen });
  page.drawText(`Site ${pengaturan.siteName}  |  Jobsite ${pengaturan.jobsite}`, { x: L + 16, y: 779, size: 7.5, font, color: muted });

  const title = 'SURAT PERMOHONAN CUTI';
  const titleW = bold.widthOfTextAtSize(title, 12.5);
  page.drawText(title, { x: L + W - titleW - 14, y: 793, size: 12.5, font: bold, color: brandDark });
  const noText = `No : ${pg.nomorSurat || '(Belum diterbitkan)'}`;
  const noW = font.widthOfTextAtSize(noText, 8.5);
  page.drawText(noText, { x: L + W - noW - 14, y: 778, size: 8.5, font, color: ink });

  // Bar check HO / Jobsite + Tanggal Pengajuan
  page.drawRectangle({ x: L, y: 738, width: W, height: 22, color: grayTint, borderColor: line, borderWidth: 0.6 });
  drawCheckBox(page, bold, L + 10, 744.5, false, 'HO', font, 8);
  drawCheckBox(page, bold, L + 70, 744.5, true, `Jobsite : ${pengaturan.jobsite}`, font, 8);
  const tglAjuanLabel = `Tanggal Pengajuan : ${formatIDDate(pg.tanggalPengajuan)}`;
  const tglW = bold.widthOfTextAtSize(tglAjuanLabel, 8);
  page.drawText(tglAjuanLabel, { x: L + W - tglW - 10, y: 746, size: 8, font: bold, color: ink });

  const drawBoxHeader = (x: number, topY: number, w: number, text: string, tint = headerTint) => {
    page.drawRectangle({ x, y: topY - 18, width: w, height: 18, color: tint, borderColor: border, borderWidth: 0.7 });
    page.drawText(text, { x: x + 8, y: topY - 12.5, size: 8, font: bold, color: brandDark });
  };

  const drawKV = (x: number, y: number, w: number, labelW: number, label: string, val: string, isBoldVal = false) => {
    page.drawText(label, { x: x + 7, y, size: 7.3, font, color: muted });
    page.drawText(':', { x: x + labelW, y, size: 7.3, font, color: muted });
    const f = isBoldVal ? bold : font;
    const fitted = fitText(f, val || '-', w - labelW - 12, 7.5);
    page.drawText(fitted, { x: x + labelW + 6, y, size: 7.5, font: f, color: ink });
  };

  // ROW 1: DATA KARYAWAN (Left) & TANGGAL JATUH TEMPO CUTI (Right)
  const r1Top = 728;
  const r1H = 176;
  page.drawRectangle({ x: L, y: r1Top - r1H, width: colW, height: r1H, borderColor: border, borderWidth: 0.7 });
  drawBoxHeader(L, r1Top, colW, 'DATA KARYAWAN');

  const kRows: [string, string, boolean?][] = [
    ['NIK', pg.nik, true],
    ['Nama', k.name || '-', true],
    ['Jabatan', k.jobTitle || '-'],
    ['Section / Dept', [k.department, k.section].filter(Boolean).join(' / ') || '-'],
    ['Penerimaan (POH)', k.poh || '-'],
    ['Tgl Masuk KAI', formatIDDate(k.doh)],
    ['Masa Kerja', kalk?.masaKerja?.label || '-'],
    ['Lokasi Tujuan', pg.lokasiTujuan || '-'],
    ['Transportasi', pg.transportasi || '-'],
  ];
  let ky = r1Top - 32;
  for (const [lbl, val, bv] of kRows) {
    drawKV(L, ky, colW, 82, lbl, val, bv);
    ky -= 14.5;
  }
  page.drawText('Fasilitas Rumah', { x: L + 7, y: ky, size: 7.3, font, color: muted });
  page.drawText(':', { x: L + 82, y: ky, size: 7.3, font, color: muted });
  drawCheckBox(page, bold, L + 89, ky - 2, pg.fasilitasRumah === 'Ya', 'Ya', font, 7.5);
  drawCheckBox(page, bold, L + 135, ky - 2, pg.fasilitasRumah !== 'Ya', 'Tidak', font, 7.5);

  // Right Box: TANGGAL JATUH TEMPO CUTI
  page.drawRectangle({ x: RX, y: r1Top - r1H, width: colW, height: r1H, borderColor: border, borderWidth: 0.7 });
  drawBoxHeader(RX, r1Top, colW, 'TANGGAL JATUH TEMPO CUTI');

  const hasPeriodik = pg.jenisCuti.includes('Periodik') || pg.hariPeriodik > 0;
  const hasTahunan = pg.jenisCuti.includes('Tahunan') || pg.hariTahunan > 0;
  const hasMelahirkan = pg.jenisCuti.includes('Ijin Istri Melahirkan') || pg.hariIjinMelahirkan > 0;

  let ry = r1Top - 35;
  drawCheckBox(page, bold, RX + 8, ry - 2, hasPeriodik, 'Cuti Periodik', bold, 7.8);
  page.drawText(formatIDDate(kalk?.jatuhTempoPeriodik), { x: RX + 122, y: ry, size: 8, font: bold, color: ink });
  ry -= 17;
  drawKV(RX, ry, colW, 92, 'Siklus Roster', `${kalk?.siklusHari || 90} hari (${kalk?.isStaffLevel ? 'Staff/Mgr' : 'Non Staff'})`);
  ry -= 15;
  drawKV(RX, ry, colW, 92, 'Status Jadwal', `${mm} (${kalk?.selisihPeriodikHari ?? 0} hari)`);
  ry -= 12;
  page.drawLine({ start: { x: RX + 8, y: ry }, end: { x: RX + colW - 8, y: ry }, thickness: 0.4, color: line });

  ry -= 18;
  drawCheckBox(page, bold, RX + 8, ry - 2, hasTahunan, 'Cuti Tahunan', bold, 7.8);
  page.drawText(formatIDDate(kalk?.jatuhTempoTahunan), { x: RX + 122, y: ry, size: 8, font: bold, color: ink });
  ry -= 17;
  drawKV(RX, ry, colW, 92, 'Sisa Sebelum', `${kalk?.sisaTahunanSebelum ?? 0} hari`);
  ry -= 15;
  drawKV(RX, ry, colW, 92, 'Sisa Sesudah', `${kalk?.sisaTahunanSesudah ?? 0} hari`, true);
  ry -= 12;
  page.drawLine({ start: { x: RX + 8, y: ry }, end: { x: RX + colW - 8, y: ry }, thickness: 0.4, color: line });

  ry -= 18;
  drawCheckBox(page, bold, RX + 8, ry - 2, hasMelahirkan, 'Ijin Istri Melahirkan', font, 7.6);
  page.drawText(`${pg.hariIjinMelahirkan || 0} hari`, { x: RX + 122, y: ry, size: 7.6, font, color: ink });
  ry -= 15;
  drawKV(RX, ry, colW, 92, 'Status Pengajuan', STATUS_PENGAJUAN_LABEL[pg.status] || pg.status, true);

  // ROW 2: ALASAN PERUBAHAN (Left) & TANGGAL PELAKSANAAN CUTI (Right)
  const r2Top = r1Top - r1H - 10; // 542
  const r2H = 148;
  page.drawRectangle({ x: L, y: r2Top - r2H, width: colW, height: r2H, borderColor: border, borderWidth: 0.7 });
  drawBoxHeader(L, r2Top, colW, 'ALASAN PERUBAHAN');

  drawCheckBox(page, bold, L + 10, r2Top - 37, mm === 'Maju', 'Maju', bold, 7.8);
  drawCheckBox(page, bold, L + 85, r2Top - 37, mm === 'Mundur', 'Mundur', bold, 7.8);
  drawCheckBox(page, bold, L + 170, r2Top - 37, mm === 'Tepat', 'Tepat', font, 7.8);

  page.drawText(`Selisih terhadap jatuh tempo: ${kalk?.selisihPeriodikHari ?? 0} hari`, {
    x: L + 10,
    y: r2Top - 54,
    size: 7.2,
    font,
    color: muted,
  });
  page.drawText('Alasan / Keterangan:', { x: L + 10, y: r2Top - 70, size: 7.5, font: bold, color: ink });
  const alasanLines = wrapText(font, pg.alasanPerubahan || '-', colW - 20, 7.6, 4);
  alasanLines.forEach((ln, idx) => {
    page.drawText(ln, { x: L + 10, y: r2Top - 84 - idx * 12, size: 7.6, font, color: ink });
  });

  // Right Box: TANGGAL PELAKSANAAN CUTI
  page.drawRectangle({ x: RX, y: r2Top - r2H, width: colW, height: r2H, borderColor: border, borderWidth: 0.7 });
  drawBoxHeader(RX, r2Top, colW, 'TANGGAL PELAKSANAAN CUTI');

  const pelRows: [string, string, boolean?][] = [
    ['Tgl On Site Terakhir', formatIDDate(kalk?.onSiteTerakhir)],
    ['Hari Kerja Aktif', `${kalk?.hariKerjaAktif ?? 0} hari`],
    ['Cuti Periodik', `${pg.hariPeriodik || 0} hari`],
    ['Cuti Tahunan', `${pg.hariTahunan || 0} hari`],
    ['Ijin Melahirkan', `${pg.hariIjinMelahirkan || 0} hari`],
    ['Hari Cuti Perjalanan', `${pg.hariPerjalanan || 0} hari`],
    ['Tanggal Mulai Cuti', formatIDDate(pg.tanggalMulaiCuti), true],
    ['Tanggal Aktif Kembali', `${formatIDDate(pg.tanggalAktif)}  (Total ${pg.totalHari} hr)`, true],
  ];
  let py = r2Top - 32;
  for (const [lbl, val, bv] of pelRows) {
    drawKV(RX, py, colW, 102, lbl, val, bv);
    py -= 14.5;
  }

  // ROW 3: TIKET TRANSPORTASI
  const r3Top = r2Top - r2H - 10; // 384
  const r3H = 70;
  page.drawRectangle({ x: L, y: r3Top - r3H, width: W, height: r3H, borderColor: border, borderWidth: 0.7 });
  drawBoxHeader(L, r3Top, W, 'TIKET TRANSPORTASI');

  if (pakaiPesawat) {
    drawKV(L, r3Top - 32, colW, 95, 'Tgl Pemesanan Tiket', formatIDDate(pg.tanggalPemesananTiket));
    drawKV(RX, r3Top - 32, colW, 95, 'Jenis Tiket', pg.jenisTiket || '-');
    drawKV(L, r3Top - 47, colW, 95, 'Tgl Berangkat', formatIDDate(pg.tanggalBerangkat || pg.tanggalMulaiCuti), true);
    drawKV(RX, r3Top - 47, colW, 95, 'Rute Tiket', pg.ruteTiket || '-');
    drawKV(L, r3Top - 62, colW, 95, 'Jurusan / Bandara', pg.jurusan || '-');
    drawKV(RX, r3Top - 62, colW, 95, 'Plafon Tiket', pg.plafonTiket || '-');
  } else {
    drawKV(L, r3Top - 34, colW, 95, 'Mode Transportasi', pg.transportasi || 'Travel Only', true);
    drawKV(RX, r3Top - 34, colW, 95, 'Tgl Berangkat', formatIDDate(pg.tanggalBerangkat || pg.tanggalMulaiCuti), true);
    page.drawText('Pengajuan ini menggunakan sarana darat / Travel Only (tanpa pemesanan tiket pesawat).', {
      x: L + 8,
      y: r3Top - 54,
      size: 7.4,
      font,
      color: muted,
    });
  }

  // ROW 4: KETERANGAN HC
  const r4Top = r3Top - r3H - 10; // 304
  const r4H = 38;
  page.drawRectangle({ x: L, y: r4Top - r4H, width: W, height: r4H, color: redTint, borderColor: border, borderWidth: 0.7 });
  page.drawText(
    'Keterangan : Pengajuan Cuti Paling Lama Diajukan Ke Dept HC & GSF 14 Hari Sebelum Cuti',
    { x: L + 10, y: r4Top - 15, size: 7.5, font: bold, color: danger }
  );
  page.drawText(
    'Diterima Dept HC & GSS   :   Tanggal .............................      Paraf .............................',
    { x: L + 10, y: r4Top - 29, size: 7.5, font, color: ink }
  );

  // ROW 5: PENGGANTI (Left) & ALAMAT & NO TELP (Right)
  const r5Top = r4Top - r4H - 10; // 256
  const r5H = 98;
  page.drawRectangle({ x: L, y: r5Top - r5H, width: colW, height: r5H, borderColor: border, borderWidth: 0.7 });
  drawBoxHeader(L, r5Top, colW, 'PENGGANTI  *wajib dilengkapi');
  drawKV(L, r5Top - 33, colW, 74, 'NIK', pg.nikPengganti || '-');
  drawKV(L, r5Top - 48, colW, 74, 'Nama', p.name || (pg.nikPengganti ? '(NIK belum terdaftar)' : '-'), true);
  drawKV(L, r5Top - 63, colW, 74, 'Jabatan', p.jobTitle || '-');
  drawKV(L, r5Top - 78, colW, 74, 'Departemen', p.department || '-');
  drawKV(L, r5Top - 91, colW, 74, 'Tanda Tangan', '');

  page.drawRectangle({ x: RX, y: r5Top - r5H, width: colW, height: r5H, borderColor: border, borderWidth: 0.7 });
  drawBoxHeader(RX, r5Top, colW, 'ALAMAT & NO. TELP YANG BISA DIHUBUNGI');
  const addrLines = wrapText(font, pg.alamatSaatCuti || '-', colW - 18, 7.5, 3);
  addrLines.forEach((ln, idx) => {
    page.drawText(ln, { x: RX + 9, y: r5Top - 33 - idx * 12, size: 7.5, font, color: ink });
  });
  drawKV(RX, r5Top - 75, colW, 76, 'No. Telp Cuti', pg.telpSaatCuti || k.phone || '-', true);
  drawKV(
    RX,
    r5Top - 89,
    colW,
    76,
    'Emergency',
    [k.emergencyNama1, k.emergencyTelepon1].filter(Boolean).join(' - ') || '-'
  );

  // ROW 6: TANDA TANGAN (4 kolom kosong untuk tanda tangan asli)
  const approval = getApprovalChain(k);
  const r6Top = r5Top - r5H - 12; // 146
  page.drawText(
    approval.isDeptHead
      ? 'Ket : Kategori Dept Head — Approval: Deputy Project Manager, Dept Head HC & GSF, dan Project Manager'
      : 'Ket : Group Leader / Section Head, Wajib Memberikan Paraf',
    {
      x: L,
      y: r6Top,
      size: 7.2,
      font: bold,
      color: approval.isDeptHead ? brandDark : danger,
    }
  );

  const sigTop = r6Top - 8; // 138
  const sigH = 82;
  const sigW = W / 4;
  const sigCols = approval.steps.map((step, idx) => ({
    top: step.header,
    bottom: idx === 0 ? fitText(bold, step.role, sigW - 14, 7.2) : step.role,
  }));
  sigCols.forEach((c, idx) => {
    const sx = L + idx * sigW;
    page.drawRectangle({ x: sx, y: sigTop - sigH, width: sigW, height: sigH, borderColor: line, borderWidth: 0.7 });
    const tw = bold.widthOfTextAtSize(c.top, 7.4);
    page.drawText(c.top, { x: sx + (sigW - tw) / 2, y: sigTop - 13, size: 7.4, font: bold, color: ink });
    page.drawLine({
      start: { x: sx + 12, y: sigTop - 64 },
      end: { x: sx + sigW - 12, y: sigTop - 64 },
      thickness: 0.6,
      color: border,
    });
    const bw = font.widthOfTextAtSize(c.bottom, 7.0);
    page.drawText(c.bottom, { x: sx + (sigW - bw) / 2, y: sigTop - 75, size: 7.0, font, color: muted });
  });

  page.drawText(
    `Dicetak otomatis dari Sistem Manajemen Cuti PT. Karunia Armada Indonesia · Site ${pengaturan.siteName} / ${pengaturan.jobsite} · ${formatIDDate(todayISO())}`,
    { x: L, y: 32, size: 6.8, font, color: muted }
  );

  return pdf.save();
}

/** Form Pemesanan Sarana Darat & Tiket Pesawat resmi A4 PT. Karunia Armada Indonesia */
async function buildFallbackSarana(pg: PengajuanCuti, pengaturan: Pengaturan): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const k = pg.karyawanSnapshot || {};
  const b = pg.saranaBerangkat || ({} as PengajuanCuti['saranaBerangkat']);
  const r = pg.saranaKembali || ({} as PengajuanCuti['saranaKembali']);
  const pakaiPesawat = hasPesawatData(pg);

  const brandGreen = rgb(0.055, 0.435, 0.173);
  const brandDark = rgb(0.035, 0.255, 0.11);
  const headerTint = rgb(0.91, 0.96, 0.92);
  const subTint = rgb(0.95, 0.96, 0.97);
  const ink = rgb(0.07, 0.1, 0.14);
  const muted = rgb(0.35, 0.4, 0.48);
  const border = rgb(0.18, 0.22, 0.28);
  const line = rgb(0.78, 0.82, 0.86);
  const danger = rgb(0.72, 0.11, 0.11);

  const L = 32;
  const W = 531.28;
  const halfW = W / 2; // 265.64
  const RX = L + halfW;

  // Header
  page.drawRectangle({ x: L, y: 766, width: W, height: 46, color: rgb(1, 1, 1), borderColor: brandGreen, borderWidth: 1.2 });
  page.drawRectangle({ x: L, y: 766, width: 7, height: 46, color: brandGreen });
  page.drawText('Karunia Armada Indonesia', { x: L + 16, y: 793, size: 12.5, font: bold, color: brandGreen });
  page.drawText(`Site ${pengaturan.siteName} / ${pengaturan.jobsite}`, { x: L + 16, y: 778, size: 7.5, font, color: muted });

  const hTitle = 'FORM PEMESANAN SARANA DARAT & TIKET PESAWAT';
  const hW = bold.widthOfTextAtSize(hTitle, 9.6);
  page.drawText(hTitle, { x: L + W - hW - 12, y: 792, size: 9.6, font: bold, color: brandDark });
  const hNo = `Ref Cuti : ${pg.nomorSurat || '(Belum diterbitkan)'}`;
  const hNoW = font.widthOfTextAtSize(hNo, 7.6);
  page.drawText(hNo, { x: L + W - hNoW - 12, y: 778, size: 7.6, font, color: ink });

  // Tabel Identitas Karyawan (5 baris x 18pt)
  const empTop = 754;
  const rowH = 18;
  const empRows: [string, string, string, string][] = [
    ['Nama', k.name || '-', 'Department', k.department || '-'],
    ['NIK', pg.nik, 'Jabatan', k.jobTitle || '-'],
    ['POH', k.poh || '-', 'Site', `${pengaturan.siteName} / ${pengaturan.jobsite}`],
    ['No. Telp', pg.telpSaatCuti || k.phone || '-', 'Kepentingan', pg.kepentingan || `Cuti ${pg.jenisCuti.join(' + ')}`],
    [
      'No. Emergency',
      [k.emergencyNama1, k.emergencyTelepon1].filter(Boolean).join(' - ') || '-',
      'Tgl. Pengajuan',
      formatIDDate(pg.tanggalPengajuan),
    ],
  ];

  empRows.forEach(([l1, v1, l2, v2], idx) => {
    const ry = empTop - (idx + 1) * rowH;
    page.drawRectangle({ x: L, y: ry, width: W, height: rowH, borderColor: border, borderWidth: 0.6 });
    page.drawLine({ start: { x: RX, y: ry }, end: { x: RX, y: ry + rowH }, thickness: 0.6, color: border });
    page.drawRectangle({ x: L + 0.5, y: ry + 0.5, width: 78, height: rowH - 1, color: subTint });
    page.drawRectangle({ x: RX + 0.5, y: ry + 0.5, width: 78, height: rowH - 1, color: subTint });
    page.drawText(l1, { x: L + 7, y: ry + 6, size: 7.4, font: bold, color: ink });
    page.drawText(fitText(bold, v1, halfW - 88, 7.6), { x: L + 84, y: ry + 6, size: 7.6, font: idx <= 1 ? bold : font, color: ink });
    page.drawText(l2, { x: RX + 7, y: ry + 6, size: 7.4, font: bold, color: ink });
    page.drawText(fitText(font, v2, halfW - 88, 7.6), { x: RX + 84, y: ry + 6, size: 7.6, font, color: ink });
  });

  // Box Checklist Tiket (Wajib diisi !!!)
  const chkTop = empTop - empRows.length * rowH - 12; // 652
  const chkH = 98;
  page.drawRectangle({ x: L, y: chkTop - chkH, width: W, height: chkH, borderColor: border, borderWidth: 0.8 });
  page.drawLine({ start: { x: RX, y: chkTop - chkH }, end: { x: RX, y: chkTop }, thickness: 0.7, color: border });

  page.drawText('Wajib diisi !!!', { x: L + 9, y: chkTop - 15, size: 9, font: bold, color: ink });
  page.drawText('*) Ceklist yang diperlukan', { x: L + 9, y: chkTop - 26, size: 7.2, font, color: muted });
  drawCheckBox(page, bold, L + 12, chkTop - 45, pg.jenisTiket === 'Sesuai POH', 'Pengajuan tiket sesuai dengan POH', font, 7.6);
  drawCheckBox(page, bold, L + 12, chkTop - 64, pg.jenisTiket === 'Tidak Sesuai POH', 'Pengajuan tiket tidak sesuai POH', font, 7.6);
  drawCheckBox(page, bold, L + 12, chkTop - 83, pg.jenisTiket === 'Pinjaman', 'Pengajuan pinjaman pembelian tiket karyawan', font, 7.6);

  page.drawText('Pernyataan Pinjaman Tiket :', { x: RX + 9, y: chkTop - 15, size: 7.5, font: bold, color: ink });
  drawCheckBox(page, bold, RX + 126, chkTop - 17, pakaiPesawat && pg.ruteTiket === 'OW', 'OW', bold, 7.5);
  drawCheckBox(page, bold, RX + 172, chkTop - 17, pakaiPesawat && pg.ruteTiket === 'VV', 'VV', bold, 7.5);

  page.drawText('Harga / Plafon Tiket :', { x: RX + 9, y: chkTop - 37, size: 7.3, font: bold, color: ink });
  page.drawText(fitText(font, pakaiPesawat ? pg.plafonTiket || '-' : '-', halfW - 108, 7.6), { x: RX + 96, y: chkTop - 37, size: 7.6, font, color: ink });
  page.drawText('Jurusan / Bandara    :', { x: RX + 9, y: chkTop - 53, size: 7.3, font: bold, color: ink });
  page.drawText(fitText(font, pakaiPesawat ? pg.jurusan || '-' : '-', halfW - 108, 7.6), { x: RX + 96, y: chkTop - 53, size: 7.6, font, color: ink });
  page.drawText('Tgl Pemesanan Tiket :', { x: RX + 9, y: chkTop - 69, size: 7.3, font: bold, color: ink });
  page.drawText(pakaiPesawat ? formatIDDate(pg.tanggalPemesananTiket) : '-', { x: RX + 96, y: chkTop - 69, size: 7.6, font, color: ink });
  page.drawText('Mode Transportasi    :', { x: RX + 9, y: chkTop - 85, size: 7.3, font: bold, color: ink });
  page.drawText(pg.transportasi || 'Travel', { x: RX + 96, y: chkTop - 85, size: 7.6, font: bold, color: brandDark });

  // SARANA Berangkat | SARANA Kembali
  const sarTop = chkTop - chkH - 12; // 542
  const sarHeaderH = 20;
  page.drawRectangle({ x: L, y: sarTop - sarHeaderH, width: halfW, height: sarHeaderH, color: headerTint, borderColor: border, borderWidth: 0.8 });
  page.drawRectangle({ x: RX, y: sarTop - sarHeaderH, width: halfW, height: sarHeaderH, color: headerTint, borderColor: border, borderWidth: 0.8 });
  const sbTitle = 'SARANA BERANGKAT';
  page.drawText(sbTitle, { x: L + (halfW - bold.widthOfTextAtSize(sbTitle, 8.5)) / 2, y: sarTop - 13.5, size: 8.5, font: bold, color: brandDark });
  const skTitle = 'SARANA KEMBALI';
  page.drawText(skTitle, { x: RX + (halfW - bold.widthOfTextAtSize(skTitle, 8.5)) / 2, y: sarTop - 13.5, size: 8.5, font: bold, color: brandDark });

  const drawSaranaBlock = (x: number, topY: number, subTitle: string, fields: [string, string][]) => {
    page.drawRectangle({ x, y: topY - 16, width: halfW, height: 16, color: subTint, borderColor: border, borderWidth: 0.6 });
    const sw = bold.widthOfTextAtSize(subTitle, 7.6);
    page.drawText(subTitle, { x: x + (halfW - sw) / 2, y: topY - 11, size: 7.6, font: bold, color: ink });
    fields.forEach(([lbl, val], i) => {
      const fy = topY - 16 - (i + 1) * 18;
      page.drawRectangle({ x, y: fy, width: halfW, height: 18, borderColor: line, borderWidth: 0.5 });
      page.drawText(lbl, { x: x + 8, y: fy + 6, size: 7.3, font, color: muted });
      page.drawText(':', { x: x + 56, y: fy + 6, size: 7.3, font, color: muted });
      page.drawText(fitText(bold, val || '-', halfW - 72, 7.7), { x: x + 64, y: fy + 6, size: 7.7, font: val && val !== '-' ? bold : font, color: ink });
    });
  };

  const travelTop = sarTop - sarHeaderH;
  drawSaranaBlock(L, travelTop, 'TRAVEL / BUS', [
    ['Tanggal', b.travelTanggal ? formatIDDate(b.travelTanggal) : '-'],
    ['Pukul', b.travelPukul || '-'],
    ['Dari', b.travelDari || '-'],
    ['Tujuan', b.travelTujuan || '-'],
  ]);
  drawSaranaBlock(RX, travelTop, 'TRAVEL / BUS', [
    ['Tanggal', r.travelTanggal ? formatIDDate(r.travelTanggal) : '-'],
    ['Pukul', r.travelPukul || '-'],
    ['Dari', r.travelDari || '-'],
    ['Tujuan', r.travelTujuan || '-'],
  ]);

  const planeTop = travelTop - 16 - 4 * 18; // 434
  drawSaranaBlock(L, planeTop, 'TIKET PESAWAT', [
    ['Tanggal', pakaiPesawat && b.pesawatTanggal ? formatIDDate(b.pesawatTanggal) : '-'],
    ['Pukul', pakaiPesawat ? b.pesawatPukul || '-' : '-'],
    ['Dari', pakaiPesawat ? b.pesawatDari || '-' : '-'],
    ['Tujuan', pakaiPesawat ? b.pesawatTujuan || '-' : '-'],
  ]);
  drawSaranaBlock(RX, planeTop, 'TIKET PESAWAT', [
    ['Tanggal', pakaiPesawat && r.pesawatTanggal ? formatIDDate(r.pesawatTanggal) : '-'],
    ['Pukul', pakaiPesawat ? r.pesawatPukul || '-' : '-'],
    ['Dari', pakaiPesawat ? r.pesawatDari || '-' : '-'],
    ['Tujuan', pakaiPesawat ? r.pesawatTujuan || '-' : '-'],
  ]);

  // Outline around entire sarana box
  const sarBottom = planeTop - 16 - 4 * 18; // 346
  page.drawRectangle({ x: L, y: sarBottom, width: W, height: sarTop - sarBottom, borderColor: border, borderWidth: 0.8 });
  page.drawLine({ start: { x: RX, y: sarBottom }, end: { x: RX, y: sarTop }, thickness: 0.8, color: border });

  const warnSarana = 'Pemesanan Sarana Berangkat Dan Kembali Wajib Diisi Oleh Karyawan';
  page.drawText(warnSarana, {
    x: L + (W - font.widthOfTextAtSize(warnSarana, 7.6)) / 2,
    y: sarBottom - 15,
    size: 7.6,
    font: bold,
    color: danger,
  });

  // *) Site Process (4 boxes)
  const spLabelY = sarBottom - 32; // 314
  page.drawText('*) Site Process', { x: L, y: spLabelY, size: 7.5, font: bold, color: ink });
  const spTop = spLabelY - 6;
  const spH = 74;
  const approvalSarana = getApprovalChain(k);
  const spCols = [
    { h: 'Diajukan Oleh,', f: 'Karyawan' },
    {
      h: approvalSarana.isDeptHead ? 'Disetujui Oleh,' : 'Diketahui Oleh,',
      f: approvalSarana.isDeptHead ? 'Deputy Project Manager' : 'Atasan Langsung',
    },
    { h: 'Diperiksa Oleh,', f: 'Dept Head HC & GSF' },
    { h: 'Diketahui Oleh,', f: 'Project Manager' },
  ];
  const spGap = 6;
  const spW = (W - spGap * 3) / 4;
  spCols.forEach((c, idx) => {
    const sx = L + idx * (spW + spGap);
    page.drawRectangle({ x: sx, y: spTop - spH, width: spW, height: spH, borderColor: border, borderWidth: 0.7 });
    page.drawLine({ start: { x: sx, y: spTop - 15 }, end: { x: sx + spW, y: spTop - 15 }, thickness: 0.5, color: line });
    page.drawLine({ start: { x: sx, y: spTop - spH + 15 }, end: { x: sx + spW, y: spTop - spH + 15 }, thickness: 0.5, color: line });
    page.drawText(c.h, { x: sx + (spW - bold.widthOfTextAtSize(c.h, 7)) / 2, y: spTop - 11, size: 7, font: bold, color: ink });
    page.drawText(c.f, { x: sx + (spW - bold.widthOfTextAtSize(c.f, 7)) / 2, y: spTop - spH + 5, size: 7, font: bold, color: ink });
  });

  // Notice Box
  const ntTop = spTop - spH - 12; // 222
  const ntH = 38;
  page.drawRectangle({ x: L + 24, y: ntTop - ntH, width: W - 48, height: ntH, borderColor: border, borderWidth: 1 });
  const n1 = 'TIKET YANG SUDAH DIPESAN TIDAK BISA DIRUBAH, KECUALI ATAS KEPENTINGAN PERUSAHAAN';
  const n2 = 'Jika terjadi perubahan karena kepentingan pribadi, maka biaya yang timbul akan dibebankan kepada karyawan yang bersangkutan.';
  page.drawText(n1, { x: L + (W - bold.widthOfTextAtSize(n1, 7.2)) / 2, y: ntTop - 15, size: 7.2, font: bold, color: ink });
  page.drawText(n2, { x: L + (W - font.widthOfTextAtSize(n2, 6.6)) / 2, y: ntTop - 27, size: 6.6, font, color: muted });

  // *) HO Process (5 boxes)
  const hoLabelY = ntTop - ntH - 16; // 168
  page.drawText('*) HO Process', { x: L, y: hoLabelY, size: 7.5, font: bold, color: ink });
  const hoTop = hoLabelY - 6;
  const hoH = 74;
  const hoCols = ['Diproses Oleh', 'Disetujui Oleh', 'Diperiksa Oleh', 'Disetujui Oleh', 'Ticket Execution'];
  const hoGap = 5;
  const hoW = (W - hoGap * 4) / 5;
  hoCols.forEach((h, idx) => {
    const sx = L + idx * (hoW + hoGap);
    page.drawRectangle({ x: sx, y: hoTop - hoH, width: hoW, height: hoH, borderColor: border, borderWidth: 0.7 });
    page.drawLine({ start: { x: sx, y: hoTop - 15 }, end: { x: sx + hoW, y: hoTop - 15 }, thickness: 0.5, color: line });
    page.drawText(h, { x: sx + (hoW - bold.widthOfTextAtSize(h, 6.9)) / 2, y: hoTop - 11, size: 6.9, font: bold, color: ink });
  });

  page.drawText(
    `Dicetak otomatis dari Sistem Manajemen Cuti PT. Karunia Armada Indonesia · Site ${pengaturan.siteName} / ${pengaturan.jobsite} · ${formatIDDate(todayISO())}`,
    { x: L, y: 32, size: 6.8, font, color: muted }
  );

  return pdf.save();
}

async function fillOverlayTemplate(
  templateBytes: ArrayBuffer,
  coords: PdfCoordinateMap,
  values: Record<string, string>,
  maskExisting = false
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
  pengaturan: Pengaturan,
  mode: 'resmi' | 'overlay' = 'resmi'
): Promise<'overlay' | 'resmi'> {
  const safeName = (pg.nomorSurat || pg.nik || 'cuti').replace(/[^a-zA-Z0-9_-]+/g, '_');
  if (mode === 'overlay') {
    const template = await getPdfTemplate('form_cuti_kosong');
    if (template) {
      const fields = buildSuratCutiFields(pg, pengaturan);
      const bytes = await fillOverlayTemplate(template.bytes, pengaturan.pdfKoordinatCuti, fields, false);
      downloadBytes(bytes, `Surat_Cuti_${safeName}.pdf`);
      return 'overlay';
    }
  }
  const bytes = await buildFallbackSuratCuti(pg, pengaturan);
  downloadBytes(bytes, `Surat_Cuti_${safeName}.pdf`);
  return 'resmi';
}

export async function generateAndDownloadFormSarana(
  pg: PengajuanCuti,
  pengaturan: Pengaturan,
  mode: 'resmi' | 'overlay' = 'resmi'
): Promise<'overlay' | 'resmi'> {
  const safeName = (pg.nomorSurat || pg.nik || 'sarana').replace(/[^a-zA-Z0-9_-]+/g, '_');
  if (mode === 'overlay') {
    const template = await getPdfTemplate('sarana_kosong');
    if (template) {
      const fields = buildSaranaFields(pg, pengaturan);
      const bytes = await fillOverlayTemplate(template.bytes, pengaturan.pdfKoordinatSarana, fields, false);
      downloadBytes(bytes, `Form_Sarana_${safeName}.pdf`);
      return 'overlay';
    }
  }
  const bytes = await buildFallbackSarana(pg, pengaturan);
  downloadBytes(bytes, `Form_Sarana_${safeName}.pdf`);
  return 'resmi';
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
      `PERIODE: ${monthLabel.toUpperCase()}  |  SITE ${pengaturan.siteName} (${pengaturan.jobsite})  |  Keterangan: C = Cuti Approved, M = Menunggu, T = Target Onsite`,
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
        page.drawRectangle({ x: x + 0.5, y: y - 11.5, width: cellW - 1, height: 12, color: rgb(0.055, 0.435, 0.173) });
        page.drawText('C', { x: x + cellW / 2 - 2.2, y: y - 8.5, size: 6, font: bold, color: rgb(1, 1, 1) });
      } else if (code === 'M') {
        page.drawRectangle({ x: x + 0.5, y: y - 11.5, width: cellW - 1, height: 12, color: rgb(0.95, 0.78, 0.35) });
        page.drawText('M', { x: x + cellW / 2 - 2.5, y: y - 8.5, size: 6, font: bold, color: ink });
      } else if (code === 'T') {
        page.drawRectangle({ x: x + 0.5, y: y - 11.5, width: cellW - 1, height: 12, color: rgb(0.012, 0.412, 0.631) });
        page.drawText('T', { x: x + cellW / 2 - 2, y: y - 8.5, size: 6, font: bold, color: rgb(1, 1, 1) });
      }
    });
    y -= 13;
  }

  downloadBytes(await pdf.save(), `Roster_Cuti_${matrix.year}_${String(matrix.month).padStart(2, '0')}.pdf`);
}

