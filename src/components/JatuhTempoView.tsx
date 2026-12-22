import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { Karyawan, PengajuanCuti, Pengaturan, RiwayatCuti } from '../types/cuti';
import { formatIDDate } from '../lib/dateUtils';
import { evaluasiJatuhTempoKaryawan } from '../lib/kalkulasi';

interface Props {
  karyawanList: Karyawan[];
  riwayatList: RiwayatCuti[];
  pengajuanList?: PengajuanCuti[];
  pengaturan: Pengaturan;
  onSelectKaryawan: (nik: string) => void;
}

export function JatuhTempoView({
  karyawanList,
  riwayatList,
  pengajuanList = [],
  pengaturan,
  onSelectKaryawan,
}: Props) {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [filterMode, setFilterMode] = useState<'PERLU' | 'LEWAT' | 'SEGERA' | 'DIAJUKAN' | 'SEMUA'>('PERLU');

  const evaluated = useMemo(() => {
    const byNik = new Map<string, RiwayatCuti[]>();
    const activePengajuanByNik = new Map<string, PengajuanCuti[]>();

    for (const r of riwayatList) {
      const k = r.nik.trim().toLowerCase();
      if (!byNik.has(k)) byNik.set(k, []);
      byNik.get(k)!.push(r);
    }

    // Masukkan pengajuan baru (MENUNGGU & APPROVED) langsung ke Jatuh Tempo
    for (const pg of pengajuanList) {
      if (pg.status === 'REJECTED') continue;
      const k = pg.nik.trim().toLowerCase();
      if (!activePengajuanByNik.has(k)) activePengajuanByNik.set(k, []);
      activePengajuanByNik.get(k)!.push(pg);

      if (!byNik.has(k)) byNik.set(k, []);
      byNik.get(k)!.push({
        id: `pg_${pg.id}`,
        nik: pg.nik,
        level: pg.karyawanSnapshot?.level || '',
        requestDate: pg.tanggalPengajuan,
        leaveDate: pg.tanggalMulaiCuti,
        onJob: pg.tanggalAktif || pg.tanggalMulaiCuti,
        durasi: pg.totalHari,
        cutiTahunan: pg.hariTahunan || 0,
        status: pg.status === 'APPROVED' ? 'APPROVED' : 'WAITING',
        rawStatus: pg.status,
        sumber: 'impor_excel',
      });
    }

    const knownNiks = new Set(karyawanList.map((k) => k.nik.trim().toLowerCase()));
    const result = karyawanList.map((k) => {
      const key = k.nik.trim().toLowerCase();
      const base = evaluasiJatuhTempoKaryawan(k, byNik.get(key) || [], pengaturan);
      const aktifPg = (activePengajuanByNik.get(key) || []).sort((a, b) =>
        a.tanggalMulaiCuti < b.tanggalMulaiCuti ? 1 : -1
      );
      return {
        ...base,
        pengajuanAktif: aktifPg,
      };
    });

    // Pastikan pengajuan yang NIK-nya belum ada di master karyawan tetap muncul di Jatuh Tempo
    for (const [key, pgList] of activePengajuanByNik.entries()) {
      if (knownNiks.has(key) || pgList.length === 0) continue;
      const latest = pgList[0];
      const fallbackKaryawan: Karyawan = {
        nik: latest.nik,
        name: latest.karyawanSnapshot?.name || latest.nik,
        jobTitle: latest.karyawanSnapshot?.jobTitle || '',
        department: latest.karyawanSnapshot?.department || '-',
        section: latest.karyawanSnapshot?.section || '',
        level: latest.karyawanSnapshot?.level || 'Non Staff',
        golongan: latest.karyawanSnapshot?.golongan || '',
        doh: latest.karyawanSnapshot?.doh || '',
        poh: latest.karyawanSnapshot?.poh || '',
        area: latest.karyawanSnapshot?.area || '',
        phone: latest.karyawanSnapshot?.phone || '',
        emergencyNama1: latest.karyawanSnapshot?.emergencyNama1 || '',
        emergencyTelepon1: latest.karyawanSnapshot?.emergencyTelepon1 || '',
      };
      const base = evaluasiJatuhTempoKaryawan(fallbackKaryawan, byNik.get(key) || [], pengaturan);
      result.push({
        ...base,
        pengajuanAktif: pgList.sort((a, b) => (a.tanggalMulaiCuti < b.tanggalMulaiCuti ? 1 : -1)),
      });
    }

    return result;
  }, [karyawanList, riwayatList, pengajuanList, pengaturan]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    karyawanList.forEach((k) => {
      if (k.department) set.add(k.department);
    });
    return Array.from(set).sort();
  }, [karyawanList]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return evaluated
      .filter((row) => {
        if (deptFilter !== 'ALL' && row.karyawan.department !== deptFilter) return false;
        const isLewat = row.statusPeriodik === 'LEWAT' || row.statusTahunan === 'LEWAT';
        const isSegera = row.statusPeriodik === 'SEGERA' || row.statusTahunan === 'SEGERA';
        const hasPengajuan = row.pengajuanAktif.length > 0;
        if (filterMode === 'PERLU' && !isLewat && !isSegera && !hasPengajuan) return false;
        if (filterMode === 'LEWAT' && !isLewat) return false;
        if (filterMode === 'SEGERA' && !isSegera) return false;
        if (filterMode === 'DIAJUKAN' && !hasPengajuan) return false;
        if (q) {
          const hay = `${row.karyawan.nik} ${row.karyawan.name} ${row.karyawan.department}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aHas = a.pengajuanAktif.length > 0;
        const bHas = b.pengajuanAktif.length > 0;
        if (filterMode === 'DIAJUKAN' || (aHas !== bHas && (filterMode === 'PERLU' || filterMode === 'SEMUA'))) {
          if (aHas !== bHas) return aHas ? -1 : 1;
          const ta = a.pengajuanAktif[0]?.tanggalMulaiCuti || '';
          const tb = b.pengajuanAktif[0]?.tanggalMulaiCuti || '';
          return ta < tb ? 1 : -1;
        }
        return a.sisaHariPeriodik - b.sisaHariPeriodik;
      });
  }, [evaluated, deptFilter, filterMode, search]);

  const counts = useMemo(() => {
    let lewat = 0;
    let segera = 0;
    let diajukan = 0;
    for (const r of evaluated) {
      if (r.statusPeriodik === 'LEWAT' || r.statusTahunan === 'LEWAT') lewat += 1;
      else if (r.statusPeriodik === 'SEGERA' || r.statusTahunan === 'SEGERA') segera += 1;
      if (r.pengajuanAktif.length > 0) diajukan += 1;
    }
    return { lewat, segera, diajukan, total: evaluated.length };
  }, [evaluated]);

  const labelSisa = (hari: number) =>
    hari < 0 ? `Lewat ${Math.abs(hari)} hr` : hari === 0 ? 'Hari ini' : `${hari} hr lagi`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Pemantauan Jatuh Tempo
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Karyawan yang cuti periodik atau tahunannya sudah lewat maupun jatuh tempo dalam 30 hari ke depan.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <button
          type="button"
          onClick={() => setFilterMode('DIAJUKAN')}
          className="p-4 text-left hover:bg-karunia-50/60 transition-colors"
        >
          <div className="text-xs text-slate-500">Sudah Ada Pengajuan</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-karunia-700 mt-1">
            {counts.diajukan}
          </div>
        </button>
        <div className="p-4">
          <div className="text-xs text-slate-500">Sudah Lewat Jatuh Tempo</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-red-700 mt-1">
            {counts.lewat}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Dalam 30 Hari ke Depan</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-amber-700 mt-1">
            {counts.segera}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Total Master Karyawan</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {counts.total}
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto thin-scroll w-full lg:w-fit">
            {[
              { id: 'PERLU', label: 'Lewat + 30 Hari' },
              { id: 'DIAJUKAN', label: `Ada Pengajuan (${counts.diajukan})` },
              { id: 'LEWAT', label: 'Sudah Lewat' },
              { id: 'SEGERA', label: '30 Hari Lagi' },
              { id: 'SEMUA', label: 'Semua' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id as typeof filterMode)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  filterMode === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari NIK atau nama..."
                className="pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg w-full sm:w-60"
              />
            </div>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Departemen</option>
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto thin-scroll">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Karyawan</th>
                <th className="py-3 px-4">On Site Terakhir</th>
                <th className="py-3 px-4">JT Periodik</th>
                <th className="py-3 px-4">JT Tahunan</th>
                <th className="py-3 px-4 text-right">Sisa Tahunan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 px-4 text-center text-sm text-slate-500">
                    {karyawanList.length === 0
                      ? 'Belum ada data karyawan. Silakan unggah data_karyawan.xlsx di menu Impor Data.'
                      : 'Tidak ada karyawan dalam kategori filter ini.'}
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr
                    key={row.karyawan.nik}
                    onClick={() => onSelectKaryawan(row.karyawan.nik)}
                    className={`hover:bg-slate-50 cursor-pointer ${
                      row.pengajuanAktif.length > 0 ? 'bg-karunia-50/35 border-l-4 border-l-karunia-700' : ''
                    }`}
                  >
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{row.karyawan.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        <span className="font-mono">{row.karyawan.nik}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{row.karyawan.department}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{row.karyawan.level}</span>
                      </div>
                      {row.pengajuanAktif.length > 0 && (
                        <div className="text-[11px] font-semibold text-karunia-700 mt-1">
                          Pengajuan masuk: {formatIDDate(row.pengajuanAktif[0].tanggalMulaiCuti)}
                          {row.pengajuanAktif[0].tanggalAktif
                            ? ` → Onsite ${formatIDDate(row.pengajuanAktif[0].tanggalAktif)}`
                            : ''}{' '}
                          ({row.pengajuanAktif[0].status})
                          {row.pengajuanAktif.length > 1 ? ` · +${row.pengajuanAktif.length - 1} lainnya` : ''}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">
                      <div>{formatIDDate(row.onSiteTerakhir)}</div>
                      <div className="text-[11px] text-slate-500 font-sans">
                        {row.kalkulasi.sumberOnSite === 'doh' ? 'Dari DOH' : 'Riwayat APPROVED'}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs text-slate-900">
                        {formatIDDate(row.kalkulasi.jatuhTempoPeriodik)}
                      </div>
                      <div
                        className={`text-xs font-medium mt-0.5 ${
                          row.statusPeriodik === 'LEWAT'
                            ? 'text-red-700'
                            : row.statusPeriodik === 'SEGERA'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {labelSisa(row.sisaHariPeriodik)}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs text-slate-900">
                        {formatIDDate(row.kalkulasi.jatuhTempoTahunan)}
                      </div>
                      <div
                        className={`text-xs font-medium mt-0.5 ${
                          row.statusTahunan === 'LEWAT'
                            ? 'text-red-700'
                            : row.statusTahunan === 'SEGERA'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {row.statusTahunan === 'BELUM_BERHAK'
                          ? 'Belum 1 tahun'
                          : labelSisa(row.sisaHariTahunan)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-900">
                      {row.kalkulasi.sisaTahunanSebelum} hr
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
