import * as XLSX from 'xlsx';
import type { Karyawan, RiwayatCuti } from '../types/cuti';
import { normalizeExcelDate } from './dateUtils';
import { normalizeStatusRiwayat } from './kalkulasi';

function normKey(k: string): string {
  return k.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function pickValue(row: Record<string, unknown>, candidates: string[]): unknown {
  const map = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    map.set(normKey(k), v);
  }
  for (const c of candidates) {
    const val = map.get(normKey(c));
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }
  return '';
}

export interface ParseResult<T> {
  rows: T[];
  skipped: number;
  ignoredSensitiveColumns: string[];
  sheetName: string;
  warnings: string[];
}

const SENSITIVE_KEYWORDS = [
  'ktp', 'nikktp', 'noktp', 'kk', 'nokk', 'npwp', 'rekening', 'bank', 'bpjs', 'agama', 'religion', 'alamat', 'address',
];

/** Membaca data_karyawan.xlsx di browser — HANYA menyimpan 13 kolom yang diizinkan */
export async function parseKaryawanExcel(file: File): Promise<ParseResult<Karyawan>> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const sheetName = wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const ignoredSensitiveColumns: string[] = [];
  if (rawRows.length > 0) {
    for (const col of Object.keys(rawRows[0])) {
      const nk = normKey(col);
      if (nk === 'nik') continue;
      if (SENSITIVE_KEYWORDS.some((kw) => nk.includes(kw))) {
        ignoredSensitiveColumns.push(col);
      }
    }
  }

  const warnings: string[] = [];
  const rows: Karyawan[] = [];
  const seenNik = new Set<string>();
  let skipped = 0;

  rawRows.forEach((raw, idx) => {
    const nik = String(pickValue(raw, ['NIK', 'No Induk', 'Employee ID'])).trim();
    const name = String(pickValue(raw, ['Name', 'Nama', 'Nama Karyawan', 'Full Name'])).trim();
    if (!nik || !name) {
      skipped += 1;
      return;
    }
    if (seenNik.has(nik)) {
      warnings.push(`Baris ${idx + 2}: NIK ganda (${nik}), memakai data pertama.`);
      skipped += 1;
      return;
    }
    seenNik.add(nik);

    const dohRaw = pickValue(raw, ['DOH', 'Date of Hire', 'Tanggal Masuk', 'Join Date']);
    const doh = normalizeExcelDate(dohRaw);
    if (!doh && dohRaw) {
      warnings.push(`Baris ${idx + 2} (${nik}): format DOH "${String(dohRaw)}" tidak dikenali.`);
    }

    rows.push({
      nik,
      name,
      jobTitle: String(pickValue(raw, ['Job Title', 'Jabatan', 'Position'])).trim(),
      department: String(pickValue(raw, ['Department', 'Departemen', 'Dept'])).trim() || 'Umum',
      section: String(pickValue(raw, ['Section', 'Seksi', 'Sub Dept'])).trim(),
      level: String(pickValue(raw, ['Level', 'Jabatan Level', 'Grade'])).trim() || 'Non Staff',
      golongan: String(pickValue(raw, ['Golongan', 'Gol'])).trim(),
      doh: doh || '',
      poh: String(pickValue(raw, ['POH', 'Point of Hire', 'Penerimaan'])).trim(),
      area: String(pickValue(raw, ['Area', 'Site', 'Lokasi'])).trim(),
      phone: String(pickValue(raw, ['Phone', 'No Telp', 'No HP', 'Telepon', 'Phone Number'])).trim(),
      emergencyNama1: String(
        pickValue(raw, ['Emergency Nama 1', 'Emergency Name 1', 'Kontak Darurat 1', 'Nama Emergency 1'])
      ).trim(),
      emergencyTelepon1: String(
        pickValue(raw, ['Emergency Telepon 1', 'Emergency Phone 1', 'Telp Darurat 1', 'No Emergency 1'])
      ).trim(),
    });
  });

  return {
    rows,
    skipped,
    ignoredSensitiveColumns,
    sheetName,
    warnings: warnings.slice(0, 20),
  };
}

/** Membaca data_cuti_terakhir.xlsx — header di baris ke-2 (range: 1) */
export async function parseRiwayatCutiExcel(file: File, headerRow = 2): Promise<ParseResult<RiwayatCuti>> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const sheetName = wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    range: Math.max(0, headerRow - 1),
    defval: '',
  });

  const rows: RiwayatCuti[] = [];
  const seenKeys = new Set<string>();
  const warnings: string[] = [];
  let skipped = 0;

  rawRows.forEach((raw, idx) => {
    const nik = String(pickValue(raw, ['NIK', 'No Induk', 'Employee ID'])).trim();
    const requestDate = normalizeExcelDate(
      pickValue(raw, ['Request Date', 'Tanggal Pengajuan', 'Tgl Pengajuan', 'Req Date'])
    );
    const leaveDate = normalizeExcelDate(
      pickValue(raw, ['Leave Date', 'Mulai Cuti', 'Tanggal Mulai', 'Start Date'])
    );
    const onJob = normalizeExcelDate(
      pickValue(raw, ['On Job', 'Aktif Kembali', 'Tanggal Aktif', 'Return Date'])
    );
    const durasi = Number(pickValue(raw, ['Durasi', 'Duration', 'Total Hari', 'Total'])) || 0;
    const cutiTahunan = Number(pickValue(raw, ['Cuti Tahunan', 'Annual Leave', 'Tahunan'])) || 0;
    const rawStatus = String(pickValue(raw, ['Status', 'Approval Status'])).trim();
    const level = String(pickValue(raw, ['Level', 'Grade'])).trim();

    if (!nik || (!leaveDate && !onJob && !requestDate)) {
      skipped += 1;
      return;
    }

    const detKey = `rw_${nik}_${requestDate || 'na'}_${leaveDate || 'na'}_${durasi}`.replace(
      /[^a-zA-Z0-9._-]+/g,
      '_'
    );

    if (seenKeys.has(detKey)) {
      warnings.push(`Baris ${idx + headerRow + 1}: duplikat riwayat (${nik} / ${leaveDate}) dilewati.`);
      skipped += 1;
      return;
    }
    seenKeys.add(detKey);

    rows.push({
      id: detKey,
      nik,
      level,
      requestDate,
      leaveDate,
      onJob,
      durasi: Math.max(0, durasi),
      cutiTahunan: Math.max(0, cutiTahunan),
      status: normalizeStatusRiwayat(rawStatus),
      rawStatus: rawStatus || 'APPROVED',
      sumber: 'impor_excel',
    });
  });

  return {
    rows,
    skipped,
    ignoredSensitiveColumns: [],
    sheetName,
    warnings: warnings.slice(0, 20),
  };
}
