import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Link2,
  Pencil,
  Trash2,
  User,
  X,
  XCircle,
} from 'lucide-react';
import {
  getApprovalChain,
  LABEL_PERINGATAN,
  STATUS_PENGAJUAN_LABEL,
  type PengajuanCuti,
  type Pengaturan,
} from '../types/cuti';
import { formatIDDate } from '../lib/dateUtils';
import { generateAndDownloadFormSarana, generateAndDownloadSuratCuti } from '../lib/pdfGenerator';

interface Props {
  item: PengajuanCuti | null;
  pengaturan: Pengaturan;
  onClose: () => void;
  onApprove: (item: PengajuanCuti, note: string) => Promise<void>;
  onReject: (item: PengajuanCuti, note: string) => Promise<void>;
  onSetPending?: (item: PengajuanCuti, note: string) => Promise<void>;
  onEdit?: (item: PengajuanCuti) => void;
  onDelete: (item: PengajuanCuti) => Promise<void>;
  onPublishDownload?: (item: PengajuanCuti) => Promise<string>;
  onOpenProfil: (nik: string) => void;
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void;
}

export function DetailPengajuanDrawer({
  item,
  pengaturan,
  onClose,
  onApprove,
  onReject,
  onSetPending,
  onEdit,
  onDelete,
  onPublishDownload,
  onOpenProfil,
  onNotify,
}: Props) {
  const [catatan, setCatatan] = useState(item?.catatanAdmin || '');
  const [busy, setBusy] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!item) return null;
  const k = item.karyawanSnapshot || {};
  const p = item.penggantiSnapshot || {};
  const kalk = item.kalkulasi;
  const approval = getApprovalChain(k);

  const handleDownloadCuti = async () => {
    try {
      const mode = await generateAndDownloadSuratCuti(item, pengaturan);
      onNotify(
        'success',
        mode === 'overlay'
          ? 'Surat Permohonan Cuti diunduh (overlay template).'
          : 'Surat Permohonan Cuti diunduh (Format Resmi KAI A4).'
      );
    } catch (e) {
      onNotify('error', e instanceof Error ? e.message : 'Gagal membuat PDF Surat Cuti.');
    }
  };

  const handleDownloadSarana = async () => {
    try {
      const mode = await generateAndDownloadFormSarana(item, pengaturan);
      onNotify(
        'success',
        mode === 'overlay'
          ? 'Form Sarana diunduh (overlay template).'
          : 'Form Sarana diunduh (Format Resmi KAI A4).'
      );
    } catch (e) {
      onNotify('error', e instanceof Error ? e.message : 'Gagal membuat PDF Form Sarana.');
    }
  };

  const handleCopyDownloadLink = async () => {
    if (!item.nomorSurat) {
      onNotify('info', 'Setujui pengajuan terlebih dahulu untuk menerbitkan nomor surat.');
      return;
    }
    setBusy(true);
    try {
      let kode = item.kodeUnduh?.trim() || '';
      if (!kode && onPublishDownload) {
        kode = await onPublishDownload(item);
      }
      if (!kode) {
        onNotify('error', 'Link unduh belum tersedia.');
        return;
      }
      const url = `${window.location.origin}/?unduh=${encodeURIComponent(kode)}`;
      try {
        await navigator.clipboard.writeText(url);
        setCopiedUrl(url);
        onNotify('success', 'Link unduh karyawan berhasil disalin ke clipboard.');
      } catch {
        setCopiedUrl(url);
        onNotify('info', 'Salin tautan unduh yang ditampilkan di panel.');
      }
    } catch (e) {
      onNotify('error', e instanceof Error ? e.message : 'Gagal menerbitkan link unduh karyawan.');
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40">
      <div className="bg-white w-full max-w-2xl h-full flex flex-col border-l border-slate-200 overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 flex items-center gap-2">
              <span className="font-mono">{item.nik}</span>
              <span aria-hidden="true">·</span>
              <span>{item.sumber === 'google_form' ? 'Google Form' : 'Input Admin'}</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  item.status === 'APPROVED'
                    ? 'text-emerald-700 font-semibold'
                    : item.status === 'REJECTED'
                      ? 'text-red-700 font-semibold'
                      : 'text-amber-700 font-semibold'
                }
              >
                {STATUS_PENGAJUAN_LABEL[item.status] || item.status}
              </span>
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 truncate mt-0.5">
              {k.name || 'NIK Belum Terdaftar'}
            </h2>
            <p className="font-mono text-xs text-slate-600 mt-0.5">
              No. Surat: {item.nomorSurat || '(Terbit otomatis saat disetujui)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 shrink-0"
            aria-label="Tutup panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto thin-scroll p-6 space-y-6">
          {/* Tombol PDF */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadCuti}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-karunia-700 hover:bg-karunia-800 rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh PDF Surat Cuti
            </button>
            <button
              type="button"
              onClick={handleDownloadSarana}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh PDF Form Sarana
            </button>
            {item.status === 'APPROVED' && item.nomorSurat && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCopyDownloadLink()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-karunia-800 bg-karunia-50 border border-karunia-200 hover:bg-karunia-100 disabled:opacity-60 rounded-lg whitespace-nowrap"
              >
                <Link2 className="w-3.5 h-3.5" />
                Salin Link Unduh Karyawan
              </button>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(item)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Data
              </button>
            )}
            {item.nikDitemukan && (
              <button
                type="button"
                onClick={() => onOpenProfil(item.nik)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg whitespace-nowrap"
              >
                <User className="w-3.5 h-3.5" />
                Profil Karyawan
              </button>
            )}
          </div>
          {copiedUrl && (
            <div className="p-3 rounded-lg border border-karunia-200 bg-karunia-50 text-xs text-karunia-900 break-all font-mono">
              {copiedUrl}
            </div>
          )}

          {/* Peringatan aktif */}
          {item.peringatan && item.peringatan.length > 0 && (
            <div className="p-3.5 rounded-lg border border-amber-200 bg-amber-50 space-y-1.5">
              <div className="text-xs font-semibold text-amber-900">Peringatan Pemeriksaan Admin</div>
              {item.peringatan.map((code) => (
                <div
                  key={code}
                  className={`flex items-center gap-2 text-xs ${
                    LABEL_PERINGATAN[code]?.tingkat === 'error' ? 'text-red-800' : 'text-amber-800'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{LABEL_PERINGATAN[code]?.label || code}</span>
                </div>
              ))}
            </div>
          )}

          {/* Data Karyawan */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900 pb-1.5 border-b border-slate-200">
              Data Karyawan &amp; Pengganti
            </h3>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Jabatan</dt>
                <dd className="text-slate-900">{k.jobTitle || '-'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Department / Section</dt>
                <dd className="text-slate-900">{[k.department, k.section].filter(Boolean).join(' / ') || '-'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Level / Golongan</dt>
                <dd className="text-slate-900">{[k.level, k.golongan].filter(Boolean).join(' · ') || '-'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">POH / DOH</dt>
                <dd className="text-slate-900 font-mono text-xs pt-0.5">
                  {k.poh || '-'} · {formatIDDate(k.doh)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Kontak Darurat</dt>
                <dd className="text-slate-900 text-xs pt-0.5">
                  {[k.emergencyNama1, k.emergencyTelepon1].filter(Boolean).join(' - ') || '-'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Pengganti</dt>
                <dd className="text-slate-900 text-xs pt-0.5">
                  {item.nikPengganti
                    ? `${p.name || '(Tidak ditemukan)'} (${item.nikPengganti})`
                    : '-'}
                </dd>
              </div>
              <div className="col-span-2 pt-1.5 border-t border-slate-100">
                <dt className="text-xs text-slate-500">
                  Alur Approval PDF{approval.isDeptHead ? ' (Kategori Dept Head)' : ''}
                </dt>
                <dd
                  className={`text-xs font-medium pt-0.5 ${
                    approval.isDeptHead ? 'text-karunia-800' : 'text-slate-800'
                  }`}
                >
                  {approval.labelRingkas}
                </dd>
              </div>
            </dl>
          </section>

          {/* Ringkasan Kalkulasi */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900 pb-1.5 border-b border-slate-200">
              Rincian Perhitungan Cuti
            </h3>
            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 text-sm">
              <div>
                <dt className="text-xs text-slate-500">On Site Terakhir</dt>
                <dd className="font-mono text-xs font-medium text-slate-900 pt-0.5">
                  {formatIDDate(kalk?.onSiteTerakhir)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Hari Kerja Aktif</dt>
                <dd className="font-mono text-xs font-medium text-slate-900 pt-0.5">
                  {kalk?.hariKerjaAktif ?? '-'} hari
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Masa Kerja</dt>
                <dd className="font-mono text-xs font-medium text-slate-900 pt-0.5">
                  {kalk?.masaKerja?.label || '-'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">JT Periodik ({kalk?.siklusHari || '-'} hr)</dt>
                <dd className="font-mono text-xs font-medium text-slate-900 pt-0.5">
                  {formatIDDate(kalk?.jatuhTempoPeriodik)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Maju / Mundur</dt>
                <dd className="font-mono text-xs font-medium text-slate-900 pt-0.5">
                  {kalk?.majuMundur || '-'} ({kalk?.selisihPeriodikHari ?? 0} hr)
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">JT &amp; Sisa Tahunan</dt>
                <dd className="font-mono text-xs font-medium text-slate-900 pt-0.5">
                  {formatIDDate(kalk?.jatuhTempoTahunan)} · sisa {kalk?.sisaTahunanSesudah ?? 0} hr
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Mulai Cuti</dt>
                <dd className="font-mono text-xs font-medium text-slate-900 pt-0.5">
                  {formatIDDate(item.tanggalMulaiCuti)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Aktif Kembali</dt>
                <dd className="font-mono text-xs font-medium text-slate-900 pt-0.5">
                  {formatIDDate(item.tanggalAktif)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Total Hari</dt>
                <dd className="font-mono text-xs font-medium text-slate-900 pt-0.5">
                  {item.totalHari} hari
                </dd>
              </div>
            </dl>
            <p className="text-xs text-slate-600 pt-1">
              Rincian: Periodik {item.hariPeriodik} hr · Tahunan {item.hariTahunan} hr · Melahirkan{' '}
              {item.hariIjinMelahirkan} hr · Perjalanan {item.hariPerjalanan} hr
            </p>
            {item.alasanPerubahan && (
              <p className="text-xs text-slate-700">Alasan Maju/Mundur: {item.alasanPerubahan}</p>
            )}
            {(item.aktualOnsite || item.catatanOnsite) && (
              <p className="text-xs text-slate-800 pt-1">
                Aktual Onsite:{' '}
                <span className="font-mono font-semibold">
                  {item.aktualOnsite ? formatIDDate(item.aktualOnsite) : '-'}
                </span>
                {item.catatanOnsite ? ` · ${item.catatanOnsite}` : ''}
              </p>
            )}
          </section>

          {/* Tiket & Sarana */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900 pb-1.5 border-b border-slate-200">
              Tiket &amp; Sarana Transportasi
            </h3>
            <div className="text-xs text-slate-700 space-y-1.5">
              <p>
                Tujuan: <span className="font-medium text-slate-900">{item.lokasiTujuan || '-'}</span> ·
                Transportasi: {item.transportasi || '-'} · Fasilitas Rumah: {item.fasilitasRumah || 'Tidak'}
              </p>
              <p>
                Tiket: {item.jenisTiket || '-'} ({item.ruteTiket || '-'}) · Jurusan: {item.jurusan || '-'} ·
                Plafon: {item.plafonTiket || '-'}
              </p>
              <p>
                Alamat &amp; Telp saat cuti: {item.alamatSaatCuti || '-'} / {item.telpSaatCuti || '-'}
              </p>
            </div>
          </section>

          {/* Persetujuan Admin */}
          <section className="space-y-3 pt-2 border-t border-slate-200">
            <label className="block text-xs font-semibold text-slate-800">
              Catatan Admin HC / Persetujuan
            </label>
            <textarea
              rows={2}
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Catatan opsional untuk riwayat persetujuan atau alasan penolakan..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-karunia-600/25 focus:border-karunia-600"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy || item.status === 'APPROVED'}
                  onClick={() => runAction(() => onApprove(item, catatan))}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Setujui &amp; Terbitkan Nomor
                </button>
                <button
                  type="button"
                  disabled={busy || item.status === 'REJECTED'}
                  onClick={() => runAction(() => onReject(item, catatan))}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-red-700 bg-white border border-red-300 hover:bg-red-50 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  <XCircle className="w-4 h-4" />
                  Cancel
                </button>
                {onSetPending && item.status === 'REJECTED' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction(() => onSetPending(item, catatan))}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 disabled:opacity-50 rounded-lg whitespace-nowrap"
                  >
                    Kembalikan Menunggu
                  </button>
                )}
              </div>
              {confirmDelete ? (
                <div className="inline-flex items-center gap-2">
                  <span className="text-xs text-red-700 font-medium">Yakin hapus?</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runAction(async () => {
                        await onDelete(item);
                        setConfirmDelete(false);
                      })
                    }
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded-lg"
                  >
                    Ya, Hapus
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                  >
                    Batal
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
