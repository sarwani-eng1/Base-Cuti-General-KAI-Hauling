import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, Search } from 'lucide-react';
import type { Karyawan, PengajuanCuti, Pengaturan, RiwayatCuti } from '../types/cuti';
import { pad2, todayISO } from '../lib/dateUtils';
import { buildRosterMatrix, NAMA_BULAN_ID, type RosterCellCode } from '../lib/monitoringUtils';
import { generateAndDownloadRosterPdf } from '../lib/pdfGenerator';

interface Props {
  karyawanList: Karyawan[];
  pengajuanList: PengajuanCuti[];
  riwayatList: RiwayatCuti[];
  pengaturan: Pengaturan;
  onSelectKaryawan: (nik: string) => void;
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void;
}

const CELL_STYLE: Record<RosterCellCode, string> = {
  O: 'text-slate-300',
  C: 'bg-karunia-700 text-white font-semibold',
  M: 'bg-amber-300 text-slate-900 font-semibold',
  T: 'bg-sky-700 text-white font-semibold',
  L: 'bg-red-600 text-white font-semibold',
};

export function RosterCutiView({
  karyawanList,
  pengajuanList,
  riwayatList,
  pengaturan,
  onSelectKaryawan,
  onNotify,
}: Props) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1); // 1..12
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [onlyActive, setOnlyActive] = useState(false);

  const departments = useMemo(() => {
    const s = new Set<string>();
    karyawanList.forEach((k) => {
      if (k.department) s.add(k.department);
    });
    return Array.from(s).sort();
  }, [karyawanList]);

  const filteredKaryawan = useMemo(() => {
    const q = search.trim().toLowerCase();
    return karyawanList.filter((k) => {
      if (deptFilter !== 'ALL' && k.department !== deptFilter) return false;
      if (levelFilter !== 'ALL' && k.level !== levelFilter) return false;
      if (q && !`${k.nik} ${k.name} ${k.department}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [karyawanList, deptFilter, levelFilter, search]);

  const matrix = useMemo(() => {
    const full = buildRosterMatrix(
      filteredKaryawan,
      pengajuanList,
      riwayatList,
      year,
      month,
      todayISO()
    );
    if (!onlyActive) return full;
    return {
      ...full,
      rows: full.rows.filter(
        (r) => r.totalCutiHari > 0 || r.totalMenungguHari > 0 || r.totalTelatHari > 0
      ),
    };
  }, [filteredKaryawan, pengajuanList, riwayatList, year, month, onlyActive]);

  const stepMonth = (delta: number) => {
    let m = month + delta;
    let y = year;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setMonth(m);
    setYear(y);
  };

  const handleExportPdf = async () => {
    try {
      await generateAndDownloadRosterPdf(matrix, pengaturan);
      onNotify(
        'success',
        `PDF Roster Cuti ${NAMA_BULAN_ID[month - 1]} ${year} berhasil diunduh.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membuat PDF Roster.');
    }
  };

  const handleExportCsv = () => {
    const header = [
      'NIK',
      'Nama',
      'Department',
      'Level',
      ...Array.from({ length: matrix.daysInMonth }, (_, i) => String(i + 1)),
      'Total Cuti',
      'Total Menunggu',
      'Total Mundur',
    ];
    const csvRows = [
      header.join(','),
      ...matrix.rows.map((r) =>
        [
          `"${r.karyawan.nik}"`,
          `"${r.karyawan.name}"`,
          `"${r.karyawan.department}"`,
          `"${r.karyawan.level}"`,
          ...r.days,
          r.totalCutiHari,
          r.totalMenungguHari,
          r.totalTelatHari,
        ].join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Roster_Cuti_${year}_${pad2(month)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    onNotify('success', `CSV Roster Cuti ${NAMA_BULAN_ID[month - 1]} ${year} diunduh.`);
  };

  const today = todayISO();
  const ymPrefix = `${year}-${pad2(month)}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Roster Cuti Otomatis
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Tersinkron otomatis dari Master Karyawan, Riwayat Cuti Excel, dan pengajuan Google Form tanpa input manual ulang.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={matrix.rows.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => void handleExportPdf()}
            disabled={matrix.rows.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-karunia-700 hover:bg-karunia-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Export PDF Roster
          </button>
        </div>
      </div>

      {/* Navigasi Bulan & Legenda */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => stepMonth(-1)}
            className="p-2 border border-slate-300 rounded-lg hover:bg-slate-50"
            aria-label="Bulan sebelumnya"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="font-display font-bold text-base text-slate-900 min-w-[160px] text-center">
            {NAMA_BULAN_ID[month - 1]} {year}
          </div>
          <button
            type="button"
            onClick={() => stepMonth(1)}
            className="p-2 border border-slate-300 rounded-lg hover:bg-slate-50"
            aria-label="Bulan berikutnya"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-4 rounded-sm bg-karunia-700 text-white text-[10px] font-bold flex items-center justify-center">
              C
            </span>
            Cuti Approved
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-4 rounded-sm bg-amber-300 text-slate-900 text-[10px] font-bold flex items-center justify-center">
              M
            </span>
            Menunggu
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-4 rounded-sm bg-sky-700 text-white text-[10px] font-bold flex items-center justify-center">
              T
            </span>
            Target Onsite
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-4 rounded-sm bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
              L
            </span>
            Mundur Onsite
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-4 rounded-sm border border-slate-200 text-slate-400 text-[10px] flex items-center justify-center">
              ·
            </span>
            Onsite / Kerja
          </span>
        </div>
      </div>

      {/* Filter & Grid Matriks */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari NIK atau nama..."
                className="pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg w-52"
              />
            </div>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Departemen</option>
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Level</option>
              <option value="Staff">Staff</option>
              <option value="Manager">Manager</option>
              <option value="Non Staff">Non Staff</option>
            </select>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyActive}
              onChange={(e) => setOnlyActive(e.target.checked)}
              className="rounded border-slate-300 text-karunia-700"
            />
            Hanya tampilkan yang ada jadwal cuti bulan ini
          </label>
        </div>

        <div className="overflow-x-auto thin-scroll">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="sticky left-0 z-10 bg-slate-50 py-2.5 px-3 text-left font-semibold text-slate-700 border-r border-slate-200 min-w-[210px]">
                  Karyawan ({matrix.rows.length})
                </th>
                {Array.from({ length: matrix.daysInMonth }, (_, i) => {
                  const d = i + 1;
                  const iso = `${ymPrefix}-${pad2(d)}`;
                  const isToday = iso === today;
                  return (
                    <th
                      key={d}
                      className={`py-2 px-0.5 text-center font-mono tabular-nums font-semibold min-w-[26px] border-r border-slate-100 ${
                        isToday ? 'bg-karunia-100 text-karunia-900' : 'text-slate-600'
                      }`}
                    >
                      {d}
                    </th>
                  );
                })}
                <th className="py-2.5 px-2 text-center font-semibold text-slate-700 min-w-[54px]">
                  Cuti
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {matrix.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={matrix.daysInMonth + 2}
                    className="py-12 px-4 text-center text-sm text-slate-500"
                  >
                    Belum ada jadwal roster cuti yang sesuai filter bulan ini.
                  </td>
                </tr>
              ) : (
                matrix.rows.map((row) => (
                  <tr key={row.karyawan.nik} className="hover:bg-slate-50">
                    <td className="sticky left-0 z-10 bg-white py-2 px-3 border-r border-slate-200">
                      <button
                        type="button"
                        onClick={() => onSelectKaryawan(row.karyawan.nik)}
                        className="text-left block w-full hover:text-karunia-700"
                      >
                        <div className="font-medium text-slate-900 truncate max-w-[185px]">
                          {row.karyawan.name}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono truncate">
                          {row.karyawan.nik} · {row.karyawan.department}
                        </div>
                      </button>
                    </td>
                    {row.days.map((code, idx) => (
                      <td
                        key={idx}
                        title={`${row.karyawan.name} — Tgl ${idx + 1}: ${
                          code === 'C'
                            ? 'Cuti Approved'
                            : code === 'M'
                              ? 'Menunggu Persetujuan'
                              : code === 'T'
                                ? 'Target Kembali Onsite'
                                : code === 'L'
                                  ? 'Mundur / Lewat Target Onsite'
                                  : 'Onsite / Kerja'
                        }`}
                        className={`text-center font-mono text-[10px] border-r border-slate-100 py-2 ${CELL_STYLE[code]}`}
                      >
                        {code === 'O' ? '·' : code}
                      </td>
                    ))}
                    <td className="text-center font-mono tabular-nums text-[11px] font-semibold text-slate-800 px-2">
                      {row.totalCutiHari > 0 ? `${row.totalCutiHari}h` : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {matrix.rows.length > 0 && (
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 font-mono text-[10px]">
                  <td className="sticky left-0 z-10 bg-slate-50 py-2 px-3 font-sans font-semibold text-slate-700 border-r border-slate-200">
                    Total Cuti / Hari
                  </td>
                  {matrix.dailyCounts.map((dc, idx) => (
                    <td
                      key={idx}
                      className={`text-center py-2 border-r border-slate-100 tabular-nums font-semibold ${
                        dc.cuti > 0 ? 'text-karunia-800' : 'text-slate-400'
                      }`}
                    >
                      {dc.cuti || 0}
                    </td>
                  ))}
                  <td />
                </tr>
                <tr className="bg-slate-50 border-t border-slate-100 font-mono text-[10px]">
                  <td className="sticky left-0 z-10 bg-slate-50 py-2 px-3 font-sans font-semibold text-red-700 border-r border-slate-200">
                    Total Mundur Onsite
                  </td>
                  {matrix.dailyCounts.map((dc, idx) => (
                    <td
                      key={idx}
                      className={`text-center py-2 border-r border-slate-100 tabular-nums font-semibold ${
                        dc.telat > 0 ? 'text-red-700' : 'text-slate-400'
                      }`}
                    >
                      {dc.telat || 0}
                    </td>
                  ))}
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
