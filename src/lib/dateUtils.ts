import type { MasaKerjaResult } from '../types/cuti';

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function todayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function parseISODate(iso: string): Date | null {
  if (!iso || typeof iso !== 'string') return null;
  const match = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return date;
}

export function dateToISO(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

/** Mengubah dd/mm/yyyy atau yyyy-mm-dd atau serial Excel ke YYYY-MM-DD */
export function normalizeExcelDate(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    // Excel serial date (epoch 1899-12-30)
    const utcMs = Math.round((value - 25569) * 86400 * 1000);
    const dt = new Date(utcMs);
    if (!Number.isNaN(dt.getTime())) {
      return dateToISO(dt);
    }
    return '';
  }

  const raw = String(value).trim();
  if (!raw || raw === '-' || raw.toLowerCase() === 'null') return '';

  // Format yyyy-mm-dd
  const isoMatch = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    const candidate = `${y}-${pad2(m)}-${pad2(d)}`;
    return parseISODate(candidate) ? candidate : '';
  }

  // Format dd/mm/yyyy (utama untuk riwayat cuti)
  const dmyMatch = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    const candidate = `${y}-${pad2(m)}-${pad2(d)}`;
    return parseISODate(candidate) ? candidate : '';
  }

  return '';
}

export function formatIDDate(iso: string | undefined): string {
  const dt = iso ? parseISODate(iso) : null;
  if (!dt) return '-';
  return `${pad2(dt.getUTCDate())}/${pad2(dt.getUTCMonth() + 1)}/${dt.getUTCFullYear()}`;
}

export function formatLongIDDate(iso: string | undefined): string {
  const dt = iso ? parseISODate(iso) : null;
  if (!dt) return '-';
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  return `${pad2(dt.getUTCDate())} ${months[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
}

export function addDaysISO(iso: string, days: number): string {
  const dt = parseISODate(iso);
  if (!dt) return '';
  dt.setUTCDate(dt.getUTCDate() + Math.round(days));
  return dateToISO(dt);
}

/** Mengembalikan (a - b) dalam hari kalender */
export function diffDaysISO(aISO: string, bISO: string): number {
  const a = parseISODate(aISO);
  const b = parseISODate(bISO);
  if (!a || !b) return 0;
  const msPerDay = 86400 * 1000;
  return Math.round((a.getTime() - b.getTime()) / msPerDay);
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Mengambil tanggal ulang tahun masuk (DOH) pada tahun tertentu; 29 Feb -> 28 Feb di tahun biasa */
export function anniversaryInYear(dohISO: string, year: number): string {
  const doh = parseISODate(dohISO);
  if (!doh) return '';
  const month = doh.getUTCMonth() + 1;
  let day = doh.getUTCDate();
  if (month === 2 && day === 29 && !isLeapYear(year)) {
    day = 28;
  }
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** Hitung masa kerja eksak (tahun, bulan, hari) dari DOH ke tanggal acuan */
export function hitungMasaKerja(dohISO: string, refISO: string): MasaKerjaResult {
  const doh = parseISODate(dohISO);
  const ref = parseISODate(refISO);
  if (!doh || !ref || ref.getTime() < doh.getTime()) {
    return { tahun: 0, bulan: 0, hari: 0, label: '0 thn 0 bln 0 hr' };
  }

  let years = ref.getUTCFullYear() - doh.getUTCFullYear();
  let months = ref.getUTCMonth() - doh.getUTCMonth();
  let days = ref.getUTCDate() - doh.getUTCDate();

  if (days < 0) {
    months -= 1;
    const prevMonthEnd = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), 0));
    days += prevMonthEnd.getUTCDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  return {
    tahun: years,
    bulan: months,
    hari: days,
    label: `${years} thn ${months} bln ${days} hr`,
  };
}

export function getMonthYearKey(iso: string): string {
  const dt = parseISODate(iso);
  if (!dt) return '';
  return `${pad2(dt.getUTCMonth() + 1)}-${dt.getUTCFullYear()}`;
}
