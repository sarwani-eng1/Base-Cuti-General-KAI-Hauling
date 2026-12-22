export type AdminRole = 'superadmin' | 'admin';

export interface AdminUser {
  id: string;
  email: string;
  nama: string;
  role: AdminRole;
  aktif: boolean;
  catatan?: string;
  ditambahkanOleh?: string;
  createdAt: string;
  updatedAt?: string;
}

/** Kolom yang diambil dari data_karyawan.xlsx (tanpa KTP, KK, NPWP, rekening, BPJS, agama) */
export interface Karyawan {
  nik: string;
  name: string;
  jobTitle: string;
  department: string;
  section: string;
  level: string;
  golongan: string;
  doh: string; // YYYY-MM-DD
  poh: string;
  area: string;
  phone: string;
  alamat?: string;
  kecamatan?: string;
  kabupaten?: string;
  provinsi?: string;
  emergencyNama1: string;
  emergencyTelepon1: string;
  updatedAt?: string;
}

export function formatAlamatKaryawan(
  k: Pick<Partial<Karyawan>, 'alamat' | 'kecamatan' | 'kabupaten' | 'provinsi'> | null | undefined
): string {
  if (!k) return '';
  return [k.alamat, k.kecamatan, k.kabupaten, k.provinsi]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(', ');
}

export interface RiwayatCuti {
  id: string;
  nik: string;
  level: string;
  requestDate: string; // YYYY-MM-DD
  leaveDate: string; // YYYY-MM-DD
  onJob: string; // YYYY-MM-DD
  durasi: number; // total hari termasuk cuti tahunan
  cutiTahunan: number;
  status: 'APPROVED' | 'WAITING' | 'REJECTED' | 'LAINNYA';
  rawStatus: string;
  sumber: 'impor_excel';
  importedAt?: string;
}

export type StatusPengajuan = 'MENUNGGU' | 'APPROVED' | 'REJECTED';

export const STATUS_PENGAJUAN_LABEL: Record<StatusPengajuan, string> = {
  MENUNGGU: 'Menunggu Persetujuan',
  APPROVED: 'Disetujui (Approved)',
  REJECTED: 'Cancel',
};

export function isDeptHeadCategory(
  k?: Pick<Partial<Karyawan>, 'jobTitle' | 'level' | 'golongan'> | null
): boolean {
  if (!k) return false;
  const text = `${k.jobTitle || ''} ${k.level || ''} ${k.golongan || ''}`
    .toLowerCase()
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ');
  return /\b(dept\s*head|department\s*head|dep\s*head|head\s+of\s+dept|head\s+of\s+department|depthead)\b/.test(
    text
  );
}

export interface ApprovalStep {
  header: string;
  role: string;
}

export function getApprovalChain(
  k?: Pick<Partial<Karyawan>, 'name' | 'jobTitle' | 'level' | 'golongan'> | null
): { isDeptHead: boolean; steps: ApprovalStep[]; labelRingkas: string } {
  const isDeptHead = isDeptHeadCategory(k);
  const steps: ApprovalStep[] = [
    { header: 'Pemohon', role: k?.name?.trim() || 'Karyawan' },
    {
      header: 'Disetujui Oleh',
      role: isDeptHead ? 'Deputy Project Manager' : 'Dept Head Departement',
    },
    { header: 'Diketahui Oleh', role: 'Dept Head HC & GSF' },
    { header: 'Diketahui Oleh', role: 'Project Manager' },
  ];
  const labelRingkas = isDeptHead
    ? 'Deputy Project Manager → Dept Head HC & GSF → Project Manager'
    : 'Dept Head Departement → Dept Head HC & GSF → Project Manager';
  return { isDeptHead, steps, labelRingkas };
}

export type JenisCutiItem = 'Periodik' | 'Tahunan' | 'Ijin Istri Melahirkan';
export type JenisTiket = 'Sesuai POH' | 'Tidak Sesuai POH' | 'Pinjaman' | '';
export type RuteTiket = 'OW' | 'VV' | '';
export type KodePeringatan =
  | 'KURANG_14_HARI'
  | 'NIK_TIDAK_DITEMUKAN'
  | 'PENGGANTI_TIDAK_DITEMUKAN'
  | 'PENGAJUAN_GANDA'
  | 'SISA_TAHUNAN_HABIS'
  | 'MASA_KERJA_BELUM_1_TAHUN';

export interface SaranaLeg {
  travelTanggal: string;
  travelPukul: string;
  travelDari: string;
  travelTujuan: string;
  pesawatTanggal: string;
  pesawatPukul: string;
  pesawatDari: string;
  pesawatTujuan: string;
}

export interface MasaKerjaResult {
  tahun: number;
  bulan: number;
  hari: number;
  label: string;
}

export interface KalkulasiCutiResult {
  isStaffLevel: boolean;
  siklusHari: number;
  onSiteTerakhir: string; // YYYY-MM-DD
  sumberOnSite: 'riwayat_approved' | 'doh';
  hariKerjaAktif: number;
  jatuhTempoPeriodik: string; // YYYY-MM-DD
  majuMundur: 'Maju' | 'Mundur' | 'Tepat';
  selisihPeriodikHari: number; // negatif = maju, positif = mundur
  jatuhTempoTahunan: string; // YYYY-MM-DD
  periodeTahunanMulai: string; // YYYY-MM-DD
  periodeTahunanAkhir: string; // YYYY-MM-DD
  sudahBerhakTahunan: boolean;
  terpakaiTahunanBerjalan: number;
  hakTahunanAktif: number;
  sisaTahunanSebelum: number;
  sisaTahunanSesudah: number;
  tanggalAktif: string; // YYYY-MM-DD
  totalHari: number;
  selisihHariPengajuan: number; // tanggalMulai - tanggalPengajuan
  masaKerja: MasaKerjaResult;
  adaPengajuanGanda: boolean;
  peringatan: KodePeringatan[];
}

export interface PengajuanCuti {
  id: string;
  nomorSurat: string;
  urutanNomor: number;
  tahunNomor: number;
  tanggalPengajuan: string; // YYYY-MM-DD
  status: StatusPengajuan;
  sumber: 'google_form' | 'manual_admin';
  nik: string;
  nikDitemukan: boolean;
  karyawanSnapshot: Partial<Karyawan>;
  nikPengganti: string;
  penggantiDitemukan: boolean;
  penggantiSnapshot: Partial<Karyawan>;
  jenisCuti: JenisCutiItem[];
  tanggalMulaiCuti: string; // YYYY-MM-DD
  hariPeriodik: number;
  hariTahunan: number;
  hariIjinMelahirkan: number;
  hariPerjalanan: number;
  totalHari: number;
  tanggalAktif: string; // YYYY-MM-DD
  alasanPerubahan: string;
  lokasiTujuan: string;
  transportasi: string;
  fasilitasRumah: 'Ya' | 'Tidak' | '';
  alamatSaatCuti: string;
  telpSaatCuti: string;
  kepentingan: string;
  tanggalPemesananTiket: string;
  tanggalBerangkat: string;
  jurusan: string;
  jenisTiket: JenisTiket;
  ruteTiket: RuteTiket;
  plafonTiket: string;
  saranaBerangkat: SaranaLeg;
  saranaKembali: SaranaLeg;
  kalkulasi: KalkulasiCutiResult;
  peringatan: KodePeringatan[];
  googleFormResponseId: string;
  catatanAdmin: string;
  aktualOnsite?: string; // YYYY-MM-DD
  catatanOnsite?: string;
  kodeUnduh?: string;
  disetujuiOleh: string;
  disetujuiPada: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface DokumenSiapUnduh {
  kodeAkses: string;
  nik: string;
  nama: string;
  nomorSurat: string;
  siteName: string;
  jobsite: string;
  pengajuan: PengajuanCuti;
  publishedAt?: string;
}

export type StatusMonitoringOnsite =
  | 'BELUM_CUTI'
  | 'SEDANG_CUTI'
  | 'WAJIB_HARI_INI'
  | 'MUNDUR_ONSITE'
  | 'ONSITE_SESUAI_JADWAL'
  | 'ONSITE_MUNDUR'
  | 'ONSITE_LEBIH_AWAL';

export interface MonitoringCutiRow {
  id: string;
  sumber: 'pengajuan' | 'riwayat';
  pengajuanId?: string;
  nik: string;
  nama: string;
  department: string;
  level: string;
  nomorSurat: string;
  jenisCuti: string;
  mulaiCuti: string;
  targetOnsite: string;
  aktualOnsite: string;
  catatanOnsite: string;
  selisihHari: number; // terhadap target (negatif = sebelum target / sisa hari; positif = mundur / telat)
  reminderLabel: string;
  statusOnsite: StatusMonitoringOnsite;
  durasi: number;
  statusPengajuan?: StatusPengajuan;
  pengajuanRef?: PengajuanCuti;
}

export interface FieldOverlaySpec {
  x: number;
  y: number;
  size: number;
  maskWidth?: number;
  maskHeight?: number;
  label?: string;
}

export type PdfCoordinateMap = Record<string, FieldOverlaySpec>;

export interface Pengaturan {
  siteName: string;
  jobsite: string;
  linkGoogleForm: string;
  googleFormId?: string;
  siklusNonStaff: number;
  siklusStaff: number;
  hakPeriodik: number;
  hariPerjalananStandar: number;
  hakTahunan: number;
  batasHariPengajuan: number;
  kodeDepartemen: Record<string, string>;
  pdfKoordinatCuti: PdfCoordinateMap;
  pdfKoordinatSarana: PdfCoordinateMap;
  updatedAt?: string;
}

export interface PublicConfig {
  siteName: string;
  jobsite: string;
  linkGoogleForm: string;
  updatedAt?: string;
}

export interface LogPengirimanForm {
  id: string;
  responseId: string;
  nik: string;
  statusKirim: 'GAGAL' | 'SELESAI';
  pesanError: string;
  jumlahCoba: number;
  payload: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
}

export type NavRoute =
  | 'beranda'
  | 'data-cuti'
  | 'notifikasi'
  | 'monitoring-cuti'
  | 'roster-cuti'
  | 'jatuh-tempo'
  | 'profil'
  | 'impor-data'
  | 'manajemen-akun'
  | 'pengaturan';

export const BOOTSTRAP_ADMIN_EMAIL = 'sarwaniabdan2299@gmail.com';

export const DEFAULT_SARANA_LEG: SaranaLeg = {
  travelTanggal: '',
  travelPukul: '',
  travelDari: '',
  travelTujuan: '',
  pesawatTanggal: '',
  pesawatPukul: '',
  pesawatDari: '',
  pesawatTujuan: '',
};

export const LABEL_PERINGATAN: Record<KodePeringatan, { label: string; tingkat: 'error' | 'warning' }> = {
  KURANG_14_HARI: { label: 'Diajukan < 14 hari sebelum cuti', tingkat: 'warning' },
  NIK_TIDAK_DITEMUKAN: { label: 'NIK karyawan tidak ditemukan', tingkat: 'error' },
  PENGGANTI_TIDAK_DITEMUKAN: { label: 'NIK pengganti tidak ditemukan', tingkat: 'warning' },
  PENGAJUAN_GANDA: { label: 'Pengajuan ganda (Waiting / Menunggu)', tingkat: 'warning' },
  SISA_TAHUNAN_HABIS: { label: 'Cuti tahunan melebihi sisa hak', tingkat: 'error' },
  MASA_KERJA_BELUM_1_TAHUN: { label: 'Masa kerja belum 1 tahun (tahunan = 0)', tingkat: 'warning' },
};
