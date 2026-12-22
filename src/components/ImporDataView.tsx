import { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, ShieldCheck, Upload } from 'lucide-react';
import type { Karyawan, RiwayatCuti } from '../types/cuti';
import { formatIDDate } from '../lib/dateUtils';
import { parseKaryawanExcel, parseRiwayatCutiExcel, type ParseResult } from '../lib/excelParser';
import { batchImportKaryawan, batchImportRiwayatCuti } from '../lib/firestoreService';

interface Props {
  onImportComplete: () => void;
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void;
}

export function ImporDataView({ onImportComplete, onNotify }: Props) {
  const [karyawanPreview, setKaryawanPreview] = useState<ParseResult<Karyawan> | null>(null);
  const [riwayatPreview, setRiwayatPreview] = useState<ParseResult<RiwayatCuti> | null>(null);
  const [headerRow, setHeaderRow] = useState(2);
  const [progressKaryawan, setProgressKaryawan] = useState<string>('');
  const [progressRiwayat, setProgressRiwayat] = useState<string>('');
  const [busyKaryawan, setBusyKaryawan] = useState(false);
  const [busyRiwayat, setBusyRiwayat] = useState(false);

  const handleSelectKaryawan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseKaryawanExcel(file);
      setKaryawanPreview(parsed);
      onNotify('info', `Berhasil membaca ${parsed.rows.length} karyawan dari ${file.name}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membaca file Excel karyawan.');
    }
    e.target.value = '';
  };

  const handleSelectRiwayat = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseRiwayatCutiExcel(file, headerRow);
      setRiwayatPreview(parsed);
      onNotify('info', `Berhasil membaca ${parsed.rows.length} riwayat cuti dari ${file.name}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membaca file Excel riwayat cuti.');
    }
    e.target.value = '';
  };

  const handleUploadKaryawan = async () => {
    if (!karyawanPreview || karyawanPreview.rows.length === 0) return;
    setBusyKaryawan(true);
    try {
      const total = await batchImportKaryawan(karyawanPreview.rows, (done, all) => {
        setProgressKaryawan(`Mengunggah ${done} / ${all} karyawan...`);
      });
      onNotify('success', `Berhasil mengimpor ${total} data karyawan ke Firestore.`);
      setKaryawanPreview(null);
      setProgressKaryawan('');
      onImportComplete();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan data karyawan.');
    } finally {
      setBusyKaryawan(false);
    }
  };

  const handleUploadRiwayat = async () => {
    if (!riwayatPreview || riwayatPreview.rows.length === 0) return;
    setBusyRiwayat(true);
    try {
      const total = await batchImportRiwayatCuti(riwayatPreview.rows, (done, all) => {
        setProgressRiwayat(`Mengunggah ${done} / ${all} riwayat...`);
      });
      onNotify('success', `Berhasil mengimpor ${total} riwayat cuti (tanpa duplikat).`);
      setRiwayatPreview(null);
      setProgressRiwayat('');
      onImportComplete();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan riwayat cuti.');
    } finally {
      setBusyRiwayat(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Impor Data Excel
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          File Excel dibaca langsung di browser Anda dan tidak pernah diunggah ke server pihak ketiga maupun GitHub.
        </p>
      </div>

      <div className="p-4 rounded-xl bg-white border border-slate-200 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-600 leading-relaxed">
          <span className="font-semibold text-slate-900">Penyaringan Privasi Otomatis:</span> Dari{' '}
          <span className="font-mono">data_karyawan.xlsx</span>, sistem mengambil NIK, Name, Job Title,
          Department, Section, Level, Golongan, DOH, POH, Area, Phone, Alamat, Kecamatan, Kabupaten, Provinsi,
          Emergency Nama 1, dan Emergency Telepon 1 agar formulir cuti terisi otomatis. Kolom sensitif{' '}
          <strong>KTP, KK, NPWP, rekening, BPJS, dan agama</strong> selalu dibuang sebelum masuk Firestore.
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Impor Karyawan */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                1. Data Karyawan (data_karyawan.xlsx)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Kunci unik: NIK. Impor ulang akan memperbarui data yang sama tanpa duplikat.
              </p>
            </div>
          </div>

          <label className="block border border-dashed border-slate-300 hover:border-karunia-600 rounded-lg p-6 text-center cursor-pointer transition-colors bg-slate-50">
            <Upload className="w-5 h-5 text-slate-400 mx-auto mb-2" />
            <span className="text-sm font-medium text-slate-800 block">
              Pilih file data_karyawan.xlsx
            </span>
            <span className="text-xs text-slate-500">Format .xlsx atau .xls · DOH yyyy-mm-dd / dd/mm/yyyy</span>
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={handleSelectKaryawan}
              className="hidden"
            />
          </label>

          {karyawanPreview && (
            <div className="space-y-3 pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  {karyawanPreview.rows.length} baris siap disimpan
                </span>
                <span className="text-slate-500">Dilewati: {karyawanPreview.skipped}</span>
              </div>

              {karyawanPreview.ignoredSensitiveColumns.length > 0 && (
                <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                  Kolom sensitif otomatis dibuang:{' '}
                  <span className="font-mono">{karyawanPreview.ignoredSensitiveColumns.join(', ')}</span>
                </div>
              )}

              {karyawanPreview.warnings.length > 0 && (
                <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1 max-h-28 overflow-y-auto">
                  {karyawanPreview.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto thin-scroll border border-slate-200 rounded-lg max-h-44">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-2.5">NIK</th>
                      <th className="py-2 px-2.5">Nama</th>
                      <th className="py-2 px-2.5">Dept</th>
                      <th className="py-2 px-2.5">Level</th>
                      <th className="py-2 px-2.5">DOH</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {karyawanPreview.rows.slice(0, 8).map((r) => (
                      <tr key={r.nik}>
                        <td className="py-1.5 px-2.5 font-mono">{r.nik}</td>
                        <td className="py-1.5 px-2.5">{r.name}</td>
                        <td className="py-1.5 px-2.5">{r.department}</td>
                        <td className="py-1.5 px-2.5">{r.level}</td>
                        <td className="py-1.5 px-2.5 font-mono">{formatIDDate(r.doh)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500">{progressKaryawan}</span>
                <button
                  type="button"
                  disabled={busyKaryawan}
                  onClick={handleUploadKaryawan}
                  className="px-4 py-2 text-xs font-semibold text-white bg-karunia-700 hover:bg-karunia-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  {busyKaryawan ? 'Menyimpan...' : 'Simpan ke Firestore'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Impor Riwayat Cuti */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 shrink-0">
                <FileSpreadsheet className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  2. Riwayat Cuti (data_cuti_terakhir.xlsx)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Header default di baris ke-2. Kunci deterministik mencegah data ganda saat impor ulang.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <label className="text-slate-600 font-medium">Baris Header Excel:</label>
            <input
              type="number"
              min={1}
              max={10}
              value={headerRow}
              onChange={(e) => setHeaderRow(Math.max(1, Number(e.target.value) || 2))}
              className="w-16 px-2 py-1 border border-slate-300 rounded-md font-mono text-center"
            />
          </div>

          <label className="block border border-dashed border-slate-300 hover:border-karunia-600 rounded-lg p-6 text-center cursor-pointer transition-colors bg-slate-50">
            <Upload className="w-5 h-5 text-slate-400 mx-auto mb-2" />
            <span className="text-sm font-medium text-slate-800 block">
              Pilih file data_cuti_terakhir.xlsx
            </span>
            <span className="text-xs text-slate-500">Format tanggal dd/mm/yyyy · Hanya APPROVED yang dihitung</span>
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={handleSelectRiwayat}
              className="hidden"
            />
          </label>

          {riwayatPreview && (
            <div className="space-y-3 pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  {riwayatPreview.rows.length} baris siap disimpan
                </span>
                <span className="text-slate-500">Dilewati: {riwayatPreview.skipped}</span>
              </div>

              <div className="overflow-x-auto thin-scroll border border-slate-200 rounded-lg max-h-44">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-2.5">NIK</th>
                      <th className="py-2 px-2.5">Leave Date</th>
                      <th className="py-2 px-2.5">On Job</th>
                      <th className="py-2 px-2.5 text-right">Durasi</th>
                      <th className="py-2 px-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {riwayatPreview.rows.slice(0, 8).map((r) => (
                      <tr key={r.id}>
                        <td className="py-1.5 px-2.5 font-mono">{r.nik}</td>
                        <td className="py-1.5 px-2.5 font-mono">{formatIDDate(r.leaveDate)}</td>
                        <td className="py-1.5 px-2.5 font-mono">{formatIDDate(r.onJob)}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono">{r.durasi}</td>
                        <td className="py-1.5 px-2.5">{r.rawStatus}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500">{progressRiwayat}</span>
                <button
                  type="button"
                  disabled={busyRiwayat}
                  onClick={handleUploadRiwayat}
                  className="px-4 py-2 text-xs font-semibold text-white bg-karunia-700 hover:bg-karunia-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  {busyRiwayat ? 'Menyimpan...' : 'Simpan ke Firestore'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
