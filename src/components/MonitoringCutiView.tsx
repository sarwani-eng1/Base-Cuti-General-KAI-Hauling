import { useMemo, useState } from 'react';
import { CalendarCheck, Check, Download, Search, X } from 'lucide-react';
import type {
  Karyawan,
  MonitoringCutiRow,
  PengajuanCuti,
  Pengaturan,
  RiwayatCuti,
} from '../types/cuti';
import { formatIDDate, todayISO } from '../lib/dateUtils';
import { buildMonitoringRows, STATUS_MONITORING_META } from '../lib/monitoringUtils';
import { generateAndDownloadMonitoringPdf } from '../lib/pdfGenerator';

interface Props {
  karyawanList: Karyawan[];
  pengajuanList: PengajuanCuti[];
  riwayatList: RiwayatCuti[];
  pengaturan: Pengaturan;
  onSaveAktualOnsite: (
    pengajuanId: string,
    aktualOnsite: string,
    catatanOnsite: string
  ) => Promise<void>;
  onSelectPengajuan: (item: PengajuanCuti) => void;
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void;
}

type FilterMode = 'SEMUA' | 'PENGAJUAN' | 'AKTIF' | 'MUNDUR' | 'SEDANG_CUTI' | 'SELESAI';

export function MonitoringCutiView({
  karyawanList,
  pengajuanList,
  riwayatList,
  pengaturan,
  onSaveAktualOnsite,
  onSelectPengajuan,
  onNotify,
}: Props) {
  const [filterMode, setFilterMode] = useState<FilterMode>('SEMUA');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Inline editor aktual onsite
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editTanggal, setEditTanggal] = useState(todayISO());
  const [editCatatan, setEditCatatan] = useState('');
  const [saving, setSaving] = useState(false);

  const rows = useMemo(
    () => buildMonitoringRows(karyawanList, pengajuanList, riwayatList, todayISO()),
    [karyawanList, pengajuanList, riwayatList]
  );

  const departments = useMemo(() => {
    const s = new Set<string>();
    rows.forEach((r) => {
      if (r.department && r.department !== '-') s.add(r.department);
    });
    return Array.from(s).sort();
  }, [rows]);

  const counts = useMemo(() => {
    let pengajuan = 0;
    let mundur = 0;
    let hariIni = 0;
    let sedangCuti = 0;
    let sesuaiJadwal = 0;
    for (const r of rows) {
      if (r.sumber === 'pengajuan') pengajuan += 1;
      if (r.statusOnsite === 'MUNDUR_ONSITE' || r.statusOnsite === 'ONSITE_MUNDUR') mundur += 1;
      if (r.statusOnsite === 'WAJIB_HARI_INI') hariIni += 1;
      if (r.statusOnsite === 'SEDANG_CUTI') sedangCuti += 1;
      if (r.statusOnsite === 'ONSITE_SESUAI_JADWAL' || r.statusOnsite === 'ONSITE_LEBIH_AWAL') {
        sesuaiJadwal += 1;
      }
    }
    return { total: rows.length, pengajuan, mundur, hariIni, sedangCuti, sesuaiJadwal };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (deptFilter !== 'ALL' && r.department !== deptFilter) return false;
      if (filterMode === 'PENGAJUAN') {
        if (r.sumber !== 'pengajuan') return false;
      } else if (filterMode === 'AKTIF') {
        if (!['SEDANG_CUTI', 'WAJIB_HARI_INI', 'MUNDUR_ONSITE', 'BELUM_CUTI'].includes(r.statusOnsite)) {
          return false;
        }
      } else if (filterMode === 'MUNDUR') {
        if (!['MUNDUR_ONSITE', 'ONSITE_MUNDUR'].includes(r.statusOnsite)) return false;
      } else if (filterMode === 'SEDANG_CUTI') {
        if (!['SEDANG_CUTI', 'WAJIB_HARI_INI'].includes(r.statusOnsite)) return false;
      } else if (filterMode === 'SELESAI') {
        if (!['ONSITE_SESUAI_JADWAL', 'ONSITE_MUNDUR', 'ONSITE_LEBIH_AWAL'].includes(r.statusOnsite)) {
          return false;
        }
      }
      if (q) {
        const hay = `${r.nik} ${r.nama} ${r.department} ${r.nomorSurat}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, deptFilter, filterMode, search]);

  const openEditor = (row: MonitoringCutiRow) => {
    setEditingRowId(row.id);
    setEditTanggal(row.aktualOnsite || todayISO());
    setEditCatatan(row.catatanOnsite || '');
  };

  const handleSaveEditor = async (row: MonitoringCutiRow) => {
    if (!row.pengajuanId) return;
    setSaving(true);
    try {
      await onSaveAktualOnsite(row.pengajuanId, editTanggal, editCatatan);
      setEditingRowId(null);
      onNotify('success', `Tanggal aktual onsite ${row.nama} berhasil diperbarui.`);
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = async () => {
    try {
      await generateAndDownloadMonitoringPdf(filtered, pengaturan);
      onNotify('success', `PDF Monitoring Cuti (${filtered.length} baris) berhasil diunduh.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membuat PDF Monitoring.');
    }
  };

  const toneClass = (tone: string) => {
    if (tone === 'red') return 'text-red-700';
    if (tone === 'emerald') return 'text-emerald-700';
    if (tone === 'amber') return 'text-amber-700';
    if (tone === 'blue') return 'text-karunia-700';
    return 'text-slate-600';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Monitoring Cuti &amp; Pengingat Onsite
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Pantau sisa waktu kembali onsite setiap karyawan dan status kedatangan (sesuai jadwal atau mundur onsite) · Hari ini:{' '}
            <span className="font-mono font-medium text-slate-900">{formatIDDate(todayISO())}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleExportPdf()}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-karunia-700 hover:bg-karunia-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          Export PDF Monitoring
        </button>
      </div>

      {/* Ringkasan KPI flat */}
      <div className="grid grid-cols-2 lg:grid-cols-5 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden">
        <button
          type="button"
          onClick={() => setFilterMode('PENGAJUAN')}
          className={`p-4 text-left transition-colors ${
            filterMode === 'PENGAJUAN' ? 'bg-karunia-50/70' : 'hover:bg-slate-50'
          }`}
        >
          <div className="text-xs text-slate-500">Pengajuan Sistem</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-karunia-700 mt-1">
            {counts.pengajuan}
          </div>
        </button>
        <div className="p-4">
          <div className="text-xs text-slate-500">Sedang Cuti (Countdown)</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-karunia-700 mt-1">
            {counts.sedangCuti}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Wajib Onsite Hari Ini</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-amber-700 mt-1">
            {counts.hariIni}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Mundur / Telat Onsite</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-red-700 mt-1">
            {counts.mundur}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Onsite Sesuai Jadwal</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 mt-1">
            {counts.sesuaiJadwal}
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto thin-scroll w-full lg:w-fit">
            {[
              { id: 'SEMUA', label: 'Semua' },
              { id: 'PENGAJUAN', label: `Pengajuan Sistem (${counts.pengajuan})` },
              { id: 'AKTIF', label: 'Aktif / Berjalan' },
              { id: 'SEDANG_CUTI', label: 'Remind Onsite' },
              { id: 'MUNDUR', label: 'Mundur Onsite' },
              { id: 'SELESAI', label: 'Sudah Onsite' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterMode(t.id as FilterMode)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filterMode === t.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari NIK, nama, no. surat..."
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
          <table className="w-full text-left border-collapse min-w-[960px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Karyawan</th>
                <th className="py-3 px-4">Mulai / Target Onsite</th>
                <th className="py-3 px-4">Aktual Onsite</th>
                <th className="py-3 px-4">Reminder Waktu</th>
                <th className="py-3 px-4">Status Onsite</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 px-4 text-center text-sm text-slate-500">
                    Belum ada data cuti untuk dimonitor. Pengajuan baru yang disimpan maupun riwayat Excel akan tampil otomatis di sini.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => {
                  const meta = STATUS_MONITORING_META[row.statusOnsite];
                  const isEditing = editingRowId === row.id;

                  const isSystem = row.sumber === 'pengajuan';

                  return (
                    <tr
                      key={row.id}
                      className={
                        isSystem
                          ? 'bg-karunia-50/35 border-l-4 border-l-karunia-700 hover:bg-karunia-50/60'
                          : 'hover:bg-slate-50'
                      }
                    >
                      <td className="py-3 px-4 align-top">
                        <button
                          type="button"
                          onClick={() => row.pengajuanRef && onSelectPengajuan(row.pengajuanRef)}
                          className={`text-left font-medium text-slate-900 ${
                            row.pengajuanRef ? 'hover:text-karunia-700 hover:underline' : 'cursor-default'
                          }`}
                        >
                          {row.nama}
                        </button>
                        <div className="text-xs text-slate-500 mt-0.5">
                          <span className="font-mono">{row.nik}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{row.department}</span>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono">{row.nomorSurat}</span>
                          {isSystem && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-semibold text-karunia-700">SISTEM</span>
                            </>
                          )}
                          {row.statusPengajuan === 'MENUNGGU' && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-semibold text-amber-700">MENUNGGU</span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top font-mono text-xs">
                        <div className="text-slate-500">Mulai: {formatIDDate(row.mulaiCuti)}</div>
                        <div className="text-slate-900 font-semibold mt-0.5">
                          Target: {formatIDDate(row.targetOnsite)}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top">
                        {isEditing ? (
                          <div className="space-y-1.5 w-48">
                            <input
                              type="date"
                              value={editTanggal}
                              onChange={(e) => setEditTanggal(e.target.value)}
                              className="w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded"
                            />
                            <input
                              value={editCatatan}
                              onChange={(e) => setEditCatatan(e.target.value)}
                              placeholder="Alasan jika mundur..."
                              className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                            />
                          </div>
                        ) : (
                          <div>
                            <div className="font-mono text-xs text-slate-900">
                              {row.aktualOnsite ? formatIDDate(row.aktualOnsite) : 'Belum tercatat'}
                            </div>
                            {row.catatanOnsite && (
                              <div className="text-[11px] text-slate-500 mt-0.5 max-w-[180px] truncate">
                                {row.catatanOnsite}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top font-mono text-xs font-medium text-slate-800">
                        {row.reminderLabel}
                      </td>

                      <td className="py-3 px-4 align-top">
                        <span className={`text-xs font-semibold ${toneClass(meta.tone)}`}>
                          {meta.label}
                        </span>
                      </td>

                      <td className="py-3 px-4 align-top text-right">
                        {row.pengajuanId ? (
                          isEditing ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void handleSaveEditor(row)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingRowId(null)}
                                className="p-1.5 text-slate-600 bg-white border border-slate-300 hover:bg-slate-100 rounded-md"
                                aria-label="Batal"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openEditor(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                            >
                              <CalendarCheck className="w-3.5 h-3.5" />
                              {row.aktualOnsite ? 'Ubah Aktual' : 'Catat Onsite'}
                            </button>
                          )
                        ) : (
                          <span className="text-[11px] text-slate-400">Riwayat Excel</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
