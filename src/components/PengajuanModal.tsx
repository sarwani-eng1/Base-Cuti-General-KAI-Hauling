import { useEffect, useMemo, useRef, useState } from 'react';
import { X, AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  DEFAULT_SARANA_LEG,
  LABEL_PERINGATAN,
  formatAlamatKaryawan,
  type JenisCutiItem,
  type JenisTiket,
  type Karyawan,
  type Pengaturan,
  type RiwayatCuti,
  type RuteTiket,
  type SaranaLeg,
} from '../types/cuti';
import { formatIDDate, todayISO } from '../lib/dateUtils';
import { hitungCutiKaryawan } from '../lib/kalkulasi';
import type { CreatePengajuanInput } from '../lib/firestoreService';

interface Props {
  open: boolean;
  onClose: () => void;
  karyawanList: Karyawan[];
  riwayatList: RiwayatCuti[];
  pengaturan: Pengaturan;
  onSubmit: (input: CreatePengajuanInput) => Promise<void>;
}

const JENIS_OPTIONS: JenisCutiItem[] = ['Periodik', 'Tahunan', 'Ijin Istri Melahirkan'];

export function PengajuanModal({
  open,
  onClose,
  karyawanList,
  riwayatList,
  pengaturan,
  onSubmit,
}: Props) {
  const [nik, setNik] = useState('');
  const [nikPengganti, setNikPengganti] = useState('');
  const [tanggalPengajuan, setTanggalPengajuan] = useState(todayISO());
  const [tanggalMulaiCuti, setTanggalMulaiCuti] = useState(todayISO());
  const [jenisCuti, setJenisCuti] = useState<JenisCutiItem[]>(['Periodik']);
  const [hariPeriodik, setHariPeriodik] = useState(pengaturan.hakPeriodik);
  const [hariTahunan, setHariTahunan] = useState(0);
  const [hariIjinMelahirkan, setHariIjinMelahirkan] = useState(0);
  const [hariPerjalanan, setHariPerjalanan] = useState(pengaturan.hariPerjalananStandar);
  const [alasanPerubahan, setAlasanPerubahan] = useState('');
  const [lokasiTujuan, setLokasiTujuan] = useState('');
  const [transportasi, setTransportasi] = useState('Travel + Pesawat');
  const [fasilitasRumah, setFasilitasRumah] = useState<'Ya' | 'Tidak'>('Tidak');
  const [alamatSaatCuti, setAlamatSaatCuti] = useState('');
  const [telpSaatCuti, setTelpSaatCuti] = useState('');
  const [kepentingan, setKepentingan] = useState('Cuti Periodik');
  const [tanggalPemesananTiket, setTanggalPemesananTiket] = useState('');
  const [tanggalBerangkat, setTanggalBerangkat] = useState('');
  const [jurusan, setJurusan] = useState('');
  const [jenisTiket, setJenisTiket] = useState<JenisTiket>('Sesuai POH');
  const [ruteTiket, setRuteTiket] = useState<RuteTiket>('VV');
  const [plafonTiket, setPlafonTiket] = useState('');
  const [saranaBerangkat, setSaranaBerangkat] = useState<SaranaLeg>({ ...DEFAULT_SARANA_LEG });
  const [saranaKembali, setSaranaKembali] = useState<SaranaLeg>({ ...DEFAULT_SARANA_LEG });
  const [saving, setSaving] = useState(false);
  const lastAutoNikRef = useRef('');

  const karyawan = useMemo(
    () => karyawanList.find((k) => k.nik.trim().toLowerCase() === nik.trim().toLowerCase()) || null,
    [karyawanList, nik]
  );

  // Otomatis isi alamat gabungan (alamat, kecamatan, kabupaten, provinsi) dan No. HP saat NIK cocok
  useEffect(() => {
    const matchedNik = karyawan?.nik.trim().toLowerCase() || '';
    if (matchedNik && matchedNik !== lastAutoNikRef.current) {
      setAlamatSaatCuti(formatAlamatKaryawan(karyawan).slice(0, 300));
      setTelpSaatCuti(karyawan?.phone || '');
      lastAutoNikRef.current = matchedNik;
    } else if (!matchedNik && lastAutoNikRef.current) {
      setAlamatSaatCuti('');
      setTelpSaatCuti('');
      lastAutoNikRef.current = '';
    }
  }, [karyawan]);

  const pengganti = useMemo(
    () =>
      nikPengganti.trim()
        ? karyawanList.find((k) => k.nik.trim().toLowerCase() === nikPengganti.trim().toLowerCase()) || null
        : null,
    [karyawanList, nikPengganti]
  );

  const riwayatKaryawan = useMemo(
    () => riwayatList.filter((r) => r.nik.trim().toLowerCase() === nik.trim().toLowerCase()),
    [riwayatList, nik]
  );

  const preview = useMemo(() => {
    if (!nik.trim()) return null;
    return hitungCutiKaryawan({
      karyawan,
      nikDitemukan: Boolean(karyawan),
      nikPengganti: nikPengganti.trim(),
      penggantiDitemukan: nikPengganti.trim() ? Boolean(pengganti) : true,
      riwayatList: riwayatKaryawan,
      tanggalPengajuan,
      tanggalMulaiCuti,
      hariPeriodik,
      hariTahunan,
      hariIjinMelahirkan,
      hariPerjalanan,
      pengaturan,
    });
  }, [
    nik,
    karyawan,
    nikPengganti,
    pengganti,
    riwayatKaryawan,
    tanggalPengajuan,
    tanggalMulaiCuti,
    hariPeriodik,
    hariTahunan,
    hariIjinMelahirkan,
    hariPerjalanan,
    pengaturan,
  ]);

  if (!open) return null;

  const toggleJenis = (item: JenisCutiItem) => {
    setJenisCuti((prev) =>
      prev.includes(item)
        ? prev.length > 1
          ? prev.filter((x) => x !== item)
          : prev
        : [...prev, item]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nik.trim() || !tanggalMulaiCuti) return;
    setSaving(true);
    try {
      await onSubmit({
        nik: nik.trim(),
        nikPengganti: nikPengganti.trim(),
        tanggalPengajuan,
        jenisCuti,
        tanggalMulaiCuti,
        hariPeriodik: Number(hariPeriodik) || 0,
        hariTahunan: Number(hariTahunan) || 0,
        hariIjinMelahirkan: Number(hariIjinMelahirkan) || 0,
        hariPerjalanan: Number(hariPerjalanan) || 0,
        alasanPerubahan,
        lokasiTujuan,
        transportasi,
        fasilitasRumah,
        alamatSaatCuti,
        telpSaatCuti: telpSaatCuti || karyawan?.phone || '',
        kepentingan,
        tanggalPemesananTiket,
        tanggalBerangkat,
        jurusan,
        jenisTiket,
        ruteTiket,
        plafonTiket,
        saranaBerangkat,
        saranaKembali,
        sumber: 'manual_admin',
      });
      setNik('');
      setNikPengganti('');
      setAlamatSaatCuti('');
      setTelpSaatCuti('');
      lastAutoNikRef.current = '';
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const fieldCls =
    'w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-karunia-600/25 focus:border-karunia-600';
  const labelCls = 'block text-xs font-medium text-slate-700 mb-1';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Tambah Pengajuan Cuti Manual
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Menggunakan field yang sama dengan Google Form. Data diri diambil otomatis dari NIK.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
            aria-label="Tutup modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto thin-scroll p-6 space-y-6">
          {/* NIK & lookup otomatis */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>NIK Karyawan *</label>
              <input
                required
                list="daftar-nik-karyawan"
                value={nik}
                onChange={(e) => setNik(e.target.value)}
                placeholder="Ketik atau pilih NIK..."
                className={`${fieldCls} font-mono`}
              />
              <datalist id="daftar-nik-karyawan">
                {karyawanList.map((k) => (
                  <option key={k.nik} value={k.nik}>
                    {k.name} — {k.department}
                  </option>
                ))}
              </datalist>
              {nik.trim() && (
                <p className="mt-1.5 text-xs flex items-center gap-1.5">
                  {karyawan ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="text-slate-700">
                        {karyawan.name} · {karyawan.jobTitle} · {karyawan.department} ({karyawan.level})
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                      <span className="text-red-700">NIK tidak ditemukan (akan ditandai untuk diperiksa)</span>
                    </>
                  )}
                </p>
              )}
            </div>

            <div>
              <label className={labelCls}>NIK Pengganti</label>
              <input
                list="daftar-nik-karyawan"
                value={nikPengganti}
                onChange={(e) => setNikPengganti(e.target.value)}
                placeholder="Opsional"
                className={`${fieldCls} font-mono`}
              />
              {nikPengganti.trim() && (
                <p className="mt-1.5 text-xs text-slate-600">
                  {pengganti ? `${pengganti.name} · ${pengganti.jobTitle}` : 'NIK pengganti belum ditemukan'}
                </p>
              )}
            </div>
          </div>

          {/* Jenis Cuti & Tanggal */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <label className={labelCls}>Jenis Cuti (boleh gabungan)</label>
            <div className="flex flex-wrap gap-2">
              {JENIS_OPTIONS.map((item) => {
                const active = jenisCuti.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleJenis(item)}
                    className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-karunia-700 text-white border-karunia-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 pt-1">
              <div className="col-span-2 md:col-span-1">
                <label className={labelCls}>Tgl Pengajuan</label>
                <input
                  type="date"
                  required
                  value={tanggalPengajuan}
                  onChange={(e) => setTanggalPengajuan(e.target.value)}
                  className={`${fieldCls} font-mono`}
                />
              </div>
              <div className="col-span-2 md:col-span-1">
                <label className={labelCls}>Mulai Cuti *</label>
                <input
                  type="date"
                  required
                  value={tanggalMulaiCuti}
                  onChange={(e) => setTanggalMulaiCuti(e.target.value)}
                  className={`${fieldCls} font-mono`}
                />
              </div>
              <div>
                <label className={labelCls}>Periodik (hr)</label>
                <input
                  type="number"
                  min={0}
                  value={hariPeriodik}
                  onChange={(e) => setHariPeriodik(Number(e.target.value))}
                  className={`${fieldCls} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelCls}>Tahunan (hr)</label>
                <input
                  type="number"
                  min={0}
                  value={hariTahunan}
                  onChange={(e) => setHariTahunan(Number(e.target.value))}
                  className={`${fieldCls} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelCls}>Melahirkan (hr)</label>
                <input
                  type="number"
                  min={0}
                  value={hariIjinMelahirkan}
                  onChange={(e) => setHariIjinMelahirkan(Number(e.target.value))}
                  className={`${fieldCls} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelCls}>Perjalanan (hr)</label>
                <input
                  type="number"
                  min={0}
                  value={hariPerjalanan}
                  onChange={(e) => setHariPerjalanan(Number(e.target.value))}
                  className={`${fieldCls} font-mono tabular-nums`}
                />
              </div>
            </div>
          </div>

          {/* Preview Kalkulasi Langsung */}
          {preview && (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="text-xs font-semibold text-slate-800">Pratinjau Perhitungan Otomatis</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 block">On Site Terakhir</span>
                  <span className="font-mono font-medium text-slate-900">
                    {formatIDDate(preview.onSiteTerakhir)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">JT Periodik ({preview.siklusHari} hr)</span>
                  <span className="font-mono font-medium text-slate-900">
                    {formatIDDate(preview.jatuhTempoPeriodik)} · {preview.majuMundur}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Sisa Cuti Tahunan</span>
                  <span className="font-mono font-medium text-slate-900">
                    {preview.sisaTahunanSesudah} hr (sebelum: {preview.sisaTahunanSebelum})
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Aktif Kembali ({preview.totalHari} hr)</span>
                  <span className="font-mono font-medium text-slate-900">
                    {formatIDDate(preview.tanggalAktif)}
                  </span>
                </div>
              </div>
              {preview.peringatan.length > 0 && (
                <div className="pt-2 border-t border-slate-200 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  {preview.peringatan.map((code) => (
                    <span
                      key={code}
                      className={`inline-flex items-center gap-1 ${
                        LABEL_PERINGATAN[code].tingkat === 'error' ? 'text-red-700' : 'text-amber-700'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {LABEL_PERINGATAN[code].label}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tujuan, Kontak & Alasan */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className={labelCls}>Lokasi Tujuan Cuti</label>
              <input value={lokasiTujuan} onChange={(e) => setLokasiTujuan(e.target.value)} className={fieldCls} />
            </div>
            <div>
              <label className={labelCls}>Transportasi</label>
              <input value={transportasi} onChange={(e) => setTransportasi(e.target.value)} className={fieldCls} />
            </div>
            <div>
              <label className={labelCls}>Fasilitas Rumah</label>
              <select
                value={fasilitasRumah}
                onChange={(e) => setFasilitasRumah(e.target.value as 'Ya' | 'Tidak')}
                className={fieldCls}
              >
                <option value="Tidak">Tidak</option>
                <option value="Ya">Ya</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className={labelCls}>Alamat Saat Cuti</label>
              <input
                value={alamatSaatCuti}
                onChange={(e) => setAlamatSaatCuti(e.target.value)}
                placeholder="Otomatis terisi (alamat, kecamatan, kabupaten, provinsi) saat NIK cocok"
                className={fieldCls}
              />
            </div>
            <div>
              <label className={labelCls}>No. Telp Saat Cuti</label>
              <input
                value={telpSaatCuti}
                onChange={(e) => setTelpSaatCuti(e.target.value)}
                placeholder="Otomatis terisi dari NIK"
                className={`${fieldCls} font-mono`}
              />
            </div>
            <div className="md:col-span-2">
              <label className={labelCls}>Alasan Jika Maju / Mundur</label>
              <input value={alasanPerubahan} onChange={(e) => setAlasanPerubahan(e.target.value)} className={fieldCls} />
            </div>
            <div>
              <label className={labelCls}>Kepentingan (Form Sarana)</label>
              <input value={kepentingan} onChange={(e) => setKepentingan(e.target.value)} className={fieldCls} />
            </div>
          </div>

          {/* Tiket */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className={labelCls}>Tgl Pemesanan Tiket</label>
              <input
                type="date"
                value={tanggalPemesananTiket}
                onChange={(e) => setTanggalPemesananTiket(e.target.value)}
                className={`${fieldCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>Tgl Berangkat</label>
              <input
                type="date"
                value={tanggalBerangkat}
                onChange={(e) => setTanggalBerangkat(e.target.value)}
                className={`${fieldCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>Jurusan / Rute</label>
              <input value={jurusan} onChange={(e) => setJurusan(e.target.value)} placeholder="BPN - SUB" className={fieldCls} />
            </div>
            <div>
              <label className={labelCls}>Jenis Pengajuan Tiket</label>
              <select
                value={jenisTiket}
                onChange={(e) => setJenisTiket(e.target.value as JenisTiket)}
                className={fieldCls}
              >
                <option value="Sesuai POH">Sesuai POH</option>
                <option value="Tidak Sesuai POH">Tidak Sesuai POH</option>
                <option value="Pinjaman">Pinjaman</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>OW / VV</label>
              <select
                value={ruteTiket}
                onChange={(e) => setRuteTiket(e.target.value as RuteTiket)}
                className={fieldCls}
              >
                <option value="VV">VV (Pergi-Pulang)</option>
                <option value="OW">OW (Sekali Jalan)</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Plafon Tiket</label>
              <input value={plafonTiket} onChange={(e) => setPlafonTiket(e.target.value)} placeholder="Contoh: Rp 2.500.000" className={fieldCls} />
            </div>
          </div>

          {/* Sarana Berangkat & Kembali */}
          <div className="space-y-4 pt-2 border-t border-slate-100">
            <h3 className="text-xs font-semibold text-slate-800">Sarana Keberangkatan</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <input type="date" placeholder="Tgl Travel" value={saranaBerangkat.travelTanggal} onChange={(e) => setSaranaBerangkat((s) => ({ ...s, travelTanggal: e.target.value }))} className={fieldCls} />
              <input placeholder="Pukul Travel" value={saranaBerangkat.travelPukul} onChange={(e) => setSaranaBerangkat((s) => ({ ...s, travelPukul: e.target.value }))} className={fieldCls} />
              <input placeholder="Travel Dari" value={saranaBerangkat.travelDari} onChange={(e) => setSaranaBerangkat((s) => ({ ...s, travelDari: e.target.value }))} className={fieldCls} />
              <input placeholder="Travel Tujuan" value={saranaBerangkat.travelTujuan} onChange={(e) => setSaranaBerangkat((s) => ({ ...s, travelTujuan: e.target.value }))} className={fieldCls} />
              <input type="date" placeholder="Tgl Pesawat" value={saranaBerangkat.pesawatTanggal} onChange={(e) => setSaranaBerangkat((s) => ({ ...s, pesawatTanggal: e.target.value }))} className={fieldCls} />
              <input placeholder="Pukul Pesawat" value={saranaBerangkat.pesawatPukul} onChange={(e) => setSaranaBerangkat((s) => ({ ...s, pesawatPukul: e.target.value }))} className={fieldCls} />
              <input placeholder="Pesawat Dari" value={saranaBerangkat.pesawatDari} onChange={(e) => setSaranaBerangkat((s) => ({ ...s, pesawatDari: e.target.value }))} className={fieldCls} />
              <input placeholder="Pesawat Tujuan" value={saranaBerangkat.pesawatTujuan} onChange={(e) => setSaranaBerangkat((s) => ({ ...s, pesawatTujuan: e.target.value }))} className={fieldCls} />
            </div>

            <h3 className="text-xs font-semibold text-slate-800 pt-1">Sarana Kembali</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <input type="date" value={saranaKembali.travelTanggal} onChange={(e) => setSaranaKembali((s) => ({ ...s, travelTanggal: e.target.value }))} className={fieldCls} />
              <input placeholder="Pukul Travel" value={saranaKembali.travelPukul} onChange={(e) => setSaranaKembali((s) => ({ ...s, travelPukul: e.target.value }))} className={fieldCls} />
              <input placeholder="Travel Dari" value={saranaKembali.travelDari} onChange={(e) => setSaranaKembali((s) => ({ ...s, travelDari: e.target.value }))} className={fieldCls} />
              <input placeholder="Travel Tujuan" value={saranaKembali.travelTujuan} onChange={(e) => setSaranaKembali((s) => ({ ...s, travelTujuan: e.target.value }))} className={fieldCls} />
              <input type="date" value={saranaKembali.pesawatTanggal} onChange={(e) => setSaranaKembali((s) => ({ ...s, pesawatTanggal: e.target.value }))} className={fieldCls} />
              <input placeholder="Pukul Pesawat" value={saranaKembali.pesawatPukul} onChange={(e) => setSaranaKembali((s) => ({ ...s, pesawatPukul: e.target.value }))} className={fieldCls} />
              <input placeholder="Pesawat Dari" value={saranaKembali.pesawatDari} onChange={(e) => setSaranaKembali((s) => ({ ...s, pesawatDari: e.target.value }))} className={fieldCls} />
              <input placeholder="Pesawat Tujuan" value={saranaKembali.pesawatTujuan} onChange={(e) => setSaranaKembali((s) => ({ ...s, pesawatTujuan: e.target.value }))} className={fieldCls} />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || !nik.trim()}
              className="px-5 py-2 text-sm font-semibold text-white bg-karunia-700 hover:bg-karunia-800 disabled:opacity-50 rounded-lg"
            >
              {saving ? 'Menyimpan...' : 'Simpan Pengajuan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
