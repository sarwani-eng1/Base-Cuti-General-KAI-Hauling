import type {
  KalkulasiCutiResult,
  Karyawan,
  KodePeringatan,
  Pengaturan,
  RiwayatCuti,
} from '../types/cuti';
import {
  addDaysISO,
  anniversaryInYear,
  diffDaysISO,
  hitungMasaKerja,
  parseISODate,
  todayISO,
} from './dateUtils';

export function isStaffOrManager(level: string | undefined): boolean {
  const normalized = (level || '').trim().toLowerCase();
  if (!normalized) return false;
  if (normalized.includes('non staff') || normalized.includes('non-staff') || normalized.includes('nonstaff')) {
    return false;
  }
  return normalized.includes('staff') || normalized.includes('manager') || normalized.includes('mgr');
}

export function normalizeStatusRiwayat(rawStatus: string): RiwayatCuti['status'] {
  const s = (rawStatus || '').trim().toLowerCase();
  if (s === 'approved' || s === 'approve' || s === 'disetujui') return 'APPROVED';
  if (s.startsWith('waiting') || s.includes('menunggu') || s === 'pending') return 'WAITING';
  if (s === 'rejected' || s === 'reject' || s === 'ditolak') return 'REJECTED';
  return 'LAINNYA';
}

export interface HitungCutiInput {
  karyawan?: Partial<Karyawan> | null;
  nikDitemukan: boolean;
  penggantiDitemukan?: boolean;
  nikPengganti?: string;
  riwayatList: RiwayatCuti[];
  tanggalPengajuan: string;
  tanggalMulaiCuti: string;
  hariPeriodik: number;
  hariTahunan: number;
  hariIjinMelahirkan: number;
  hariPerjalanan: number;
  pengaturan: Pick<
    Pengaturan,
    'siklusNonStaff' | 'siklusStaff' | 'hakPeriodik' | 'hariPerjalananStandar' | 'hakTahunan' | 'batasHariPengajuan'
  >;
  hariIni?: string;
  excludePengajuanId?: string;
  adaMenungguLain?: boolean;
}

/**
 * Mesin kalkulasi cuti PT. Karunia Armada Indonesia (IPR-SYR / IP-Hauling).
 * Mengimplementasikan seluruh aturan bisnis bagian 4 secara deterministik.
 */
export function hitungCutiKaryawan(input: HitungCutiInput): KalkulasiCutiResult {
  const today = input.hariIni || todayISO();
  const tglAjuan = input.tanggalPengajuan || today;
  const tglMulai = input.tanggalMulaiCuti || tglAjuan;
  const doh = input.karyawan?.doh || '';
  const level = input.karyawan?.level || '';
  const staff = isStaffOrManager(level);
  const siklusHari = staff ? input.pengaturan.siklusStaff : input.pengaturan.siklusNonStaff;

  const peringatan: KodePeringatan[] = [];
  if (!input.nikDitemukan) {
    peringatan.push('NIK_TIDAK_DITEMUKAN');
  }
  if (input.nikPengganti && input.penggantiDitemukan === false) {
    peringatan.push('PENGGANTI_TIDAK_DITEMUKAN');
  }

  // 1. Tanggal On Site Terakhir = On Job paling akhir dari APPROVED yang <= hari ini; fallback ke DOH
  const approvedPast = input.riwayatList
    .filter((r) => r.status === 'APPROVED' && r.onJob && r.onJob <= today)
    .sort((a, b) => (a.onJob < b.onJob ? 1 : a.onJob > b.onJob ? -1 : 0));

  let onSiteTerakhir = doh || tglAjuan;
  let sumberOnSite: KalkulasiCutiResult['sumberOnSite'] = 'doh';
  if (approvedPast.length > 0) {
    onSiteTerakhir = approvedPast[0].onJob;
    sumberOnSite = 'riwayat_approved';
  }

  // 2. Jumlah Hari Kerja Aktif = tanggal pengajuan - On Site Terakhir (hari kalender)
  const hariKerjaAktif = diffDaysISO(tglAjuan, onSiteTerakhir);

  // 3. Jatuh tempo cuti periodik = On Site Terakhir + 90 (Non Staff) / 60 (Staff & Manager)
  const jatuhTempoPeriodik = addDaysISO(onSiteTerakhir, siklusHari);

  // 4. Maju / Mundur: bandingkan tanggal mulai cuti vs jatuh tempo periodik
  const selisihPeriodikHari = diffDaysISO(tglMulai, jatuhTempoPeriodik);
  const majuMundur: KalkulasiCutiResult['majuMundur'] =
    selisihPeriodikHari < 0 ? 'Maju' : selisihPeriodikHari > 0 ? 'Mundur' : 'Tepat';

  // 5. Masa Kerja = selisih DOH dengan tanggal pengajuan
  const masaKerja = doh
    ? hitungMasaKerja(doh, tglAjuan)
    : { tahun: 0, bulan: 0, hari: 0, label: '-' };

  // 6. Jatuh tempo cuti tahunan & periode ulang tahun masuk berjalan
  let jatuhTempoTahunan = '';
  let periodeTahunanMulai = '';
  let periodeTahunanAkhir = '';
  const sudahBerhakTahunan = Boolean(doh && masaKerja.tahun >= 1);

  if (doh && parseISODate(doh)) {
    const refYear = Number(tglAjuan.slice(0, 4));
    const annivThisYear = anniversaryInYear(doh, refYear);
    if (!sudahBerhakTahunan) {
      // Hak pertama muncul tepat 1 tahun setelah DOH
      const dohYear = Number(doh.slice(0, 4));
      jatuhTempoTahunan = anniversaryInYear(doh, dohYear + 1);
      periodeTahunanMulai = doh;
      periodeTahunanAkhir = addDaysISO(jatuhTempoTahunan, -1);
    } else if (tglAjuan >= annivThisYear) {
      periodeTahunanMulai = annivThisYear;
      jatuhTempoTahunan = anniversaryInYear(doh, refYear + 1);
      periodeTahunanAkhir = addDaysISO(jatuhTempoTahunan, -1);
    } else {
      periodeTahunanMulai = anniversaryInYear(doh, refYear - 1);
      jatuhTempoTahunan = annivThisYear;
      periodeTahunanAkhir = addDaysISO(annivThisYear, -1);
    }
  }

  // 7. Sisa cuti tahunan = max(0, 12 - terpakai APPROVED dalam periode berjalan - diajukan sekarang)
  const terpakaiTahunanBerjalan = sudahBerhakTahunan
    ? input.riwayatList
        .filter(
          (r) =>
            r.status === 'APPROVED' &&
            r.cutiTahunan > 0 &&
            r.leaveDate >= periodeTahunanMulai &&
            r.leaveDate <= periodeTahunanAkhir
        )
        .reduce((acc, r) => acc + (Number(r.cutiTahunan) || 0), 0)
    : 0;

  const hakTahunanAktif = sudahBerhakTahunan ? input.pengaturan.hakTahunan : 0;
  const sisaTahunanSebelum = Math.max(0, hakTahunanAktif - terpakaiTahunanBerjalan);
  const diajukanTahunan = Math.max(0, Number(input.hariTahunan) || 0);
  const sisaTahunanSesudah = Math.max(0, sisaTahunanSebelum - diajukanTahunan);

  if (!sudahBerhakTahunan && diajukanTahunan > 0) {
    peringatan.push('MASA_KERJA_BELUM_1_TAHUN');
  } else if (sudahBerhakTahunan && diajukanTahunan > sisaTahunanSebelum) {
    peringatan.push('SISA_TAHUNAN_HABIS');
  }

  // 8. Tanggal Aktif = tanggal mulai cuti + total hari
  const totalHari =
    Math.max(0, Number(input.hariPeriodik) || 0) +
    diajukanTahunan +
    Math.max(0, Number(input.hariIjinMelahirkan) || 0) +
    Math.max(0, Number(input.hariPerjalanan) || 0);
  const tanggalAktif = addDaysISO(tglMulai, totalHari);

  // 9. Peringatan pengajuan kurang dari 14 hari sebelum cuti
  const selisihHariPengajuan = diffDaysISO(tglMulai, tglAjuan);
  const batas = input.pengaturan.batasHariPengajuan || 14;
  if (selisihHariPengajuan < batas) {
    peringatan.push('KURANG_14_HARI');
  }

  // 10. Peringatan pengajuan ganda (Waiting ... di riwayat atau MENUNGGU di pengajuanCuti)
  const adaWaitingRiwayat = input.riwayatList.some((r) => r.status === 'WAITING');
  const adaPengajuanGanda = Boolean(adaWaitingRiwayat || input.adaMenungguLain);
  if (adaPengajuanGanda) {
    peringatan.push('PENGAJUAN_GANDA');
  }

  return {
    isStaffLevel: staff,
    siklusHari,
    onSiteTerakhir,
    sumberOnSite,
    hariKerjaAktif,
    jatuhTempoPeriodik,
    majuMundur,
    selisihPeriodikHari,
    jatuhTempoTahunan,
    periodeTahunanMulai,
    periodeTahunanAkhir,
    sudahBerhakTahunan,
    terpakaiTahunanBerjalan,
    hakTahunanAktif,
    sisaTahunanSebelum,
    sisaTahunanSesudah,
    tanggalAktif,
    totalHari,
    selisihHariPengajuan,
    masaKerja,
    adaPengajuanGanda,
    peringatan,
  };
}

/** Hitung status jatuh tempo seorang karyawan untuk halaman Jatuh Tempo */
export interface StatusJatuhTempoKaryawan {
  karyawan: Karyawan;
  kalkulasi: KalkulasiCutiResult;
  sisaHariPeriodik: number;
  sisaHariTahunan: number;
  statusPeriodik: 'LEWAT' | 'SEGERA' | 'AMAN';
  statusTahunan: 'LEWAT' | 'SEGERA' | 'AMAN' | 'BELUM_BERHAK';
  onSiteTerakhir: string;
}

export function evaluasiJatuhTempoKaryawan(
  karyawan: Karyawan,
  riwayat: RiwayatCuti[],
  pengaturan: Pengaturan,
  hariIni?: string
): StatusJatuhTempoKaryawan {
  const today = hariIni || todayISO();
  const kalkulasi = hitungCutiKaryawan({
    karyawan,
    nikDitemukan: true,
    riwayatList: riwayat,
    tanggalPengajuan: today,
    tanggalMulaiCuti: today,
    hariPeriodik: pengaturan.hakPeriodik,
    hariTahunan: 0,
    hariIjinMelahirkan: 0,
    hariPerjalanan: pengaturan.hariPerjalananStandar,
    pengaturan,
    hariIni: today,
  });

  const sisaHariPeriodik = diffDaysISO(kalkulasi.jatuhTempoPeriodik, today);
  const statusPeriodik =
    sisaHariPeriodik < 0 ? 'LEWAT' : sisaHariPeriodik <= 30 ? 'SEGERA' : 'AMAN';

  const sisaHariTahunan = kalkulasi.jatuhTempoTahunan
    ? diffDaysISO(kalkulasi.jatuhTempoTahunan, today)
    : 9999;

  let statusTahunan: StatusJatuhTempoKaryawan['statusTahunan'] = 'BELUM_BERHAK';
  if (kalkulasi.sudahBerhakTahunan) {
    statusTahunan =
      sisaHariTahunan < 0 ? 'LEWAT' : sisaHariTahunan <= 30 ? 'SEGERA' : 'AMAN';
  }

  return {
    karyawan,
    kalkulasi,
    sisaHariPeriodik,
    sisaHariTahunan,
    statusPeriodik,
    statusTahunan,
    onSiteTerakhir: kalkulasi.onSiteTerakhir,
  };
}

/** Format nomor surat KODE_DEPT/NNN/MM-YYYY/IP-Hauling */
export function formatNomorSurat(
  kodeDept: string,
  urutan: number,
  tanggalPengajuanISO: string,
  jobsite = 'IP-Hauling'
): string {
  const cleanKode = (kodeDept || 'UMUM').trim().toUpperCase();
  const seq = String(urutan).padStart(3, '0');
  const tahun = tanggalPengajuanISO.slice(0, 4);
  const bulan = tanggalPengajuanISO.slice(5, 7);
  return `${cleanKode}/${seq}/${bulan}-${tahun}/${jobsite}`;
}

/** Cari kode departemen dari peta Pengaturan */
export function resolveKodeDepartemen(
  department: string | undefined,
  kodeDepartemen: Record<string, string>
): string {
  if (!department) return 'GEN';
  const exact = kodeDepartemen[department];
  if (exact) return exact.trim().toUpperCase();
  const lowerTarget = department.trim().toLowerCase();
  for (const [key, val] of Object.entries(kodeDepartemen)) {
    if (key.trim().toLowerCase() === lowerTarget && val.trim()) {
      return val.trim().toUpperCase();
    }
  }
  return department
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 6) || 'GEN';
}

/** 3 kasus uji baku untuk verifikasi manual (1 Staff, 1 Non Staff, 1 tanpa riwayat cuti) */
export interface SkenarioUjiCuti {
  id: string;
  judul: string;
  deskripsi: string;
  karyawan: Karyawan;
  riwayat: RiwayatCuti[];
  tanggalPengajuan: string;
  tanggalMulaiCuti: string;
  hariPeriodik: number;
  hariTahunan: number;
  hariIjinMelahirkan: number;
  hariPerjalanan: number;
  hasilManual: string[];
}

export function getSkenarioUjiBaku(pengaturan: Pengaturan): SkenarioUjiCuti[] {
  const refToday = '2026-12-21';
  const staffKaryawan: Karyawan = {
    nik: 'KAI-STF-001',
    name: 'Budi Santoso',
    jobTitle: 'Supervisor Plant',
    department: 'Plant - Hauling',
    section: 'Maintenance',
    level: 'Staff',
    golongan: 'IV-A',
    doh: '2024-06-20',
    poh: 'Balikpapan',
    area: 'IPR-SYR',
    phone: '081234567801',
    emergencyNama1: 'Siti Aminah',
    emergencyTelepon1: '081234567899',
  };
  const staffRiwayat: RiwayatCuti[] = [
    {
      id: 'uji-stf-1',
      nik: 'KAI-STF-001',
      level: 'Staff',
      requestDate: '2026-09-25',
      leaveDate: '2026-10-10',
      onJob: '2026-10-26',
      durasi: 16,
      cutiTahunan: 3,
      status: 'APPROVED',
      rawStatus: 'APPROVED',
      sumber: 'impor_excel',
    },
  ];

  const nonStaffKaryawan: Karyawan = {
    nik: 'KAI-NST-002',
    name: 'Rudi Hartono',
    jobTitle: 'Operator Hauling DT',
    department: 'Production - Hauling',
    section: 'Hauling Shift A',
    level: 'Non Staff',
    golongan: 'II-C',
    doh: '2023-02-28',
    poh: 'Banjarmasin',
    area: 'IPR-SYR',
    phone: '081345678902',
    emergencyNama1: 'Dewi Lestari',
    emergencyTelepon1: '081345678988',
  };
  const nonStaffRiwayat: RiwayatCuti[] = [
    {
      id: 'uji-nst-1',
      nik: 'KAI-NST-002',
      level: 'Non Staff',
      requestDate: '2026-08-20',
      leaveDate: '2026-09-05',
      onJob: '2026-09-21',
      durasi: 16,
      cutiTahunan: 4,
      status: 'APPROVED',
      rawStatus: 'APPROVED',
      sumber: 'impor_excel',
    },
    {
      id: 'uji-nst-2',
      nik: 'KAI-NST-002',
      level: 'Non Staff',
      requestDate: '2026-11-10',
      leaveDate: '2026-11-25',
      onJob: '2026-12-11',
      durasi: 16,
      cutiTahunan: 5,
      status: 'REJECTED',
      rawStatus: 'REJECTED',
      sumber: 'impor_excel',
    },
    {
      id: 'uji-nst-3',
      nik: 'KAI-NST-002',
      level: 'Non Staff',
      requestDate: '2026-12-10',
      leaveDate: '2026-12-28',
      onJob: '2027-01-13',
      durasi: 16,
      cutiTahunan: 0,
      status: 'WAITING',
      rawStatus: 'Waiting Manager',
      sumber: 'impor_excel',
    },
  ];

  const baruKaryawan: Karyawan = {
    nik: 'KAI-NEW-003',
    name: 'Andi Saputra',
    jobTitle: 'Helper Mechanic',
    department: 'Plant - Hauling',
    section: 'Workshop',
    level: 'Non Staff',
    golongan: 'I-B',
    doh: '2026-09-15',
    poh: 'Samarinda',
    area: 'IPR-SYR',
    phone: '085212345603',
    emergencyNama1: 'Hendra Saputra',
    emergencyTelepon1: '085212345699',
  };

  return [
    {
      id: 'kasus-staff',
      judul: 'Kasus 1 — Karyawan Staff (Siklus 60 Hari)',
      deskripsi:
        'Memiliki 1 riwayat APPROVED (On Job 26/10/2026, cuti tahunan 3 hari). Mengajukan 14 hari periodik + 2 hari tahunan + 2 hari perjalanan dengan jeda < 14 hari.',
      karyawan: staffKaryawan,
      riwayat: staffRiwayat,
      tanggalPengajuan: refToday,
      tanggalMulaiCuti: '2026-12-30',
      hariPeriodik: pengaturan.hakPeriodik,
      hariTahunan: 2,
      hariIjinMelahirkan: 0,
      hariPerjalanan: pengaturan.hariPerjalananStandar,
      hasilManual: [
        'On Site Terakhir = 26/10/2026 (dari riwayat APPROVED)',
        `Jatuh Tempo Periodik = 26/10/2026 + ${pengaturan.siklusStaff} hari = ${addDaysISO('2026-10-26', pengaturan.siklusStaff)}`,
        'Hari Kerja Aktif = 21/12/2026 - 26/10/2026 = 56 hari kalender',
        'Maju/Mundur: mulai 30/12/2026 vs jatuh tempo 25/12/2026 → Mundur (+5 hari)',
        `Sisa Tahunan = ${pengaturan.hakTahunan} - 3 (terpakai) - 2 (diajukan) = ${Math.max(0, pengaturan.hakTahunan - 5)} hari`,
        'Peringatan aktif: Diajukan < 14 hari (selisih hanya 9 hari)',
      ],
    },
    {
      id: 'kasus-non-staff',
      judul: 'Kasus 2 — Karyawan Non Staff (Siklus 90 Hari + REJECTED + Waiting)',
      deskripsi:
        'Memiliki 1 APPROVED (On Job 21/09/2026), 1 REJECTED (wajib diabaikan), dan 1 Waiting Manager (wajib memicu peringatan pengajuan ganda).',
      karyawan: nonStaffKaryawan,
      riwayat: nonStaffRiwayat,
      tanggalPengajuan: refToday,
      tanggalMulaiCuti: '2026-12-18',
      hariPeriodik: pengaturan.hakPeriodik,
      hariTahunan: 2,
      hariIjinMelahirkan: 0,
      hariPerjalanan: pengaturan.hariPerjalananStandar,
      hasilManual: [
        'On Site Terakhir = 21/09/2026 (riwayat REJECTED & Waiting tidak dihitung)',
        `Jatuh Tempo Periodik = 21/09/2026 + ${pengaturan.siklusNonStaff} hari = ${addDaysISO('2026-09-21', pengaturan.siklusNonStaff)}`,
        'Hari Kerja Aktif = 21/12/2026 - 21/09/2026 = 91 hari kalender',
        'Maju/Mundur: mulai 18/12/2026 vs 20/12/2026 → Maju (-2 hari)',
        `Sisa Tahunan = ${pengaturan.hakTahunan} - 4 (APPROVED saja) - 2 (diajukan) = ${Math.max(0, pengaturan.hakTahunan - 6)} hari (REJECTED 5 hari diabaikan)`,
        'Peringatan aktif: Pengajuan Ganda (ada Waiting Manager) & Diajukan < 14 hari',
      ],
    },
    {
      id: 'kasus-tanpa-riwayat',
      judul: 'Kasus 3 — Karyawan Baru Tanpa Riwayat Cuti',
      deskripsi:
        'Belum pernah cuti sama sekali (On Site Terakhir = DOH 15/09/2026). Masa kerja < 1 tahun sehingga hak cuti tahunan = 0 dan sisa tidak boleh minus.',
      karyawan: baruKaryawan,
      riwayat: [],
      tanggalPengajuan: refToday,
      tanggalMulaiCuti: '2027-01-10',
      hariPeriodik: pengaturan.hakPeriodik,
      hariTahunan: 2,
      hariIjinMelahirkan: 0,
      hariPerjalanan: pengaturan.hariPerjalananStandar,
      hasilManual: [
        'On Site Terakhir = 15/09/2026 (menggunakan DOH karena belum pernah cuti)',
        `Jatuh Tempo Periodik = 15/09/2026 + ${pengaturan.siklusNonStaff} hari = ${addDaysISO('2026-09-15', pengaturan.siklusNonStaff)}`,
        'Masa Kerja per 21/12/2026 = 0 thn 3 bln 6 hr (belum 1 tahun)',
        'Hak Tahunan = 0 hari, Sisa Tahunan sesudah = 0 (tidak boleh minus)',
        'Jatuh Tempo Tahunan pertama = 15/09/2027',
        'Peringatan aktif: Masa kerja belum 1 tahun',
      ],
    },
  ];
}
