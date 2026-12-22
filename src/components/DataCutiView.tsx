import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  RotateCw,
  Trash2,
} from 'lucide-react';
import {
  getApprovalChain,
  LABEL_PERINGATAN,
  STATUS_PENGAJUAN_LABEL,
  type LogPengirimanForm,
  type PengajuanCuti,
  type Pengaturan,
  type RiwayatCuti,
} from '../types/cuti';
import { formatIDDate, getMonthYearKey } from '../lib/dateUtils';
import { generateAndDownloadFormSarana, generateAndDownloadSuratCuti } from '../lib/pdfGenerator';

interface Props {
  pengajuanList: PengajuanCuti[];
  riwayatList: RiwayatCuti[];
  logList: LogPengirimanForm[];
  pengaturan: Pengaturan;
  loading: boolean;
  onRefresh: () => void;
  onSyncGoogleForm?: () => void;
  syncingGForm?: boolean;
  onOpenPengaturan?: () => void;
  onOpenNewModal: () => void;
  onSelectItem: (item: PengajuanCuti) => void;
  onEditItem?: (item: PengajuanCuti) => void;
  onDeleteItem?: (item: PengajuanCuti) => Promise<void>;
  onRetryLog: (item: LogPengirimanForm) => Promise<void>;
  doubleAlertCount?: number;
  onOpenNotifikasi?: () => void;
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void;
}

export function DataCutiView({
  pengajuanList,
  riwayatList,
  logList,
  pengaturan,
  loading,
  onRefresh,
  onSyncGoogleForm,
  syncingGForm = false,
  onOpenPengaturan,
  onOpenNewModal,
  onSelectItem,
  onEditItem,
  onDeleteItem,
  onRetryLog,
  doubleAlertCount = 0,
  onOpenNotifikasi,
  onNotify,
}: Props) {
  const [activeTab, setActiveTab] = useState<'pengajuan' | 'log'>('pengajuan');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const departments = useMemo(() => {
    const set = new Set<string>();
    pengajuanList.forEach((p) => {
      if (p.karyawanSnapshot?.department) set.add(p.karyawanSnapshot.department);
    });
    return Array.from(set).sort();
  }, [pengajuanList]);

  const months = useMemo(() => {
    const set = new Set<string>();
    pengajuanList.forEach((p) => {
      const m = getMonthYearKey(p.tanggalPengajuan);
      if (m) set.add(m);
    });
    return Array.from(set).sort().reverse();
  }, [pengajuanList]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pengajuanList.filter((p) => {
      if (deptFilter !== 'ALL' && (p.karyawanSnapshot?.department || '') !== deptFilter) return false;
      if (levelFilter !== 'ALL' && (p.karyawanSnapshot?.level || '') !== levelFilter) return false;
      if (monthFilter !== 'ALL' && getMonthYearKey(p.tanggalPengajuan) !== monthFilter) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (q) {
        const hay = `${p.nik} ${p.karyawanSnapshot?.name || ''} ${p.nomorSurat || ''} ${p.lokasiTujuan || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [pengajuanList, deptFilter, levelFilter, monthFilter, statusFilter, search]);

  const waitingRiwayatCount = useMemo(
    () => riwayatList.filter((r) => r.status === 'WAITING').length,
    [riwayatList]
  );

  const stats = useMemo(() => {
    return {
      total: pengajuanList.length,
      menunggu: pengajuanList.filter((p) => p.status === 'MENUNGGU').length,
      approved: pengajuanList.filter((p) => p.status === 'APPROVED').length,
      warning: pengajuanList.filter((p) => p.peringatan && p.peringatan.length > 0).length,
      gagalLog: logList.filter((l) => l.statusKirim === 'GAGAL').length,
    };
  }, [pengajuanList, logList]);

  const handleQuickPdf = async (
    e: React.MouseEvent,
    item: PengajuanCuti,
    kind: 'cuti' | 'sarana'
  ) => {
    e.stopPropagation();
    try {
      if (kind === 'cuti') {
        await generateAndDownloadSuratCuti(item, pengaturan);
        onNotify('success', `PDF Surat Cuti ${item.nik} diunduh.`);
      } else {
        await generateAndDownloadFormSarana(item, pengaturan);
        onNotify('success', `PDF Form Sarana ${item.nik} diunduh.`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membuat PDF.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header aksi */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Data Cuti Karyawan
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Daftar pengajuan dari Google Form maupun input admin · Site {pengaturan.siteName}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onSyncGoogleForm && (
            <button
              type="button"
              disabled={syncingGForm}
              onClick={
                pengaturan.googleFormId ||
                (pengaturan.linkGoogleForm && pengaturan.linkGoogleForm.includes('/forms/d/'))
                  ? onSyncGoogleForm
                  : onOpenPengaturan || onSyncGoogleForm
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-karunia-800 bg-karunia-50 border border-karunia-200 hover:bg-karunia-100 disabled:opacity-60 rounded-lg whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${syncingGForm ? 'animate-spin' : ''}`} />
              {syncingGForm ? 'Menarik GForm...' : 'Tarik Respons GForm'}
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <RefreshCw className="w-4 h-4" />
            Muat Ulang
          </button>
          <button
            type="button"
            onClick={onOpenNewModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-karunia-700 hover:bg-karunia-800 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah Pengajuan
          </button>
        </div>
      </div>

      {/* Ringkasan KPI flat */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-xs text-slate-500">Total Pengajuan</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {stats.total}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Menunggu Persetujuan</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-amber-700 mt-1">
            {stats.menunggu}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Disetujui (APPROVED)</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 mt-1">
            {stats.approved}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Perlu Pemeriksaan</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-red-700 mt-1">
            {stats.warning}
          </div>
          {waitingRiwayatCount > 0 && (
            <div className="text-xs text-amber-700 mt-0.5">
              +{waitingRiwayatCount} Waiting di riwayat Excel
            </div>
          )}
        </div>
      </div>

      {doubleAlertCount > 0 && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-red-900">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">
                Terdeteksi {doubleAlertCount} Alert Double Data!
              </span>{' '}
              Ada pengajuan yang memiliki nama dan tanggal bentrok dengan data lain atau database Riwayat Excel. Hapus pengajuan yang baru diajukan untuk mengatasinya.
            </div>
          </div>
          {onOpenNotifikasi && (
            <button
              type="button"
              onClick={onOpenNotifikasi}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap shrink-0"
            >
              Cek Notifikasi ({doubleAlertCount})
            </button>
          )}
        </div>
      )}

      {/* Tab Pengajuan vs Log Gagal */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('pengajuan')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'pengajuan' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Daftar Pengajuan ({pengajuanList.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('log')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'log' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Log Kirim Gagal ({stats.gagalLog})
        </button>
      </div>

      {activeTab === 'pengajuan' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Filter Bar */}
          <div className="p-4 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative lg:col-span-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari NIK, nama, no. surat..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-karunia-600/25 focus:border-karunia-600"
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
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Level</option>
              <option value="Staff">Staff</option>
              <option value="Manager">Manager</option>
              <option value="Non Staff">Non Staff</option>
            </select>
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono"
            >
              <option value="ALL">Semua Bulan</option>
              {months.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Status</option>
              <option value="MENUNGGU">Menunggu Persetujuan</option>
              <option value="APPROVED">Disetujui (Approved)</option>
              <option value="REJECTED">Cancel</option>
            </select>
          </div>

          {/* Table */}
          <div className="overflow-x-auto thin-scroll">
            <table className="w-full text-left border-collapse min-w-[920px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">No. Surat / Tgl Ajuan</th>
                  <th className="py-3 px-4">Karyawan</th>
                  <th className="py-3 px-4">Jenis &amp; Jadwal Cuti</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4">Status &amp; Peringatan</th>
                  <th className="py-3 px-4 text-right">PDF &amp; Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={6} className="py-4 px-4">
                        <div className="h-4 bg-slate-100 rounded animate-pulse" />
                      </td>
                    </tr>
                  ))
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 px-4 text-center">
                      <p className="text-sm font-medium text-slate-800">
                        Belum ada pengajuan cuti yang sesuai filter
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        Data baru dari Google Form akan tampil otomatis di sini, atau klik Tambah Pengajuan untuk simulasi.
                      </p>
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => onSelectItem(item)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 align-top">
                        <div className="font-mono text-xs font-medium text-slate-900">
                          {item.nomorSurat || 'Belum terbit'}
                        </div>
                        <div className="font-mono text-xs text-slate-500 mt-0.5">
                          {formatIDDate(item.tanggalPengajuan)}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="font-medium text-slate-900">
                          {item.karyawanSnapshot?.name || 'NIK Tidak Ditemukan'}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          <span className="font-mono">{item.nik}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{item.karyawanSnapshot?.department || '-'}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{item.karyawanSnapshot?.level || '-'}</span>
                          {getApprovalChain(item.karyawanSnapshot).isDeptHead && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-semibold text-karunia-700">Approval: DPM</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="text-slate-900 text-xs font-medium">
                          {item.jenisCuti.join(' + ')}
                        </div>
                        <div className="font-mono text-xs text-slate-500 mt-0.5">
                          {formatIDDate(item.tanggalMulaiCuti)} s/d {formatIDDate(item.tanggalAktif)}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top text-right font-mono tabular-nums text-xs text-slate-900">
                        {item.totalHari} hr
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div
                          className={`text-xs font-semibold ${
                            item.status === 'APPROVED'
                              ? 'text-emerald-700'
                              : item.status === 'REJECTED'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {STATUS_PENGAJUAN_LABEL[item.status] || item.status}
                        </div>
                        {item.peringatan && item.peringatan.length > 0 && (
                          <div className="mt-1 space-y-0.5">
                            {item.peringatan.slice(0, 2).map((code) => (
                              <div
                                key={code}
                                className={`text-[11px] flex items-center gap-1 ${
                                  LABEL_PERINGATAN[code]?.tingkat === 'error'
                                    ? 'text-red-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>{LABEL_PERINGATAN[code]?.label || code}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top text-right">
                        <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={(e) => handleQuickPdf(e, item, 'cuti')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-karunia-700 bg-white border border-slate-300 hover:bg-karunia-50 rounded-md whitespace-nowrap"
                          >
                            <Download className="w-3 h-3" />
                            Cuti
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleQuickPdf(e, item, 'sarana')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap"
                          >
                            <Download className="w-3 h-3" />
                            Sarana
                          </button>
                          {onEditItem && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteId(null);
                                onEditItem(item);
                              }}
                              title="Edit pengajuan cuti & sarana"
                              aria-label={`Edit pengajuan ${item.nik}`}
                              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit
                            </button>
                          )}
                          {onDeleteItem &&
                            (confirmDeleteId === item.id ? (
                              <div
                                className="inline-flex items-center gap-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  disabled={deletingId === item.id}
                                  onClick={async () => {
                                    setDeletingId(item.id);
                                    try {
                                      await onDeleteItem(item);
                                      setConfirmDeleteId(null);
                                    } catch (err) {
                                      onNotify(
                                        'error',
                                        err instanceof Error ? err.message : 'Gagal menghapus pengajuan.'
                                      );
                                    } finally {
                                      setDeletingId(null);
                                    }
                                  }}
                                  className="inline-flex items-center px-2 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-md whitespace-nowrap"
                                >
                                  {deletingId === item.id ? 'Menghapus...' : 'Ya, Hapus'}
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingId === item.id}
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="inline-flex items-center px-2 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeleteId(item.id);
                                }}
                                title="Hapus pengajuan cuti"
                                aria-label={`Hapus pengajuan ${item.nik}`}
                                className="inline-flex items-center justify-center p-1.5 text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-md"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto thin-scroll">
            <table className="w-full text-left border-collapse min-w-[700px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Response ID</th>
                  <th className="py-3 px-4">NIK</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Pesan Error</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {logList.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 px-4 text-center text-sm text-slate-500">
                      Tidak ada pengiriman Google Form yang gagal tercatat.
                    </td>
                  </tr>
                ) : (
                  logList.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-xs text-slate-900">{log.responseId}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700">{log.nik || '-'}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-xs font-semibold ${
                            log.statusKirim === 'SELESAI' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {log.statusKirim} ({log.jumlahCoba}x)
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">
                        {log.pesanError || '-'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {log.statusKirim === 'GAGAL' && (
                          <button
                            type="button"
                            disabled={retryingId === log.id}
                            onClick={async () => {
                              setRetryingId(log.id);
                              try {
                                await onRetryLog(log);
                              } finally {
                                setRetryingId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-karunia-700 hover:bg-karunia-800 disabled:opacity-50 rounded-md whitespace-nowrap"
                          >
                            <RotateCw className="w-3 h-3" />
                            Kirim Ulang
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
