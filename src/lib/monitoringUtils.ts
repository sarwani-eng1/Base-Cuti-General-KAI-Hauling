import type {
  Karyawan,
  MonitoringCutiRow,
  PengajuanCuti,
  RiwayatCuti,
  StatusMonitoringOnsite,
} from '../types/cuti';
import { diffDaysISO, pad2, todayISO } from './dateUtils';

export const STATUS_MONITORING_META: Record<
  StatusMonitoringOnsite,
  { label: string; tone: 'emerald' | 'amber' | 'red' | 'blue' | 'slate' }
> = {
  BELUM_CUTI: { label: 'Belum Berangkat', tone: 'slate' },
  SEDANG_CUTI: { label: 'Sedang Cuti', tone: 'blue' },
  WAJIB_HARI_INI: { label: 'Hari Ini Wajib Onsite', tone: 'amber' },
  MUNDUR_ONSITE: { label: 'Mundur Onsite', tone: 'red' },
  ONSITE_SESUAI_JADWAL: { label: 'Onsite Sesuai Jadwal', tone: 'emerald' },
  ONSITE_MUNDUR: { label: 'Onsite Mundur', tone: 'red' },
  ONSITE_LEBIH_AWAL: { label: 'Onsite Lebih Awal', tone: 'emerald' },
};

function evaluateStatusAndReminder(
  mulaiCuti: string,
  targetOnsite: string,
  aktualOnsite: string,
  hariIni: string
): { status: StatusMonitoringOnsite; selisihHari: number; reminderLabel: string } {
  if (!targetOnsite) {
    return { status: 'BELUM_CUTI', selisihHari: 0, reminderLabel: 'Target belum diisi' };
  }

  // Jika aktual onsite sudah dicatat admin
  if (aktualOnsite) {
    const selisih = diffDaysISO(aktualOnsite, targetOnsite);
    if (selisih === 0) {
      return {
        status: 'ONSITE_SESUAI_JADWAL',
        selisihHari: 0,
        reminderLabel: 'Tepat sesuai jadwal',
      };
    }
    if (selisih > 0) {
      return {
        status: 'ONSITE_MUNDUR',
        selisihHari: selisih,
        reminderLabel: `Mundur ${selisih} hari`,
      };
    }
    return {
      status: 'ONSITE_LEBIH_AWAL',
      selisihHari: selisih,
      reminderLabel: `Lebih awal ${Math.abs(selisih)} hari`,
    };
  }

  // Belum dicatat aktual onsite -> hitung pengingat terhadap hari ini
  if (mulaiCuti && hariIni < mulaiCuti) {
    const keBerangkat = diffDaysISO(mulaiCuti, hariIni);
    return {
      status: 'BELUM_CUTI',
      selisihHari: diffDaysISO(hariIni, targetOnsite),
      reminderLabel: `Berangkat ${keBerangkat} hr lagi`,
    };
  }

  const diffTodayTarget = diffDaysISO(hariIni, targetOnsite);
  if (diffTodayTarget < 0) {
    return {
      status: 'SEDANG_CUTI',
      selisihHari: diffTodayTarget,
      reminderLabel: `Remind ${Math.abs(diffTodayTarget)} hari lagi onsite`,
    };
  }
  if (diffTodayTarget === 0) {
    return {
      status: 'WAJIB_HARI_INI',
      selisihHari: 0,
      reminderLabel: 'Hari ini wajib onsite',
    };
  }
  return {
    status: 'MUNDUR_ONSITE',
    selisihHari: diffTodayTarget,
    reminderLabel: `Lewat ${diffTodayTarget} hari dari jadwal`,
  };
}

/**
 * Menggabungkan pengajuan APPROVED dan riwayat cuti APPROVED menjadi baris Monitoring Cuti
 * dengan reminder waktu menuju tanggal onsite & status sesuai jadwal / mundur onsite.
 */
export function buildMonitoringRows(
  karyawanList: Karyawan[],
  pengajuanList: PengajuanCuti[],
  riwayatList: RiwayatCuti[],
  hariIni = todayISO()
): MonitoringCutiRow[] {
  const byNik = new Map<string, Karyawan>();
  for (const k of karyawanList) {
    byNik.set(k.nik.trim().toLowerCase(), k);
  }

  const seenKey = new Set<string>();
  const rows: MonitoringCutiRow[] = [];

  for (const pg of pengajuanList) {
    if (pg.status !== 'APPROVED') continue;
    const dedup = `${pg.nik.trim().toLowerCase()}__${pg.tanggalMulaiCuti}`;
    seenKey.add(dedup);
    const k = byNik.get(pg.nik.trim().toLowerCase());
    const ev = evaluateStatusAndReminder(
      pg.tanggalMulaiCuti,
      pg.tanggalAktif,
      pg.aktualOnsite || '',
      hariIni
    );

    rows.push({
      id: `pg_${pg.id}`,
      sumber: 'pengajuan',
      pengajuanId: pg.id,
      nik: pg.nik,
      nama: pg.karyawanSnapshot?.name || k?.name || 'NIK Belum Terdaftar',
      department: pg.karyawanSnapshot?.department || k?.department || '-',
      level: pg.karyawanSnapshot?.level || k?.level || '-',
      nomorSurat: pg.nomorSurat || '-',
      jenisCuti: pg.jenisCuti.join(' + '),
      mulaiCuti: pg.tanggalMulaiCuti,
      targetOnsite: pg.tanggalAktif,
      aktualOnsite: pg.aktualOnsite || '',
      catatanOnsite: pg.catatanOnsite || '',
      selisihHari: ev.selisihHari,
      reminderLabel: ev.reminderLabel,
      statusOnsite: ev.status,
      durasi: pg.totalHari,
      pengajuanRef: pg,
    });
  }

  for (const rw of riwayatList) {
    if (rw.status !== 'APPROVED') continue;
    const dedup = `${rw.nik.trim().toLowerCase()}__${rw.leaveDate}`;
    if (seenKey.has(dedup)) continue;
    seenKey.add(dedup);
    const k = byNik.get(rw.nik.trim().toLowerCase());
    const ev = evaluateStatusAndReminder(rw.leaveDate, rw.onJob, '', hariIni);

    rows.push({
      id: `rw_${rw.id}`,
      sumber: 'riwayat',
      nik: rw.nik,
      nama: k?.name || rw.nik,
      department: k?.department || '-',
      level: rw.level || k?.level || '-',
      nomorSurat: 'Impor Excel',
      jenisCuti: rw.cutiTahunan > 0 ? 'Periodik + Tahunan' : 'Periodik',
      mulaiCuti: rw.leaveDate,
      targetOnsite: rw.onJob,
      aktualOnsite: '',
      catatanOnsite: '',
      selisihHari: ev.selisihHari,
      reminderLabel: ev.reminderLabel,
      statusOnsite: ev.status,
      durasi: rw.durasi,
    });
  }

  // Prioritaskan: Mundur onsite / wajib hari ini -> sedang cuti -> belum cuti -> sudah selesai
  const priority: Record<StatusMonitoringOnsite, number> = {
    MUNDUR_ONSITE: 1,
    WAJIB_HARI_INI: 2,
    SEDANG_CUTI: 3,
    BELUM_CUTI: 4,
    ONSITE_MUNDUR: 5,
    ONSITE_SESUAI_JADWAL: 6,
    ONSITE_LEBIH_AWAL: 7,
  };

  return rows.sort((a, b) => {
    const pa = priority[a.statusOnsite];
    const pb = priority[b.statusOnsite];
    if (pa !== pb) return pa - pb;
    return a.targetOnsite < b.targetOnsite ? 1 : -1;
  });
}

/** Kode sel untuk kalender Roster Cuti */
export type RosterCellCode = 'O' | 'C' | 'M' | 'T' | 'L';

export interface RosterRow {
  karyawan: Karyawan;
  days: RosterCellCode[]; // panjang = jumlah hari dalam bulan (index 0 = tgl 1)
  totalCutiHari: number;
  totalMenungguHari: number;
  totalTelatHari: number;
}

export interface RosterMatrixResult {
  year: number;
  month: number; // 1..12
  daysInMonth: number;
  rows: RosterRow[];
  dailyCounts: { cuti: number; menunggu: number; target: number; telat: number; onsite: number }[];
}

export function getMonthDays(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function buildRosterMatrix(
  karyawanList: Karyawan[],
  pengajuanList: PengajuanCuti[],
  riwayatList: RiwayatCuti[],
  year: number,
  month: number,
  hariIni = todayISO()
): RosterMatrixResult {
  const daysInMonth = getMonthDays(year, month);
  const ymPrefix = `${year}-${pad2(month)}`;
  const monthStart = `${ymPrefix}-01`;
  const monthEnd = `${ymPrefix}-${pad2(daysInMonth)}`;

  // Kelompokkan event cuti per NIK
  const eventsByNik = new Map<
    string,
    { start: string; end: string; target: string; status: 'APPROVED' | 'WAITING'; aktual?: string }[]
  >();

  const pushEvent = (
    nik: string,
    start: string,
    end: string,
    target: string,
    status: 'APPROVED' | 'WAITING',
    aktual?: string
  ) => {
    if (!nik || !start) return;
    const key = nik.trim().toLowerCase();
    if (!eventsByNik.has(key)) eventsByNik.set(key, []);
    eventsByNik.get(key)!.push({ start, end, target, status, aktual });
  };

  for (const pg of pengajuanList) {
    if (pg.status === 'REJECTED') continue;
    pushEvent(
      pg.nik,
      pg.tanggalMulaiCuti,
      pg.tanggalAktif || pg.tanggalMulaiCuti,
      pg.tanggalAktif || '',
      pg.status === 'APPROVED' ? 'APPROVED' : 'WAITING',
      pg.aktualOnsite
    );
  }

  for (const rw of riwayatList) {
    if (rw.status === 'REJECTED' || rw.status === 'LAINNYA') continue;
    pushEvent(
      rw.nik,
      rw.leaveDate,
      rw.onJob || rw.leaveDate,
      rw.onJob || '',
      rw.status === 'APPROVED' ? 'APPROVED' : 'WAITING'
    );
  }

  const dailyCounts = Array.from({ length: daysInMonth }, () => ({
    cuti: 0,
    menunggu: 0,
    target: 0,
    telat: 0,
    onsite: 0,
  }));

  const rows: RosterRow[] = karyawanList.map((k) => {
    const days: RosterCellCode[] = Array.from({ length: daysInMonth }, () => 'O');
    const evs = eventsByNik.get(k.nik.trim().toLowerCase()) || [];

    for (const ev of evs) {
      // Cepat lewati event yang di luar bulan ini (kecuali terlambat onsite)
      const isLateOpen = ev.status === 'APPROVED' && !ev.aktual && ev.target && ev.target < hariIni;
      if (ev.end < monthStart && !isLateOpen) continue;
      if (ev.start > monthEnd) continue;

      for (let d = 1; d <= daysInMonth; d += 1) {
        const iso = `${ymPrefix}-${pad2(d)}`;
        const idx = d - 1;

        if (ev.status === 'APPROVED') {
          if (ev.target && iso === ev.target) {
            days[idx] = 'T';
          } else if (iso >= ev.start && iso < ev.end) {
            days[idx] = 'C';
          } else if (isLateOpen && iso > ev.target && iso <= hariIni) {
            if (days[idx] === 'O') days[idx] = 'L';
          }
        } else if (ev.status === 'WAITING') {
          if (iso >= ev.start && iso <= ev.end && days[idx] === 'O') {
            days[idx] = 'M';
          }
        }
      }
    }

    let totalCutiHari = 0;
    let totalMenungguHari = 0;
    let totalTelatHari = 0;

    days.forEach((code, idx) => {
      if (code === 'C') {
        totalCutiHari += 1;
        dailyCounts[idx].cuti += 1;
      } else if (code === 'M') {
        totalMenungguHari += 1;
        dailyCounts[idx].menunggu += 1;
      } else if (code === 'T') {
        dailyCounts[idx].target += 1;
        dailyCounts[idx].onsite += 1;
      } else if (code === 'L') {
        totalTelatHari += 1;
        dailyCounts[idx].telat += 1;
      } else {
        dailyCounts[idx].onsite += 1;
      }
    });

    return {
      karyawan: k,
      days,
      totalCutiHari,
      totalMenungguHari,
      totalTelatHari,
    };
  });

  return { year, month, daysInMonth, rows, dailyCounts };
}

export const NAMA_BULAN_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
