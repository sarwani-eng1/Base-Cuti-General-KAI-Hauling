import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  DEFAULT_SARANA_LEG,
  formatAlamatKaryawan,
  type AdminUser,
  type DokumenSiapUnduh,
  type JenisCutiItem,
  type Karyawan,
  type LogPengirimanForm,
  type PengajuanCuti,
  type Pengaturan,
  type PublicConfig,
  type RiwayatCuti,
  type SaranaLeg,
  type StatusPengajuan,
} from '../types/cuti';
import { todayISO } from './dateUtils';
import { db, handleFirestoreError, OperationType } from './firebase';
import { formatNomorSurat, hitungCutiKaryawan, resolveKodeDepartemen } from './kalkulasi';
import { DEFAULT_PENGATURAN } from './pdfCoordinates';

function tsToISO(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    return (val as Timestamp).toDate().toISOString();
  }
  return '';
}

function isStructuredFirestoreError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  try {
    const parsed = JSON.parse(err.message) as { operationType?: unknown; error?: unknown };
    return Boolean(parsed && typeof parsed.operationType === 'string' && typeof parsed.error === 'string');
  } catch {
    return false;
  }
}

function cleanStr(val: unknown, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function cleanSaranaLeg(leg?: Partial<SaranaLeg>): SaranaLeg {
  return {
    travelTanggal: cleanStr(leg?.travelTanggal, 10),
    travelPukul: cleanStr(leg?.travelPukul, 20),
    travelDari: cleanStr(leg?.travelDari, 120),
    travelTujuan: cleanStr(leg?.travelTujuan, 120),
    pesawatTanggal: cleanStr(leg?.pesawatTanggal, 10),
    pesawatPukul: cleanStr(leg?.pesawatPukul, 20),
    pesawatDari: cleanStr(leg?.pesawatDari, 120),
    pesawatTujuan: cleanStr(leg?.pesawatTujuan, 120),
  };
}

export function sanitizeDocId(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
}

/** Public portal config (no PII) */
export async function fetchPublicConfig(): Promise<PublicConfig> {
  const path = 'publicConfig/portal';
  try {
    const snap = await getDoc(doc(db, 'publicConfig', 'portal'));
    if (snap.exists()) {
      const data = snap.data();
      return {
        siteName: String(data.siteName || 'IPR-SYR'),
        jobsite: String(data.jobsite || 'IP-Hauling'),
        linkGoogleForm: String(data.linkGoogleForm || ''),
        updatedAt: tsToISO(data.updatedAt),
      };
    }
    return {
      siteName: 'IPR-SYR',
      jobsite: 'IP-Hauling',
      linkGoogleForm: '',
    };
  } catch {
    return {
      siteName: 'IPR-SYR',
      jobsite: 'IP-Hauling',
      linkGoogleForm: '',
    };
  }
}

export async function fetchPengaturan(): Promise<Pengaturan> {
  const path = 'pengaturan/site_ip_hauling';
  try {
    const snap = await getDoc(doc(db, 'pengaturan', 'site_ip_hauling'));
    if (snap.exists()) {
      const d = snap.data();
      return {
        ...DEFAULT_PENGATURAN,
        ...d,
        kodeDepartemen: d.kodeDepartemen || DEFAULT_PENGATURAN.kodeDepartemen,
        pdfKoordinatCuti: d.pdfKoordinatCuti || DEFAULT_PENGATURAN.pdfKoordinatCuti,
        pdfKoordinatSarana: d.pdfKoordinatSarana || DEFAULT_PENGATURAN.pdfKoordinatSarana,
        updatedAt: tsToISO(d.updatedAt),
      };
    }
    return { ...DEFAULT_PENGATURAN };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePengaturan(data: Pengaturan): Promise<void> {
  const path = 'pengaturan/site_ip_hauling';
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'pengaturan', 'site_ip_hauling'), {
      siteName: data.siteName.slice(0, 60),
      jobsite: data.jobsite.slice(0, 60),
      linkGoogleForm: (data.linkGoogleForm || '').slice(0, 500),
      googleFormId: (data.googleFormId || '').slice(0, 120),
      siklusNonStaff: Number(data.siklusNonStaff) || 90,
      siklusStaff: Number(data.siklusStaff) || 60,
      hakPeriodik: Number(data.hakPeriodik) || 14,
      hariPerjalananStandar: Number(data.hariPerjalananStandar) || 2,
      hakTahunan: Number(data.hakTahunan) || 12,
      batasHariPengajuan: Number(data.batasHariPengajuan) || 14,
      kodeDepartemen: data.kodeDepartemen || {},
      pdfKoordinatCuti: data.pdfKoordinatCuti || DEFAULT_PENGATURAN.pdfKoordinatCuti,
      pdfKoordinatSarana: data.pdfKoordinatSarana || DEFAULT_PENGATURAN.pdfKoordinatSarana,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'publicConfig', 'portal'), {
      siteName: data.siteName.slice(0, 60),
      jobsite: data.jobsite.slice(0, 60),
      linkGoogleForm: (data.linkGoogleForm || '').slice(0, 500),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Manajemen akun (Superadmin & Email Terdaftar) */
export async function fetchAdmins(): Promise<AdminUser[]> {
  const path = 'admins';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    const rows: AdminUser[] = snap.docs.map((d) => {
      const data = d.data();
      const email = String(data.email || d.id).toLowerCase();
      return {
        id: d.id,
        email,
        nama: String(data.nama || ''),
        role: email === BOOTSTRAP_ADMIN_EMAIL ? 'superadmin' : 'admin',
        aktif: email === BOOTSTRAP_ADMIN_EMAIL ? true : Boolean(data.aktif),
        catatan: String(data.catatan || ''),
        ditambahkanOleh: String(data.ditambahkanOleh || ''),
        createdAt: tsToISO(data.createdAt),
        updatedAt: tsToISO(data.updatedAt),
      };
    });
    const withoutRoot = rows.filter((a) => a.email.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL);
    withoutRoot.sort((a, b) => a.email.localeCompare(b.email));
    return [
      {
        id: BOOTSTRAP_ADMIN_EMAIL,
        email: BOOTSTRAP_ADMIN_EMAIL,
        nama: 'Superadmin Utama',
        role: 'superadmin',
        aktif: true,
        catatan: 'Pemilik sistem (akses penuh termasuk Manajemen Akun)',
        ditambahkanOleh: 'sistem',
        createdAt: '',
      },
      ...withoutRoot,
    ];
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertAdminUser(
  email: string,
  nama: string,
  aktif: boolean,
  catatan = '',
  ditambahkanOleh = BOOTSTRAP_ADMIN_EMAIL
): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (cleanEmail === BOOTSTRAP_ADMIN_EMAIL) return;
  const path = `admins/${cleanEmail}`;
  try {
    const ref = doc(db, 'admins', cleanEmail);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        nama: nama.trim().slice(0, 120),
        aktif,
        catatan: catatan.trim().slice(0, 200),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        email: cleanEmail,
        nama: nama.trim().slice(0, 120),
        role: 'admin',
        aktif,
        catatan: catatan.trim().slice(0, 200),
        ditambahkanOleh: ditambahkanOleh.trim().toLowerCase().slice(0, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeAdminUser(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (cleanEmail === BOOTSTRAP_ADMIN_EMAIL) return;
  const path = `admins/${cleanEmail}`;
  try {
    await deleteDoc(doc(db, 'admins', cleanEmail));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface AccountAccessCheck {
  allowed: boolean;
  role: 'superadmin' | 'admin' | null;
  reason?: 'tidak_terdaftar' | 'nonaktif';
}

/** Cek apakah email boleh login (hanya Superadmin atau email terdaftar aktif) */
export async function checkAccountAccess(
  email: string | null | undefined
): Promise<AccountAccessCheck> {
  if (!email) return { allowed: false, role: null, reason: 'tidak_terdaftar' };
  const clean = email.trim().toLowerCase();
  if (clean === BOOTSTRAP_ADMIN_EMAIL) {
    return { allowed: true, role: 'superadmin' };
  }
  try {
    const snap = await getDoc(doc(db, 'admins', clean));
    if (!snap.exists()) {
      return { allowed: false, role: null, reason: 'tidak_terdaftar' };
    }
    if (!Boolean(snap.data()?.aktif)) {
      return { allowed: false, role: null, reason: 'nonaktif' };
    }
    return { allowed: true, role: 'admin' };
  } catch {
    return { allowed: false, role: null, reason: 'tidak_terdaftar' };
  }
}

/** Master Karyawan */
export async function fetchAllKaryawan(maxDocs = 1500): Promise<Karyawan[]> {
  const path = 'karyawan';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('name'), limit(maxDocs)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        nik: String(data.nik || d.id),
        name: String(data.name || ''),
        jobTitle: String(data.jobTitle || ''),
        department: String(data.department || ''),
        section: String(data.section || ''),
        level: String(data.level || ''),
        golongan: String(data.golongan || ''),
        doh: String(data.doh || ''),
        poh: String(data.poh || ''),
        area: String(data.area || ''),
        phone: String(data.phone || ''),
        alamat: String(data.alamat || ''),
        kecamatan: String(data.kecamatan || ''),
        kabupaten: String(data.kabupaten || ''),
        provinsi: String(data.provinsi || ''),
        emergencyNama1: String(data.emergencyNama1 || ''),
        emergencyTelepon1: String(data.emergencyTelepon1 || ''),
        updatedAt: tsToISO(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchKaryawanByNik(nik: string): Promise<Karyawan | null> {
  const clean = sanitizeDocId(nik);
  if (!clean) return null;
  const path = `karyawan/${clean}`;
  try {
    const snap = await getDoc(doc(db, 'karyawan', clean));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      nik: String(data.nik || snap.id),
      name: String(data.name || ''),
      jobTitle: String(data.jobTitle || ''),
      department: String(data.department || ''),
      section: String(data.section || ''),
      level: String(data.level || ''),
      golongan: String(data.golongan || ''),
      doh: String(data.doh || ''),
      poh: String(data.poh || ''),
      area: String(data.area || ''),
      phone: String(data.phone || ''),
      alamat: String(data.alamat || ''),
      kecamatan: String(data.kecamatan || ''),
      kabupaten: String(data.kabupaten || ''),
      provinsi: String(data.provinsi || ''),
      emergencyNama1: String(data.emergencyNama1 || ''),
      emergencyTelepon1: String(data.emergencyTelepon1 || ''),
      updatedAt: tsToISO(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function batchImportKaryawan(
  rows: Karyawan[],
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  const path = 'karyawan';
  const chunkSize = 350;
  let totalDone = 0;
  try {
    for (let i = 0; i < rows.length; i += chunkSize) {
      const slice = rows.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const row of slice) {
        const docId = sanitizeDocId(row.nik);
        if (!docId) continue;
        batch.set(doc(db, 'karyawan', docId), {
          nik: docId.slice(0, 40),
          name: (row.name || '').slice(0, 140),
          jobTitle: (row.jobTitle || '').slice(0, 120),
          department: (row.department || '').slice(0, 100),
          section: (row.section || '').slice(0, 100),
          level: (row.level || 'Non Staff').slice(0, 50),
          golongan: (row.golongan || '').slice(0, 40),
          doh: (row.doh || '').slice(0, 10),
          poh: (row.poh || '').slice(0, 100),
          area: (row.area || '').slice(0, 100),
          phone: (row.phone || '').slice(0, 40),
          alamat: (row.alamat || '').slice(0, 200),
          kecamatan: (row.kecamatan || '').slice(0, 100),
          kabupaten: (row.kabupaten || '').slice(0, 100),
          provinsi: (row.provinsi || '').slice(0, 100),
          emergencyNama1: (row.emergencyNama1 || '').slice(0, 120),
          emergencyTelepon1: (row.emergencyTelepon1 || '').slice(0, 40),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      totalDone += slice.length;
      onProgress?.(totalDone, rows.length);
    }
    return totalDone;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Riwayat Cuti */
export async function fetchAllRiwayatCuti(maxDocs = 3000): Promise<RiwayatCuti[]> {
  const path = 'riwayatCuti';
  try {
    const snap = await getDocs(query(collection(db, path), limit(maxDocs)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        nik: String(data.nik || ''),
        level: String(data.level || ''),
        requestDate: String(data.requestDate || ''),
        leaveDate: String(data.leaveDate || ''),
        onJob: String(data.onJob || ''),
        durasi: Number(data.durasi) || 0,
        cutiTahunan: Number(data.cutiTahunan) || 0,
        status: (data.status || 'LAINNYA') as RiwayatCuti['status'],
        rawStatus: String(data.rawStatus || ''),
        sumber: 'impor_excel',
        importedAt: tsToISO(data.importedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchRiwayatByNik(nik: string): Promise<RiwayatCuti[]> {
  const path = 'riwayatCuti';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('nik', '==', nik.trim()), limit(300))
    );
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          nik: String(data.nik || ''),
          level: String(data.level || ''),
          requestDate: String(data.requestDate || ''),
          leaveDate: String(data.leaveDate || ''),
          onJob: String(data.onJob || ''),
          durasi: Number(data.durasi) || 0,
          cutiTahunan: Number(data.cutiTahunan) || 0,
          status: (data.status || 'LAINNYA') as RiwayatCuti['status'],
          rawStatus: String(data.rawStatus || ''),
          sumber: 'impor_excel' as const,
          importedAt: tsToISO(data.importedAt),
        };
      })
      .sort((a, b) => (a.leaveDate < b.leaveDate ? 1 : -1));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function batchImportRiwayatCuti(
  rows: RiwayatCuti[],
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  const path = 'riwayatCuti';
  const chunkSize = 350;
  let totalDone = 0;
  try {
    for (let i = 0; i < rows.length; i += chunkSize) {
      const slice = rows.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const row of slice) {
        const docId = sanitizeDocId(row.id);
        if (!docId) continue;
        batch.set(doc(db, 'riwayatCuti', docId), {
          nik: row.nik.trim().slice(0, 40),
          level: (row.level || '').slice(0, 50),
          requestDate: (row.requestDate || '').slice(0, 10),
          leaveDate: (row.leaveDate || '').slice(0, 10),
          onJob: (row.onJob || '').slice(0, 10),
          durasi: Math.max(0, Math.min(366, Number(row.durasi) || 0)),
          cutiTahunan: Math.max(0, Math.min(60, Number(row.cutiTahunan) || 0)),
          status: row.status.slice(0, 40),
          rawStatus: (row.rawStatus || '').slice(0, 80),
          sumber: 'impor_excel',
          importedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      totalDone += slice.length;
      onProgress?.(totalDone, rows.length);
    }
    return totalDone;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Pengajuan Cuti */
function mapPengajuanDoc(id: string, data: Record<string, unknown>): PengajuanCuti {
  return {
    id,
    nomorSurat: String(data.nomorSurat || ''),
    urutanNomor: Number(data.urutanNomor) || 0,
    tahunNomor: Number(data.tahunNomor) || 0,
    tanggalPengajuan: String(data.tanggalPengajuan || ''),
    status: (data.status || 'MENUNGGU') as StatusPengajuan,
    sumber: (data.sumber || 'google_form') as PengajuanCuti['sumber'],
    nik: String(data.nik || ''),
    nikDitemukan: Boolean(data.nikDitemukan),
    karyawanSnapshot: (data.karyawanSnapshot || {}) as Partial<Karyawan>,
    nikPengganti: String(data.nikPengganti || ''),
    penggantiDitemukan: Boolean(data.penggantiDitemukan),
    penggantiSnapshot: (data.penggantiSnapshot || {}) as Partial<Karyawan>,
    jenisCuti: (Array.isArray(data.jenisCuti) ? data.jenisCuti : ['Periodik']) as JenisCutiItem[],
    tanggalMulaiCuti: String(data.tanggalMulaiCuti || ''),
    hariPeriodik: Number(data.hariPeriodik) || 0,
    hariTahunan: Number(data.hariTahunan) || 0,
    hariIjinMelahirkan: Number(data.hariIjinMelahirkan) || 0,
    hariPerjalanan: Number(data.hariPerjalanan) || 0,
    totalHari: Number(data.totalHari) || 0,
    tanggalAktif: String(data.tanggalAktif || ''),
    alasanPerubahan: String(data.alasanPerubahan || ''),
    lokasiTujuan: String(data.lokasiTujuan || ''),
    transportasi: String(data.transportasi || ''),
    fasilitasRumah: (data.fasilitasRumah || '') as PengajuanCuti['fasilitasRumah'],
    alamatSaatCuti: String(data.alamatSaatCuti || ''),
    telpSaatCuti: String(data.telpSaatCuti || ''),
    kepentingan: String(data.kepentingan || ''),
    tanggalPemesananTiket: String(data.tanggalPemesananTiket || ''),
    tanggalBerangkat: String(data.tanggalBerangkat || ''),
    jurusan: String(data.jurusan || ''),
    jenisTiket: (data.jenisTiket || '') as PengajuanCuti['jenisTiket'],
    ruteTiket: (data.ruteTiket || '') as PengajuanCuti['ruteTiket'],
    plafonTiket: String(data.plafonTiket || ''),
    saranaBerangkat: { ...DEFAULT_SARANA_LEG, ...(data.saranaBerangkat as Partial<SaranaLeg>) },
    saranaKembali: { ...DEFAULT_SARANA_LEG, ...(data.saranaKembali as Partial<SaranaLeg>) },
    kalkulasi: data.kalkulasi as PengajuanCuti['kalkulasi'],
    peringatan: (Array.isArray(data.peringatan) ? data.peringatan : []) as PengajuanCuti['peringatan'],
    googleFormResponseId: String(data.googleFormResponseId || ''),
    catatanAdmin: String(data.catatanAdmin || ''),
    aktualOnsite: String(data.aktualOnsite || ''),
    catatanOnsite: String(data.catatanOnsite || ''),
    kodeUnduh: String(data.kodeUnduh || ''),
    disetujuiOleh: String(data.disetujuiOleh || ''),
    disetujuiPada: String(data.disetujuiPada || ''),
    createdAt: tsToISO(data.createdAt),
    updatedAt: tsToISO(data.updatedAt),
  };
}

export async function fetchAllPengajuan(maxDocs = 500): Promise<PengajuanCuti[]> {
  const path = 'pengajuanCuti';
  try {
    const snap = await getDocs(
      query(collection(db, path), orderBy('tanggalPengajuan', 'desc'), limit(maxDocs))
    );
    return snap.docs.map((d) => mapPengajuanDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface CreatePengajuanInput {
  nik: string;
  nikPengganti?: string;
  tanggalPengajuan: string;
  jenisCuti: JenisCutiItem[];
  tanggalMulaiCuti: string;
  hariPeriodik: number;
  hariTahunan: number;
  hariIjinMelahirkan: number;
  hariPerjalanan: number;
  alasanPerubahan?: string;
  lokasiTujuan?: string;
  transportasi?: string;
  fasilitasRumah?: 'Ya' | 'Tidak' | '';
  alamatSaatCuti?: string;
  telpSaatCuti?: string;
  kepentingan?: string;
  tanggalPemesananTiket?: string;
  tanggalBerangkat?: string;
  jurusan?: string;
  jenisTiket?: PengajuanCuti['jenisTiket'];
  ruteTiket?: PengajuanCuti['ruteTiket'];
  plafonTiket?: string;
  saranaBerangkat?: Partial<SaranaLeg>;
  saranaKembali?: Partial<SaranaLeg>;
  sumber?: 'google_form' | 'manual_admin';
  googleFormResponseId?: string;
  terbitkanNomorSekarang?: boolean;
}

/** Membuat pengajuan baru + lookup NIK karyawan & pengganti + kalkulasi otomatis */
export async function createPengajuanCuti(
  input: CreatePengajuanInput,
  pengaturan: Pengaturan
): Promise<PengajuanCuti> {
  const path = 'pengajuanCuti';
  const cleanNik = input.nik.trim();
  const cleanPengganti = (input.nikPengganti || '').trim();
  const docId = input.googleFormResponseId
    ? sanitizeDocId(`gf_${input.googleFormResponseId}`)
    : sanitizeDocId(`pg_${cleanNik}_${Date.now()}`);

  try {
    const [karyawan, pengganti, riwayat, existingByNik] = await Promise.all([
      fetchKaryawanByNik(cleanNik),
      cleanPengganti ? fetchKaryawanByNik(cleanPengganti) : Promise.resolve(null),
      fetchRiwayatByNik(cleanNik),
      getDocs(
        query(collection(db, 'pengajuanCuti'), where('nik', '==', cleanNik), limit(25))
      ).catch(() => null),
    ]);

    const adaMenungguLain = Boolean(
      existingByNik?.docs.some((d) => d.id !== docId && d.data().status === 'MENUNGGU')
    );
    const kalkulasi = hitungCutiKaryawan({
      karyawan,
      nikDitemukan: Boolean(karyawan),
      nikPengganti: cleanPengganti,
      penggantiDitemukan: cleanPengganti ? Boolean(pengganti) : true,
      riwayatList: riwayat,
      tanggalPengajuan: input.tanggalPengajuan || todayISO(),
      tanggalMulaiCuti: input.tanggalMulaiCuti,
      hariPeriodik: input.hariPeriodik,
      hariTahunan: input.hariTahunan,
      hariIjinMelahirkan: input.hariIjinMelahirkan,
      hariPerjalanan: input.hariPerjalanan,
      pengaturan,
      adaMenungguLain,
    });

    const safeJenis = input.jenisCuti
      .map((j) => String(j || '').trim())
      .filter(Boolean)
      .slice(0, 5) as JenisCutiItem[];
    const safeFasilitas: 'Ya' | 'Tidak' | '' =
      input.fasilitasRumah === 'Ya' || input.fasilitasRumah === 'Tidak' ? input.fasilitasRumah : 'Tidak';
    const safeRute: 'OW' | 'VV' | '' =
      input.ruteTiket === 'OW' || input.ruteTiket === 'VV' ? input.ruteTiket : 'VV';
    const safeSumber: 'google_form' | 'manual_admin' =
      input.sumber === 'google_form' ? 'google_form' : 'manual_admin';
    const safeTotalHari = Math.max(0, Math.min(366, Math.round(Number(kalkulasi.totalHari) || 0)));

    const payload = {
      nomorSurat: '',
      urutanNomor: 0,
      tahunNomor: Number((input.tanggalPengajuan || todayISO()).slice(0, 4)) || new Date().getFullYear(),
      tanggalPengajuan: cleanStr(input.tanggalPengajuan || todayISO(), 10),
      status: 'MENUNGGU' as StatusPengajuan,
      sumber: safeSumber,
      nik: cleanStr(cleanNik, 40),
      nikDitemukan: Boolean(karyawan),
      karyawanSnapshot: karyawan
        ? {
            nik: cleanStr(karyawan.nik, 40),
            name: cleanStr(karyawan.name, 140),
            jobTitle: cleanStr(karyawan.jobTitle, 120),
            department: cleanStr(karyawan.department, 100),
            section: cleanStr(karyawan.section, 100),
            level: cleanStr(karyawan.level, 50),
            golongan: cleanStr(karyawan.golongan, 40),
            doh: cleanStr(karyawan.doh, 10),
            poh: cleanStr(karyawan.poh, 100),
            area: cleanStr(karyawan.area, 100),
            phone: cleanStr(karyawan.phone, 40),
            alamat: cleanStr(karyawan.alamat, 200),
            kecamatan: cleanStr(karyawan.kecamatan, 100),
            kabupaten: cleanStr(karyawan.kabupaten, 100),
            provinsi: cleanStr(karyawan.provinsi, 100),
            emergencyNama1: cleanStr(karyawan.emergencyNama1, 120),
            emergencyTelepon1: cleanStr(karyawan.emergencyTelepon1, 40),
          }
        : {},
      nikPengganti: cleanStr(cleanPengganti, 40),
      penggantiDitemukan: cleanPengganti ? Boolean(pengganti) : false,
      penggantiSnapshot: pengganti
        ? {
            nik: cleanStr(pengganti.nik, 40),
            name: cleanStr(pengganti.name, 140),
            jobTitle: cleanStr(pengganti.jobTitle, 120),
            department: cleanStr(pengganti.department, 100),
          }
        : {},
      jenisCuti: safeJenis.length > 0 ? safeJenis : (['Periodik'] as JenisCutiItem[]),
      tanggalMulaiCuti: cleanStr(input.tanggalMulaiCuti, 10),
      hariPeriodik: Math.max(0, Number(input.hariPeriodik) || 0),
      hariTahunan: Math.max(0, Number(input.hariTahunan) || 0),
      hariIjinMelahirkan: Math.max(0, Number(input.hariIjinMelahirkan) || 0),
      hariPerjalanan: Math.max(0, Number(input.hariPerjalanan) || 0),
      totalHari: safeTotalHari,
      tanggalAktif: cleanStr(kalkulasi.tanggalAktif, 10),
      alasanPerubahan: cleanStr(input.alasanPerubahan, 500),
      lokasiTujuan: cleanStr(input.lokasiTujuan, 160),
      transportasi: cleanStr(input.transportasi, 100),
      fasilitasRumah: safeFasilitas,
      alamatSaatCuti: cleanStr(input.alamatSaatCuti || formatAlamatKaryawan(karyawan), 300),
      telpSaatCuti: cleanStr(input.telpSaatCuti || karyawan?.phone, 40),
      kepentingan: cleanStr(
        input.kepentingan || 'Cuti ' + (safeJenis.length > 0 ? safeJenis : ['Periodik']).join(' & '),
        200
      ),
      tanggalPemesananTiket: cleanStr(input.tanggalPemesananTiket, 10),
      tanggalBerangkat: cleanStr(input.tanggalBerangkat, 10),
      jurusan: cleanStr(input.jurusan, 160),
      jenisTiket: cleanStr(input.jenisTiket || 'Sesuai POH', 40) as PengajuanCuti['jenisTiket'],
      ruteTiket: safeRute,
      plafonTiket: cleanStr(input.plafonTiket, 80),
      saranaBerangkat: cleanSaranaLeg(input.saranaBerangkat),
      saranaKembali: cleanSaranaLeg(input.saranaKembali),
      kalkulasi,
      peringatan: Array.isArray(kalkulasi.peringatan) ? kalkulasi.peringatan.slice(0, 20) : [],
      googleFormResponseId: cleanStr(input.googleFormResponseId, 120),
      catatanAdmin: '',
      disetujuiOleh: '',
      disetujuiPada: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'pengajuanCuti', docId), payload);

    if (input.terbitkanNomorSekarang) {
      const withNo = await assignNomorSuratTransaction(docId, pengaturan);
      return withNo;
    }

    return mapPengajuanDoc(docId, {
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    if (isStructuredFirestoreError(error)) throw error;
    handleFirestoreError(error, OperationType.CREATE, `${path}/${docId}`);
  }
}

/** Memperbarui pengajuan cuti yang sudah ada, hitung ulang kalkulasi & peringatan, pertahankan nomor surat permanen */
export async function updatePengajuanCuti(
  pengajuanId: string,
  input: CreatePengajuanInput,
  existing: PengajuanCuti,
  pengaturan: Pengaturan
): Promise<PengajuanCuti> {
  const path = `pengajuanCuti/${pengajuanId}`;
  const cleanNik = input.nik.trim();
  const cleanPengganti = (input.nikPengganti || '').trim();

  try {
    const [karyawan, pengganti, riwayat, existingByNik] = await Promise.all([
      fetchKaryawanByNik(cleanNik),
      cleanPengganti ? fetchKaryawanByNik(cleanPengganti) : Promise.resolve(null),
      fetchRiwayatByNik(cleanNik),
      getDocs(
        query(collection(db, 'pengajuanCuti'), where('nik', '==', cleanNik), limit(25))
      ).catch(() => null),
    ]);

    const adaMenungguLain = Boolean(
      existingByNik?.docs.some((d) => d.id !== pengajuanId && d.data().status === 'MENUNGGU')
    );
    const tglAjuan = (input.tanggalPengajuan || existing.tanggalPengajuan || todayISO()).slice(0, 10);
    const kalkulasi = hitungCutiKaryawan({
      karyawan,
      nikDitemukan: Boolean(karyawan),
      nikPengganti: cleanPengganti,
      penggantiDitemukan: cleanPengganti ? Boolean(pengganti) : true,
      riwayatList: riwayat,
      tanggalPengajuan: tglAjuan,
      tanggalMulaiCuti: input.tanggalMulaiCuti,
      hariPeriodik: input.hariPeriodik,
      hariTahunan: input.hariTahunan,
      hariIjinMelahirkan: input.hariIjinMelahirkan,
      hariPerjalanan: input.hariPerjalanan,
      pengaturan,
      adaMenungguLain,
    });

    const safeJenis = input.jenisCuti
      .map((j) => String(j || '').trim())
      .filter(Boolean)
      .slice(0, 5) as JenisCutiItem[];
    const safeFasilitas: 'Ya' | 'Tidak' | '' =
      input.fasilitasRumah === 'Ya' || input.fasilitasRumah === 'Tidak' ? input.fasilitasRumah : 'Tidak';
    const safeRute: 'OW' | 'VV' | '' =
      input.ruteTiket === 'OW' || input.ruteTiket === 'VV' ? input.ruteTiket : 'VV';
    const safeTotalHari = Math.max(0, Math.min(366, Math.round(Number(kalkulasi.totalHari) || 0)));

    const updates = {
      tanggalPengajuan: cleanStr(tglAjuan, 10),
      nik: cleanStr(cleanNik, 40),
      nikDitemukan: Boolean(karyawan),
      karyawanSnapshot: karyawan
        ? {
            nik: cleanStr(karyawan.nik, 40),
            name: cleanStr(karyawan.name, 140),
            jobTitle: cleanStr(karyawan.jobTitle, 120),
            department: cleanStr(karyawan.department, 100),
            section: cleanStr(karyawan.section, 100),
            level: cleanStr(karyawan.level, 50),
            golongan: cleanStr(karyawan.golongan, 40),
            doh: cleanStr(karyawan.doh, 10),
            poh: cleanStr(karyawan.poh, 100),
            area: cleanStr(karyawan.area, 100),
            phone: cleanStr(karyawan.phone, 40),
            alamat: cleanStr(karyawan.alamat, 200),
            kecamatan: cleanStr(karyawan.kecamatan, 100),
            kabupaten: cleanStr(karyawan.kabupaten, 100),
            provinsi: cleanStr(karyawan.provinsi, 100),
            emergencyNama1: cleanStr(karyawan.emergencyNama1, 120),
            emergencyTelepon1: cleanStr(karyawan.emergencyTelepon1, 40),
          }
        : existing.karyawanSnapshot || {},
      nikPengganti: cleanStr(cleanPengganti, 40),
      penggantiDitemukan: cleanPengganti ? Boolean(pengganti) : false,
      penggantiSnapshot: pengganti
        ? {
            nik: cleanStr(pengganti.nik, 40),
            name: cleanStr(pengganti.name, 140),
            jobTitle: cleanStr(pengganti.jobTitle, 120),
            department: cleanStr(pengganti.department, 100),
          }
        : {},
      jenisCuti: safeJenis.length > 0 ? safeJenis : (['Periodik'] as JenisCutiItem[]),
      tanggalMulaiCuti: cleanStr(input.tanggalMulaiCuti, 10),
      hariPeriodik: Math.max(0, Number(input.hariPeriodik) || 0),
      hariTahunan: Math.max(0, Number(input.hariTahunan) || 0),
      hariIjinMelahirkan: Math.max(0, Number(input.hariIjinMelahirkan) || 0),
      hariPerjalanan: Math.max(0, Number(input.hariPerjalanan) || 0),
      totalHari: safeTotalHari,
      tanggalAktif: cleanStr(kalkulasi.tanggalAktif, 10),
      alasanPerubahan: cleanStr(input.alasanPerubahan, 500),
      lokasiTujuan: cleanStr(input.lokasiTujuan || karyawan?.poh, 160),
      transportasi: cleanStr(input.transportasi, 100),
      fasilitasRumah: safeFasilitas,
      alamatSaatCuti: cleanStr(input.alamatSaatCuti || formatAlamatKaryawan(karyawan), 300),
      telpSaatCuti: cleanStr(input.telpSaatCuti || karyawan?.phone, 40),
      kepentingan: cleanStr(
        input.kepentingan || 'Cuti ' + (safeJenis.length > 0 ? safeJenis : ['Periodik']).join(' & '),
        200
      ),
      tanggalPemesananTiket: cleanStr(input.tanggalPemesananTiket, 10),
      tanggalBerangkat: cleanStr(input.tanggalBerangkat || input.tanggalMulaiCuti, 10),
      jurusan: cleanStr(input.jurusan, 160),
      jenisTiket: cleanStr(input.jenisTiket || 'Sesuai POH', 40) as PengajuanCuti['jenisTiket'],
      ruteTiket: safeRute,
      plafonTiket: cleanStr(input.plafonTiket, 80),
      saranaBerangkat: cleanSaranaLeg(input.saranaBerangkat),
      saranaKembali: cleanSaranaLeg(input.saranaKembali),
      kalkulasi,
      peringatan: Array.isArray(kalkulasi.peringatan) ? kalkulasi.peringatan.slice(0, 20) : [],
      updatedAt: serverTimestamp(),
    };

    await updateDoc(doc(db, 'pengajuanCuti', pengajuanId), updates);

    const updatedDoc: PengajuanCuti = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    // Sinkronkan salinan unduh karyawan jika pengajuan sudah disetujui
    if (updatedDoc.status === 'APPROVED' && updatedDoc.nomorSurat) {
      const kodeUnduh = await publishDokumenKaryawan(updatedDoc, pengaturan);
      updatedDoc.kodeUnduh = kodeUnduh;
    }

    return updatedDoc;
  } catch (error) {
    if (isStructuredFirestoreError(error)) throw error;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Menerbitkan nomor surat atomik lewat transaksi Firestore.
 * Format: KODE_DEPT/NNN/MM-YYYY/IP-Hauling
 * Reset ke 001 setiap awal tahun; tidak pernah berubah saat dicetak ulang.
 */
export async function assignNomorSuratTransaction(
  pengajuanId: string,
  pengaturan: Pengaturan
): Promise<PengajuanCuti> {
  const docRef = doc(db, 'pengajuanCuti', pengajuanId);
  try {
    return await runTransaction(db, async (tx) => {
      const pgSnap = await tx.get(docRef);
      if (!pgSnap.exists()) {
        throw new Error('Dokumen pengajuan cuti tidak ditemukan.');
      }
      const data = pgSnap.data();
      // Nomor permanen: jika sudah ada, jangan pernah ubah
      if (data.nomorSurat && String(data.nomorSurat).trim() !== '') {
        return mapPengajuanDoc(pgSnap.id, data);
      }

      const tglAjuan = String(data.tanggalPengajuan || todayISO());
      const tahun = Number(tglAjuan.slice(0, 4)) || new Date().getFullYear();
      const counterRef = doc(db, 'counters', String(tahun));
      const counterSnap = await tx.get(counterRef);
      const lastNum = counterSnap.exists() ? Number(counterSnap.data().lastNumber) || 0 : 0;
      const nextNum = lastNum + 1;

      const dept = (data.karyawanSnapshot as Partial<Karyawan> | undefined)?.department || '';
      const kodeDept = resolveKodeDepartemen(dept, pengaturan.kodeDepartemen);
      const nomorSurat = formatNomorSurat(kodeDept, nextNum, tglAjuan, pengaturan.jobsite);

      tx.set(counterRef, {
        tahun,
        lastNumber: nextNum,
        updatedAt: serverTimestamp(),
      });
      tx.update(docRef, {
        nomorSurat,
        urutanNomor: nextNum,
        tahunNomor: tahun,
        updatedAt: serverTimestamp(),
      });

      return mapPengajuanDoc(pgSnap.id, {
        ...data,
        nomorSurat,
        urutanNomor: nextNum,
        tahunNomor: tahun,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `pengajuanCuti/${pengajuanId}`);
  }
}

export function buildKodeUnduhDokumen(nik: string, nomorSurat: string): string {
  const n = nik.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '');
  const s = nomorSurat.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-');
  return sanitizeDocId(`${n}__${s}`);
}

/** Publikasikan salinan minimal dokumen yang disetujui agar karyawan bisa unduh PDF dari Beranda */
export async function publishDokumenKaryawan(
  pg: PengajuanCuti,
  pengaturan: Pengaturan
): Promise<string> {
  if (!pg.nomorSurat) {
    throw new Error('Nomor surat belum terbit. Setujui pengajuan terlebih dahulu.');
  }
  const kodeAkses = buildKodeUnduhDokumen(pg.nik, pg.nomorSurat);
  const path = `dokumenSiapUnduh/${kodeAkses}`;

  const cleanSnapshot: Record<string, unknown> = {
    id: pg.id,
    nomorSurat: pg.nomorSurat,
    urutanNomor: pg.urutanNomor,
    tahunNomor: pg.tahunNomor,
    tanggalPengajuan: pg.tanggalPengajuan,
    status: pg.status,
    sumber: pg.sumber,
    nik: pg.nik,
    nikDitemukan: pg.nikDitemukan,
    karyawanSnapshot: pg.karyawanSnapshot || {},
    nikPengganti: pg.nikPengganti || '',
    penggantiDitemukan: pg.penggantiDitemukan,
    penggantiSnapshot: pg.penggantiSnapshot || {},
    jenisCuti: pg.jenisCuti,
    tanggalMulaiCuti: pg.tanggalMulaiCuti,
    hariPeriodik: pg.hariPeriodik,
    hariTahunan: pg.hariTahunan,
    hariIjinMelahirkan: pg.hariIjinMelahirkan,
    hariPerjalanan: pg.hariPerjalanan,
    totalHari: pg.totalHari,
    tanggalAktif: pg.tanggalAktif,
    alasanPerubahan: pg.alasanPerubahan || '',
    lokasiTujuan: pg.lokasiTujuan || '',
    transportasi: pg.transportasi || '',
    fasilitasRumah: pg.fasilitasRumah || 'Tidak',
    alamatSaatCuti: pg.alamatSaatCuti || '',
    telpSaatCuti: pg.telpSaatCuti || '',
    kepentingan: pg.kepentingan || '',
    tanggalPemesananTiket: pg.tanggalPemesananTiket || '',
    tanggalBerangkat: pg.tanggalBerangkat || '',
    jurusan: pg.jurusan || '',
    jenisTiket: pg.jenisTiket || '',
    ruteTiket: pg.ruteTiket || '',
    plafonTiket: pg.plafonTiket || '',
    saranaBerangkat: pg.saranaBerangkat || DEFAULT_SARANA_LEG,
    saranaKembali: pg.saranaKembali || DEFAULT_SARANA_LEG,
    kalkulasi: pg.kalkulasi || {},
    peringatan: pg.peringatan || [],
  };

  try {
    await setDoc(doc(db, 'dokumenSiapUnduh', kodeAkses), {
      kodeAkses,
      nik: pg.nik.slice(0, 40),
      nama: (pg.karyawanSnapshot?.name || pg.nik).slice(0, 140),
      nomorSurat: pg.nomorSurat.slice(0, 80),
      siteName: pengaturan.siteName.slice(0, 60),
      jobsite: pengaturan.jobsite.slice(0, 60),
      pengajuan: cleanSnapshot,
      publishedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'pengajuanCuti', pg.id), {
      kodeUnduh: kodeAkses,
      updatedAt: serverTimestamp(),
    });
    return kodeAkses;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Lookup publik get-only (tanpa list) untuk karyawan mengunduh PDF Surat Cuti & Sarana */
export async function fetchDokumenKaryawan(
  nikOrKode: string,
  nomorSurat?: string
): Promise<DokumenSiapUnduh | null> {
  const kode = nomorSurat
    ? buildKodeUnduhDokumen(nikOrKode, nomorSurat)
    : sanitizeDocId(nikOrKode.trim().toUpperCase());
  if (!kode) return null;
  try {
    const snap = await getDoc(doc(db, 'dokumenSiapUnduh', kode));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      kodeAkses: String(d.kodeAkses || snap.id),
      nik: String(d.nik || ''),
      nama: String(d.nama || ''),
      nomorSurat: String(d.nomorSurat || ''),
      siteName: String(d.siteName || 'IPR-SYR'),
      jobsite: String(d.jobsite || 'IP-Hauling'),
      pengajuan: mapPengajuanDoc(snap.id, (d.pengajuan || {}) as Record<string, unknown>),
      publishedAt: tsToISO(d.publishedAt),
    };
  } catch {
    return null;
  }
}

export async function updateStatusPengajuan(
  pengajuanId: string,
  status: StatusPengajuan,
  adminEmail: string,
  catatanAdmin: string,
  pengaturan: Pengaturan
): Promise<PengajuanCuti> {
  const path = `pengajuanCuti/${pengajuanId}`;
  try {
    // Jika disetujui, terbitkan nomor surat permanen dulu via transaksi
    let updated: PengajuanCuti;
    if (status === 'APPROVED') {
      updated = await assignNomorSuratTransaction(pengajuanId, pengaturan);
    } else {
      const existing = await getDoc(doc(db, 'pengajuanCuti', pengajuanId));
      if (!existing.exists()) throw new Error('Pengajuan tidak ditemukan.');
      updated = mapPengajuanDoc(existing.id, existing.data());
    }

    const nowIso = new Date().toISOString();
    await updateDoc(doc(db, 'pengajuanCuti', pengajuanId), {
      status,
      catatanAdmin: (catatanAdmin || '').slice(0, 500),
      disetujuiOleh: adminEmail.slice(0, 128),
      disetujuiPada: nowIso,
      updatedAt: serverTimestamp(),
    });

    const finalDoc: PengajuanCuti = {
      ...updated,
      status,
      catatanAdmin,
      disetujuiOleh: adminEmail,
      disetujuiPada: nowIso,
    };

    // Otomatis publikasikan dokumen siap unduh bagi karyawan saat APPROVED
    if (status === 'APPROVED' && finalDoc.nomorSurat) {
      const kodeUnduh = await publishDokumenKaryawan(finalDoc, pengaturan);
      finalDoc.kodeUnduh = kodeUnduh;
    }

    return finalDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/** Simpan tanggal aktual kedatangan onsite dari menu Monitoring Cuti */
export async function updateAktualOnsite(
  pengajuanId: string,
  aktualOnsite: string,
  catatanOnsite: string
): Promise<void> {
  const path = `pengajuanCuti/${pengajuanId}`;
  try {
    await updateDoc(doc(db, 'pengajuanCuti', pengajuanId), {
      aktualOnsite: aktualOnsite.trim().slice(0, 10),
      catatanOnsite: catatanOnsite.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePengajuan(pengajuanId: string): Promise<void> {
  const path = `pengajuanCuti/${pengajuanId}`;
  try {
    await deleteDoc(doc(db, 'pengajuanCuti', pengajuanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/** Log Pengiriman Google Form yang gagal & Kirim Ulang */
export async function fetchLogPengiriman(): Promise<LogPengirimanForm[]> {
  const path = 'logPengirimanForm';
  try {
    const snap = await getDocs(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        responseId: String(data.responseId || d.id),
        nik: String(data.nik || ''),
        statusKirim: (data.statusKirim || 'GAGAL') as 'GAGAL' | 'SELESAI',
        pesanError: String(data.pesanError || ''),
        jumlahCoba: Number(data.jumlahCoba) || 0,
        payload: (data.payload || {}) as Record<string, unknown>,
        createdAt: tsToISO(data.createdAt),
        updatedAt: tsToISO(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function retryLogPengiriman(
  logItem: LogPengirimanForm,
  pengaturan: Pengaturan
): Promise<PengajuanCuti> {
  const p = logItem.payload;
  const jenisRaw = p.jenisCuti;
  const jenisCuti: JenisCutiItem[] = Array.isArray(jenisRaw)
    ? (jenisRaw.map(String) as JenisCutiItem[])
    : String(jenisRaw || 'Periodik')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean) as JenisCutiItem[];

  try {
    const created = await createPengajuanCuti(
      {
        nik: String(p.nik || logItem.nik || ''),
        nikPengganti: String(p.nikPengganti || ''),
        tanggalPengajuan: String(p.tanggalPengajuan || todayISO()),
        jenisCuti: jenisCuti.length > 0 ? jenisCuti : ['Periodik'],
        tanggalMulaiCuti: String(p.tanggalMulaiCuti || todayISO()),
        hariPeriodik: Number(p.hariPeriodik) || 0,
        hariTahunan: Number(p.hariTahunan) || 0,
        hariIjinMelahirkan: Number(p.hariIjinMelahirkan) || 0,
        hariPerjalanan: Number(p.hariPerjalanan) || 0,
        alasanPerubahan: String(p.alasanPerubahan || ''),
        lokasiTujuan: String(p.lokasiTujuan || ''),
        transportasi: String(p.transportasi || ''),
        fasilitasRumah: p.fasilitasRumah === 'Ya' ? 'Ya' : 'Tidak',
        alamatSaatCuti: String(p.alamatSaatCuti || ''),
        telpSaatCuti: String(p.telpSaatCuti || ''),
        kepentingan: String(p.kepentingan || ''),
        tanggalPemesananTiket: String(p.tanggalPemesananTiket || ''),
        tanggalBerangkat: String(p.tanggalBerangkat || ''),
        jurusan: String(p.jurusan || ''),
        jenisTiket: (String(p.jenisTiket || 'Sesuai POH') as PengajuanCuti['jenisTiket']),
        ruteTiket: (String(p.ruteTiket || 'VV') as PengajuanCuti['ruteTiket']),
        plafonTiket: String(p.plafonTiket || ''),
        saranaBerangkat: (p.saranaBerangkat as Partial<SaranaLeg>) || {},
        saranaKembali: (p.saranaKembali as Partial<SaranaLeg>) || {},
        sumber: 'google_form',
        googleFormResponseId: logItem.responseId,
      },
      pengaturan
    );

    await updateDoc(doc(db, 'logPengirimanForm', logItem.id), {
      statusKirim: 'SELESAI',
      pesanError: '',
      jumlahCoba: (logItem.jumlahCoba || 0) + 1,
      updatedAt: serverTimestamp(),
    });

    return created;
  } catch (error) {
    await updateDoc(doc(db, 'logPengirimanForm', logItem.id), {
      pesanError: (error instanceof Error ? error.message : String(error)).slice(0, 500),
      jumlahCoba: (logItem.jumlahCoba || 0) + 1,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
    throw error;
  }
}

export async function clearKaryawanBatch(niks: string[]): Promise<void> {
  const chunkSize = 350;
  try {
    for (let i = 0; i < niks.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const nik of niks.slice(i, i + chunkSize)) {
        batch.delete(doc(db, 'karyawan', sanitizeDocId(nik)));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'karyawan');
  }
}
