import type { Karyawan, PengajuanCuti, RiwayatCuti } from '../types/cuti';
import { formatIDDate } from './dateUtils';

export interface DuplicateSource {
  kind: 'pengajuan' | 'riwayat';
  label: string;
  tanggalMulai: string;
  tanggalAktif: string;
  status: string;
  refId: string;
  matchType: 'TANGGAL_SAMA' | 'BERIRISAN';
}

export interface NotifikasiItem {
  id: string;
  kind: 'DOUBLE_DATA' | 'DATA_MASUK';
  pengajuan: PengajuanCuti;
  nama: string;
  nik: string;
  department: string;
  tanggalMulai: string;
  tanggalPengajuan: string;
  duplicates: DuplicateSource[];
  timestampKey: string;
  pesan: string;
}

function normStr(val: string | undefined): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  if (!aStart || !bStart) return false;
  const endA = aEnd || aStart;
  const endB = bEnd || bStart;
  return aStart <= endB && bStart <= endA;
}

function sortKeyOf(pg: PengajuanCuti): string {
  return pg.createdAt || `${pg.tanggalPengajuan || ''}T00:00:00.000Z_${pg.id}`;
}

/** Cek apakah suatu pengajuan berbenturan dengan pengajuan lain atau database riwayat Excel */
export function findDuplicatesForPengajuan(
  target: PengajuanCuti,
  allPengajuan: PengajuanCuti[],
  allRiwayat: RiwayatCuti[],
  karyawanByNik?: Map<string, Karyawan>
): DuplicateSource[] {
  if (target.status === 'REJECTED') return [];
  const targetNik = normStr(target.nik);
  const targetName = normStr(
    target.karyawanSnapshot?.name || karyawanByNik?.get(targetNik)?.name
  );
  const tStart = target.tanggalMulaiCuti || '';
  const tEnd = target.tanggalAktif || tStart;
  const results: DuplicateSource[] = [];

  // 1. Cek bentrok di database Pengajuan Cuti (pengajuan lain)
  for (const other of allPengajuan) {
    if (other.id === target.id || other.status === 'REJECTED') continue;
    const otherNik = normStr(other.nik);
    const otherName = normStr(
      other.karyawanSnapshot?.name || karyawanByNik?.get(otherNik)?.name
    );
    const samePerson =
      (targetNik && otherNik && targetNik === otherNik) ||
      (targetName && otherName && targetName === otherName);
    if (!samePerson) continue;

    const oStart = other.tanggalMulaiCuti || '';
    const oEnd = other.tanggalAktif || oStart;
    if (!rangesOverlap(tStart, tEnd, oStart, oEnd)) continue;

    const sameDate = tStart === oStart;
    results.push({
      kind: 'pengajuan',
      label: `Pengajuan lain (${other.nomorSurat || 'Belum bernomor'} · ${other.status})`,
      tanggalMulai: oStart,
      tanggalAktif: oEnd,
      status: other.status,
      refId: other.id,
      matchType: sameDate ? 'TANGGAL_SAMA' : 'BERIRISAN',
    });
  }

  // 2. Cek bentrok di database lain (Riwayat Cuti Excel)
  for (const rw of allRiwayat) {
    if (rw.status === 'REJECTED' || rw.status === 'LAINNYA') continue;
    const rwNik = normStr(rw.nik);
    const rwName = normStr(karyawanByNik?.get(rwNik)?.name);
    const samePerson =
      (targetNik && rwNik && targetNik === rwNik) ||
      (targetName && rwName && targetName === rwName);
    if (!samePerson) continue;

    const rStart = rw.leaveDate || '';
    const rEnd = rw.onJob || rStart;
    if (!rangesOverlap(tStart, tEnd, rStart, rEnd)) continue;

    const sameDate = tStart === rStart;
    results.push({
      kind: 'riwayat',
      label: `Database Riwayat Excel (${rw.rawStatus || rw.status})`,
      tanggalMulai: rStart,
      tanggalAktif: rEnd,
      status: rw.status,
      refId: rw.id,
      matchType: sameDate ? 'TANGGAL_SAMA' : 'BERIRISAN',
    });
  }

  return results;
}

/** Bangun daftar notifikasi: data masuk & alert double data */
export function buildNotifikasiList(
  pengajuanList: PengajuanCuti[],
  riwayatList: RiwayatCuti[],
  karyawanList: Karyawan[]
): { items: NotifikasiItem[]; doubleCount: number; masukCount: number } {
  const byNik = new Map<string, Karyawan>();
  for (const k of karyawanList) {
    byNik.set(normStr(k.nik), k);
  }

  // Urutkan terbaru di atas
  const sorted = [...pengajuanList].sort((a, b) =>
    sortKeyOf(a) < sortKeyOf(b) ? 1 : sortKeyOf(a) > sortKeyOf(b) ? -1 : 0
  );

  // Kelompokkan per NIK agar kita tahu mana yang paling baru untuk diberi alert utama
  const newestSeenForKey = new Set<string>();
  const items: NotifikasiItem[] = [];
  let doubleCount = 0;

  for (const pg of sorted) {
    const k = byNik.get(normStr(pg.nik));
    const nama = pg.karyawanSnapshot?.name || k?.name || pg.nik;
    const department = pg.karyawanSnapshot?.department || k?.department || '-';
    const duplicates = findDuplicatesForPengajuan(pg, pengajuanList, riwayatList, byNik);

    const hasRiwayatDup = duplicates.some((d) => d.kind === 'riwayat');
    const hasExactPengajuanDup = duplicates.some(
      (d) => d.kind === 'pengajuan' && d.matchType === 'TANGGAL_SAMA'
    );

    const pairKey = `${normStr(pg.nik)}__${pg.tanggalMulaiCuti}`;
    const isNewestInGroup = !newestSeenForKey.has(pairKey);
    newestSeenForKey.add(pairKey);

    // Tampilkan alert DOUBLE DATA untuk:
    // - setiap pengajuan yang bentrok dengan Riwayat Excel, ATAU
    // - pengajuan yang lebih baru ketika bentrok dengan pengajuan lain
    const isDoubleAlert =
      duplicates.length > 0 && (hasRiwayatDup || isNewestInGroup || hasExactPengajuanDup);

    if (isDoubleAlert) {
      doubleCount += 1;
      const sumberText = duplicates.some((d) => d.kind === 'riwayat') && duplicates.some((d) => d.kind === 'pengajuan')
        ? 'pengajuan lain & database Riwayat Excel'
        : duplicates.some((d) => d.kind === 'riwayat')
          ? 'database Riwayat Excel'
          : 'pengajuan cuti lain';

      items.push({
        id: `dup_${pg.id}`,
        kind: 'DOUBLE_DATA',
        pengajuan: pg,
        nama,
        nik: pg.nik,
        department,
        tanggalMulai: pg.tanggalMulaiCuti,
        tanggalPengajuan: pg.tanggalPengajuan,
        duplicates,
        timestampKey: sortKeyOf(pg),
        pesan: `Terdeteksi DOUBLE DATA dengan ${sumberText} untuk ${nama} mulai ${formatIDDate(pg.tanggalMulaiCuti)}. Hapus pengajuan yang baru diajukan untuk mengatasinya.`,
      });
    } else {
      items.push({
        id: `in_${pg.id}`,
        kind: 'DATA_MASUK',
        pengajuan: pg,
        nama,
        nik: pg.nik,
        department,
        tanggalMulai: pg.tanggalMulaiCuti,
        tanggalPengajuan: pg.tanggalPengajuan,
        duplicates: [],
        timestampKey: sortKeyOf(pg),
        pesan: `Data cuti ${nama} mulai ${formatIDDate(pg.tanggalMulaiCuti)} telah masuk ke sistem, Monitoring Cuti, dan Jatuh Tempo.`,
      });
    }
  }

  // Prioritaskan alert DOUBLE_DATA di bagian atas, lalu terbaru di atas
  items.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'DOUBLE_DATA' ? -1 : 1;
    return a.timestampKey < b.timestampKey ? 1 : a.timestampKey > b.timestampKey ? -1 : 0;
  });

  return {
    items,
    doubleCount,
    masukCount: sorted.length,
  };
}
