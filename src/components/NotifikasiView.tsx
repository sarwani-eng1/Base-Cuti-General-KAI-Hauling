import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  Eye,
  Trash2,
} from 'lucide-react';
import type { Karyawan, PengajuanCuti, RiwayatCuti } from '../types/cuti';
import { formatIDDate } from '../lib/dateUtils';
import { buildNotifikasiList } from '../lib/notifikasiUtils';

interface Props {
  karyawanList: Karyawan[];
  pengajuanList: PengajuanCuti[];
  riwayatList: RiwayatCuti[];
  onSelectPengajuan: (item: PengajuanCuti) => void;
  onDeletePengajuan: (item: PengajuanCuti) => Promise<void>;
  onOpenMonitoring: () => void;
  onOpenJatuhTempo: () => void;
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void;
}

export function NotifikasiView({
  karyawanList,
  pengajuanList,
  riwayatList,
  onSelectPengajuan,
  onDeletePengajuan,
  onOpenMonitoring,
  onOpenJatuhTempo,
  onNotify,
}: Props) {
  const [filter, setFilter] = useState<'SEMUA' | 'DOUBLE' | 'MASUK'>('SEMUA');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { items, doubleCount, masukCount } = useMemo(
    () => buildNotifikasiList(pengajuanList, riwayatList, karyawanList),
    [pengajuanList, riwayatList, karyawanList]
  );

  const filtered = useMemo(() => {
    if (filter === 'DOUBLE') return items.filter((i) => i.kind === 'DOUBLE_DATA');
    if (filter === 'MASUK') return items.filter((i) => i.kind === 'DATA_MASUK');
    return items;
  }, [items, filter]);

  const handleConfirmDelete = async (pg: PengajuanCuti) => {
    setDeletingId(pg.id);
    try {
      await onDeletePengajuan(pg);
      setConfirmDeleteId(null);
      onNotify('success', `Pengajuan ${pg.nik} (${formatIDDate(pg.tanggalMulaiCuti)}) berhasil dihapus.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menghapus pengajuan.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Notifikasi &amp; Deteksi Double Data
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Pantau setiap pengajuan cuti yang masuk ke sistem dan peringatan jika nama serta tanggal bentrok dengan data lain atau database Riwayat Excel.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenMonitoring}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <Activity className="w-3.5 h-3.5" />
            Monitoring Cuti
          </button>
          <button
            type="button"
            onClick={onOpenJatuhTempo}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            Jatuh Tempo
          </button>
        </div>
      </div>

      {/* Ringkasan KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-xs text-slate-500">Alert Double Data</div>
          <div
            className={`font-mono tabular-nums text-2xl font-semibold mt-1 ${
              doubleCount > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {doubleCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {doubleCount > 0 ? 'Perlu hapus data duplikat baru' : 'Tidak ada data ganda'}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Total Data Masuk Sistem</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-karunia-700 mt-1">
            {masukCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Otomatis terhubung ke Monitoring &amp; Jatuh Tempo
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Data Unik Aman</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {Math.max(0, masukCount - doubleCount)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Tidak bentrok dengan riwayat atau pengajuan lain
          </div>
        </div>
      </div>

      {/* Filter tab */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {[
          { id: 'SEMUA', label: `Semua (${items.length})` },
          { id: 'DOUBLE', label: `Alert Double Data (${doubleCount})` },
          { id: 'MASUK', label: `Data Masuk Aman (${items.length - doubleCount})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id as typeof filter)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              filter === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* List notifikasi */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
            <Bell className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-800">
              {filter === 'DOUBLE'
                ? 'Tidak ada alert double data saat ini'
                : 'Belum ada notifikasi pengajuan cuti'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Setiap pengajuan cuti baru akan otomatis muncul di sini beserta pengecekan bentrok tanggal lintas database.
            </p>
          </div>
        ) : (
          filtered.map((item) => {
            const isDouble = item.kind === 'DOUBLE_DATA';
            const confirming = confirmDeleteId === item.pengajuan.id;
            const deleting = deletingId === item.pengajuan.id;

            return (
              <div
                key={item.id}
                className={`rounded-xl border p-4 sm:p-5 space-y-3 ${
                  isDouble
                    ? 'bg-red-50/60 border-red-200'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    {isDouble ? (
                      <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-5 h-5 text-karunia-700 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span
                          className={`text-xs font-bold uppercase tracking-wide ${
                            isDouble ? 'text-red-700' : 'text-karunia-700'
                          }`}
                        >
                          {isDouble ? 'Alert Double Data' : 'Data Masuk Sistem'}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="text-sm font-semibold text-slate-900">{item.nama}</span>
                        <span className="font-mono text-xs text-slate-500">({item.nik})</span>
                      </div>

                      <p className={`text-xs leading-relaxed ${isDouble ? 'text-red-900' : 'text-slate-700'}`}>
                        {item.pesan}
                      </p>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 font-mono pt-0.5">
                        <span>Tgl Ajuan: {formatIDDate(item.tanggalPengajuan)}</span>
                        <span>
                          Jadwal: {formatIDDate(item.tanggalMulai)} s/d {formatIDDate(item.pengajuan.tanggalAktif)}
                        </span>
                        <span>Status: {item.pengajuan.status}</span>
                        <span>Dept: {item.department}</span>
                      </div>

                      {isDouble && item.duplicates.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-red-200/80 space-y-1">
                          <div className="text-[11px] font-semibold text-red-800">
                            Bentrok dengan data berikut:
                          </div>
                          {item.duplicates.map((dup, idx) => (
                            <div
                              key={`${dup.kind}_${dup.refId}_${idx}`}
                              className="text-[11px] text-red-800 flex flex-wrap items-center gap-x-2"
                            >
                              <span>• {dup.label}</span>
                              <span aria-hidden="true">—</span>
                              <span className="font-mono">
                                {formatIDDate(dup.tanggalMulai)} s/d {formatIDDate(dup.tanggalAktif)}
                              </span>
                              <span className="font-semibold">
                                ({dup.matchType === 'TANGGAL_SAMA' ? 'Tanggal Sama' : 'Tanggal Beririsan'})
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Aksi */}
                  <div className="flex items-center gap-2 shrink-0 flex-wrap pl-8 lg:pl-0">
                    <button
                      type="button"
                      onClick={() => onSelectPengajuan(item.pengajuan)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Lihat Detail
                    </button>

                    {confirming ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={deleting}
                          onClick={() => void handleConfirmDelete(item.pengajuan)}
                          className="inline-flex items-center px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg whitespace-nowrap"
                        >
                          {deleting ? 'Menghapus...' : 'Ya, Hapus Baru'}
                        </button>
                        <button
                          type="button"
                          disabled={deleting}
                          onClick={() => setConfirmDeleteId(null)}
                          className="inline-flex items-center px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.pengajuan.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                          isDouble
                            ? 'text-white bg-red-600 hover:bg-red-700'
                            : 'text-red-700 bg-white border border-red-200 hover:bg-red-50'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {isDouble ? 'Hapus Data Baru' : 'Hapus'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
