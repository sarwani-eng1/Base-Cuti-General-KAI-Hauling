import { useEffect, useMemo, useRef, useState } from 'react';
import { X, AlertTriangle, CheckCircle2, RotateCcw, Trash2, Plane, Car } from 'lucide-react';
import {
  DEFAULT_SARANA_LEG,
  LABEL_PERINGATAN,
  formatAlamatKaryawan,
  type JenisCutiItem,
  type JenisTiket,
  type Karyawan,
  type PengajuanCuti,
  type Pengaturan,
  type RiwayatCuti,
  type RuteTiket,
  type SaranaLeg,
} from '../types/cuti';
import { addDaysISO, formatIDDate, todayISO } from '../lib/dateUtils';
import { hitungCutiKaryawan } from '../lib/kalkulasi';
import type { CreatePengajuanInput } from '../lib/firestoreService';

interface Props {
  open: boolean;
  onClose: () => void;
  karyawanList: Karyawan[];
  riwayatList: RiwayatCuti[];
  pengaturan: Pengaturan;
  editingItem?: PengajuanCuti | null;
  onSubmit: (input: CreatePengajuanInput) => Promise<void>;
  onUpdate?: (pengajuanId: string, input: CreatePengajuanInput, existing: PengajuanCuti) => Promise<void>;
  onNotify?: (kind: 'success' | 'error' | 'info', text: string) => void;
}

function formatSaveError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Gagal menyimpan pengajuan.');
  try {
    const parsed = JSON.parse(raw) as {
      error?: string;
      path?: string;
      operationType?: string;
      authInfo?: { email?: string | null; emailVerified?: boolean | null };
    };
    if (parsed && typeof parsed.error === 'string') {
      const msg = parsed.error;
      const email = parsed.authInfo?.email || 'tidak diketahui';
      const op = parsed.operationType || 'write';
      const target = parsed.path || 'pengajuanCuti';
      if (msg.toLowerCase().includes('permission')) {
        const verified = String(parsed.authInfo?.emailVerified);
        return `Akses ditolak (${op} → ${target}, akun: ${email}, verified: ${verified}). Detail: ${msg}`;
      }
      if (msg.toLowerCase().includes('index')) {
        return 'Query database membutuhkan indeks. Silakan coba simpan ulang.';
      }
      return `${msg} (${op} → ${target})`;
    }
  } catch {
    // bukan JSON error
  }
  return raw;
}

const JENIS_OPTIONS: JenisCutiItem[] = ['Periodik', 'Tahunan', 'Ijin Istri Melahirkan'];

function buildTransportasiLabel(travel: boolean, pesawat: boolean): string {
  if (travel && pesawat) return 'Travel + Pesawat';
  if (travel) return 'Travel';
  if (pesawat) return 'Pesawat';
  return 'Mandiri';
}

export function PengajuanModal({
  open,
  onClose,
  karyawanList,
  riwayatList,
  pengaturan,
  editingItem = null,
  onSubmit,
  onUpdate,
  onNotify,
}: Props) {
  const isEditing = Boolean(editingItem);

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
  const [gunakanTravel, setGunakanTravel] = useState(true);
  const [gunakanPesawat, setGunakanPesawat] = useState(false);
  const [transportasi, setTransportasi] = useState('Travel');
  const [fasilitasRumah, setFasilitasRumah] = useState<'Ya' | 'Tidak'>('Tidak');
  const [alamatSaatCuti, setAlamatSaatCuti] = useState('');
  const [telpSaatCuti, setTelpSaatCuti] = useState('');
  const [kepentingan, setKepentingan] = useState('Cuti Periodik');
  const [tanggalPemesananTiket, setTanggalPemesananTiket] = useState('');
  const [tanggalBerangkat, setTanggalBerangkat] = useState(todayISO());
  const [jurusan, setJurusan] = useState('');
  const [jenisTiket, setJenisTiket] = useState<JenisTiket>('Sesuai POH');
  const [ruteTiket, setRuteTiket] = useState<RuteTiket>('VV');
  const [plafonTiket, setPlafonTiket] = useState('');
  const [saranaBerangkat, setSaranaBerangkat] = useState<SaranaLeg>({ ...DEFAULT_SARANA_LEG });
  const [saranaKembali, setSaranaKembali] = useState<SaranaLeg>({ ...DEFAULT_SARANA_LEG });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const lastAutoNikRef = useRef('');
  const hydratedEditIdRef = useRef<string | null>(null);
  const skipNextScheduleSyncRef = useRef(false);

  const totalHariCuti = useMemo(
    () =>
      Math.max(0, Number(hariPeriodik) || 0) +
      Math.max(0, Number(hariTahunan) || 0) +
      Math.max(0, Number(hariIjinMelahirkan) || 0) +
      Math.max(0, Number(hariPerjalanan) || 0),
    [hariPeriodik, hariTahunan, hariIjinMelahirkan, hariPerjalanan]
  );

  const tanggalKembaliAuto = useMemo(
    () => (tanggalMulaiCuti ? addDaysISO(tanggalMulaiCuti, totalHariCuti) : ''),
    [tanggalMulaiCuti, totalHariCuti]
  );

  // Inisialisasi ulang form saat modal dibuka (mode Tambah vs mode Edit)
  useEffect(() => {
    if (!open) {
      hydratedEditIdRef.current = null;
      setSaveError(null);
      return;
    }

    if (editingItem) {
      if (hydratedEditIdRef.current === editingItem.id) return;
      hydratedEditIdRef.current = editingItem.id;
      skipNextScheduleSyncRef.current = true;
      lastAutoNikRef.current = editingItem.nik.trim().toLowerCase();

      setNik(editingItem.nik || '');
      setNikPengganti(editingItem.nikPengganti || '');
      setTanggalPengajuan(editingItem.tanggalPengajuan || todayISO());
      setTanggalMulaiCuti(editingItem.tanggalMulaiCuti || todayISO());
      setJenisCuti(editingItem.jenisCuti?.length ? [...editingItem.jenisCuti] : ['Periodik']);
      setHariPeriodik(Number(editingItem.hariPeriodik) || 0);
      setHariTahunan(Number(editingItem.hariTahunan) || 0);
      setHariIjinMelahirkan(Number(editingItem.hariIjinMelahirkan) || 0);
      setHariPerjalanan(Number(editingItem.hariPerjalanan) || 0);
      setAlasanPerubahan(editingItem.alasanPerubahan || '');
      setLokasiTujuan(editingItem.lokasiTujuan || '');
      const editBerangkat = { ...DEFAULT_SARANA_LEG, ...(editingItem.saranaBerangkat || {}) };
      const editKembali = { ...DEFAULT_SARANA_LEG, ...(editingItem.saranaKembali || {}) };
      const transLower = (editingItem.transportasi || '').toLowerCase();
      const hasPesawatData = Boolean(
        editBerangkat.pesawatTanggal ||
          editBerangkat.pesawatPukul ||
          editBerangkat.pesawatDari ||
          editBerangkat.pesawatTujuan ||
          editKembali.pesawatTanggal ||
          editKembali.pesawatPukul ||
          editKembali.pesawatDari ||
          editKembali.pesawatTujuan
      );
      const hasTravelData = Boolean(
        editBerangkat.travelTanggal ||
          editBerangkat.travelPukul ||
          editBerangkat.travelDari ||
          editBerangkat.travelTujuan ||
          editKembali.travelTanggal ||
          editKembali.travelPukul ||
          editKembali.travelDari ||
          editKembali.travelTujuan
      );
      const initPesawat = transLower.includes('pesawat') || hasPesawatData;
      const initTravel = transLower.includes('travel') || hasTravelData || !initPesawat;

      setGunakanTravel(initTravel);
      setGunakanPesawat(initPesawat);
      setTransportasi(editingItem.transportasi || buildTransportasiLabel(initTravel, initPesawat));
      setFasilitasRumah(editingItem.fasilitasRumah === 'Ya' ? 'Ya' : 'Tidak');
      setAlamatSaatCuti(editingItem.alamatSaatCuti || '');
      setTelpSaatCuti(editingItem.telpSaatCuti || '');
      setKepentingan(editingItem.kepentingan || 'Cuti Periodik');
      setTanggalPemesananTiket(editingItem.tanggalPemesananTiket || '');
      setTanggalBerangkat(editingItem.tanggalBerangkat || editingItem.tanggalMulaiCuti || '');
      setJurusan(editingItem.jurusan || '');
      setJenisTiket(editingItem.jenisTiket || 'Sesuai POH');
      setRuteTiket(editingItem.ruteTiket || 'VV');
      setPlafonTiket(editingItem.plafonTiket || '');
      setSaranaBerangkat(editBerangkat);
      setSaranaKembali(editKembali);
    } else if (hydratedEditIdRef.current !== '__NEW__') {
      hydratedEditIdRef.current = '__NEW__';
      lastAutoNikRef.current = '';
      skipNextScheduleSyncRef.current = false;
      const tglAwal = todayISO();
      const totalAwal = (pengaturan.hakPeriodik || 0) + (pengaturan.hariPerjalananStandar || 0);
      const tglPulang = addDaysISO(tglAwal, totalAwal);

      setNik('');
      setNikPengganti('');
      setTanggalPengajuan(tglAwal);
      setTanggalMulaiCuti(tglAwal);
      setJenisCuti(['Periodik']);
      setHariPeriodik(pengaturan.hakPeriodik);
      setHariTahunan(0);
      setHariIjinMelahirkan(0);
      setHariPerjalanan(pengaturan.hariPerjalananStandar);
      setAlasanPerubahan('');
      setLokasiTujuan('');
      setGunakanTravel(true);
      setGunakanPesawat(false);
      setTransportasi('Travel');
      setFasilitasRumah('Tidak');
      setAlamatSaatCuti('');
      setTelpSaatCuti('');
      setKepentingan('Cuti Periodik');
      setTanggalPemesananTiket('');
      setTanggalBerangkat(tglAwal);
      setJurusan('');
      setJenisTiket('Sesuai POH');
      setRuteTiket('VV');
      setPlafonTiket('');
      setSaranaBerangkat({
        ...DEFAULT_SARANA_LEG,
        travelTanggal: tglAwal,
      });
      setSaranaKembali({
        ...DEFAULT_SARANA_LEG,
        travelTanggal: tglPulang,
      });
    }
  }, [open, editingItem, pengaturan.hakPeriodik, pengaturan.hariPerjalananStandar]);

  const karyawan = useMemo(
    () => karyawanList.find((k) => k.nik.trim().toLowerCase() === nik.trim().toLowerCase()) || null,
    [karyawanList, nik]
  );

  // Otomatis isi alamat gabungan, No. HP, lokasi tujuan & tujuan/asal sarana dari POH saat NIK cocok
  useEffect(() => {
    if (!open) return;
    const matchedNik = karyawan?.nik.trim().toLowerCase() || '';
    if (matchedNik && matchedNik !== lastAutoNikRef.current) {
      const poh = (karyawan?.poh || '').trim();
      setAlamatSaatCuti(formatAlamatKaryawan(karyawan).slice(0, 300));
      setTelpSaatCuti(karyawan?.phone || '');
      if (poh) {
        setLokasiTujuan(poh);
        setSaranaBerangkat((s) => ({
          ...s,
          travelTujuan: poh,
          pesawatTujuan: poh,
        }));
        setSaranaKembali((s) => ({
          ...s,
          travelDari: poh,
          pesawatDari: poh,
        }));
      }
      lastAutoNikRef.current = matchedNik;
    } else if (!matchedNik && lastAutoNikRef.current && !editingItem) {
      setAlamatSaatCuti('');
      setTelpSaatCuti('');
      setLokasiTujuan('');
      lastAutoNikRef.current = '';
    }
  }, [karyawan, open, editingItem]);

  // Sinkronisasi otomatis tanggal berangkat (= tanggal mulai cuti) dan tanggal kembali (= tanggal cuti + total hari)
  useEffect(() => {
    if (!open || !tanggalMulaiCuti) return;
    if (skipNextScheduleSyncRef.current) {
      skipNextScheduleSyncRef.current = false;
      return;
    }
    setTanggalBerangkat(tanggalMulaiCuti);
    setSaranaBerangkat((s) => {
      const nextTravel = gunakanTravel ? tanggalMulaiCuti : s.travelTanggal;
      const nextPesawat = gunakanPesawat ? tanggalMulaiCuti : s.pesawatTanggal;
      return s.travelTanggal === nextTravel && s.pesawatTanggal === nextPesawat
        ? s
        : {
            ...s,
            travelTanggal: nextTravel,
            pesawatTanggal: nextPesawat,
          };
    });
    if (tanggalKembaliAuto) {
      setSaranaKembali((s) => {
        const nextTravel = gunakanTravel ? tanggalKembaliAuto : s.travelTanggal;
        const nextPesawat = gunakanPesawat ? tanggalKembaliAuto : s.pesawatTanggal;
        return s.travelTanggal === nextTravel && s.pesawatTanggal === nextPesawat
          ? s
          : {
              ...s,
              travelTanggal: nextTravel,
              pesawatTanggal: nextPesawat,
            };
      });
    }
  }, [open, tanggalMulaiCuti, tanggalKembaliAuto, gunakanTravel, gunakanPesawat]);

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

  const handleToggleTravel = (checked: boolean) => {
    setGunakanTravel(checked);
    setTransportasi(buildTransportasiLabel(checked, gunakanPesawat));
    if (checked) {
      const poh = (karyawan?.poh || '').trim();
      setSaranaBerangkat((s) => ({
        ...s,
        travelTanggal: s.travelTanggal || tanggalMulaiCuti,
        travelTujuan: s.travelTujuan || poh,
      }));
      setSaranaKembali((s) => ({
        ...s,
        travelTanggal: s.travelTanggal || tanggalKembaliAuto,
        travelDari: s.travelDari || poh,
      }));
    }
  };

  const handleTogglePesawat = (checked: boolean) => {
    setGunakanPesawat(checked);
    setTransportasi(buildTransportasiLabel(gunakanTravel, checked));
    if (checked) {
      const poh = (karyawan?.poh || '').trim();
      setTanggalBerangkat((prev) => prev || tanggalMulaiCuti);
      setSaranaBerangkat((s) => ({
        ...s,
        pesawatTanggal: s.pesawatTanggal || tanggalMulaiCuti,
        pesawatTujuan: s.pesawatTujuan || poh,
      }));
      setSaranaKembali((s) => ({
        ...s,
        pesawatTanggal: s.pesawatTanggal || tanggalKembaliAuto,
        pesawatDari: s.pesawatDari || poh,
      }));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nik.trim()) {
      setSaveError('NIK Karyawan wajib diisi.');
      return;
    }
    if (!tanggalMulaiCuti) {
      setSaveError('Tanggal Mulai Cuti wajib diisi.');
      return;
    }
    setSaveError(null);
    setSaving(true);
    try {
      const cleanBerangkat: SaranaLeg = {
        travelTanggal: gunakanTravel ? saranaBerangkat.travelTanggal : '',
        travelPukul: gunakanTravel ? saranaBerangkat.travelPukul : '',
        travelDari: gunakanTravel ? saranaBerangkat.travelDari : '',
        travelTujuan: gunakanTravel ? saranaBerangkat.travelTujuan : '',
        pesawatTanggal: gunakanPesawat ? saranaBerangkat.pesawatTanggal : '',
        pesawatPukul: gunakanPesawat ? saranaBerangkat.pesawatPukul : '',
        pesawatDari: gunakanPesawat ? saranaBerangkat.pesawatDari : '',
        pesawatTujuan: gunakanPesawat ? saranaBerangkat.pesawatTujuan : '',
      };
      const cleanKembali: SaranaLeg = {
        travelTanggal: gunakanTravel ? saranaKembali.travelTanggal : '',
        travelPukul: gunakanTravel ? saranaKembali.travelPukul : '',
        travelDari: gunakanTravel ? saranaKembali.travelDari : '',
        travelTujuan: gunakanTravel ? saranaKembali.travelTujuan : '',
        pesawatTanggal: gunakanPesawat ? saranaKembali.pesawatTanggal : '',
        pesawatPukul: gunakanPesawat ? saranaKembali.pesawatPukul : '',
        pesawatDari: gunakanPesawat ? saranaKembali.pesawatDari : '',
        pesawatTujuan: gunakanPesawat ? saranaKembali.pesawatTujuan : '',
      };

      const payload: CreatePengajuanInput = {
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
        lokasiTujuan: lokasiTujuan || karyawan?.poh || '',
        transportasi: buildTransportasiLabel(gunakanTravel, gunakanPesawat) || transportasi,
        fasilitasRumah,
        alamatSaatCuti: alamatSaatCuti || formatAlamatKaryawan(karyawan),
        telpSaatCuti: telpSaatCuti || karyawan?.phone || '',
        kepentingan,
        tanggalPemesananTiket: gunakanPesawat ? tanggalPemesananTiket : '',
        tanggalBerangkat: tanggalBerangkat || tanggalMulaiCuti,
        jurusan: gunakanPesawat ? jurusan : '',
        jenisTiket,
        ruteTiket,
        plafonTiket: gunakanPesawat ? plafonTiket : '',
        saranaBerangkat: cleanBerangkat,
        saranaKembali: cleanKembali,
        sumber: editingItem?.sumber || 'manual_admin',
      };

      if (editingItem && onUpdate) {
        await onUpdate(editingItem.id, payload, editingItem);
      } else {
        await onSubmit(payload);
      }
      lastAutoNikRef.current = '';
      hydratedEditIdRef.current = null;
      setSaveError(null);
      onClose();
    } catch (err) {
      const msg = formatSaveError(err);
      setSaveError(msg);
      onNotify?.('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const resetSaranaBerangkatAuto = () => {
    const poh = (karyawan?.poh || '').trim();
    setTanggalBerangkat(tanggalMulaiCuti);
    setSaranaBerangkat((s) => ({
      ...s,
      travelTanggal: gunakanTravel ? tanggalMulaiCuti : s.travelTanggal,
      pesawatTanggal: gunakanPesawat ? tanggalMulaiCuti : s.pesawatTanggal,
      travelTujuan: gunakanTravel ? poh || s.travelTujuan : s.travelTujuan,
      pesawatTujuan: gunakanPesawat ? poh || s.pesawatTujuan : s.pesawatTujuan,
    }));
  };

  const resetSaranaKembaliAuto = () => {
    const poh = (karyawan?.poh || '').trim();
    setSaranaKembali((s) => ({
      ...s,
      travelTanggal: gunakanTravel ? tanggalKembaliAuto : s.travelTanggal,
      pesawatTanggal: gunakanPesawat ? tanggalKembaliAuto : s.pesawatTanggal,
      travelDari: gunakanTravel ? poh || s.travelDari : s.travelDari,
      pesawatDari: gunakanPesawat ? poh || s.pesawatDari : s.pesawatDari,
    }));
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
              {isEditing ? 'Edit Pengajuan Cuti' : 'Tambah Pengajuan Cuti Manual'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isEditing
                ? `No. Surat: ${editingItem?.nomorSurat || '(belum terbit)'} · Perhitungan dan jadwal sarana menyesuaikan otomatis.`
                : 'Menggunakan field yang sama dengan Google Form. Alamat, No. HP, POH, dan tanggal sarana terisi otomatis.'}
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
              <div className="flex items-center gap-2">
                <label
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer transition-colors whitespace-nowrap ${
                    gunakanTravel
                      ? 'bg-karunia-50 text-karunia-800 border-karunia-400'
                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={gunakanTravel}
                    onChange={(e) => handleToggleTravel(e.target.checked)}
                    className="w-3.5 h-3.5 accent-karunia-700 rounded"
                  />
                  <Car className="w-3.5 h-3.5 shrink-0" />
                  Travel
                </label>
                <label
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer transition-colors whitespace-nowrap ${
                    gunakanPesawat
                      ? 'bg-karunia-50 text-karunia-800 border-karunia-400'
                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={gunakanPesawat}
                    onChange={(e) => handleTogglePesawat(e.target.checked)}
                    className="w-3.5 h-3.5 accent-karunia-700 rounded"
                  />
                  <Plane className="w-3.5 h-3.5 shrink-0" />
                  Pesawat
                </label>
              </div>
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

          {/* Tiket Pesawat (hanya muncul jika Pesawat dicentang) */}
          {gunakanPesawat && (
            <div className="space-y-3 pt-3 border-t border-slate-100">
              <div className="flex items-center gap-2">
                <Plane className="w-4 h-4 text-karunia-700" />
                <h3 className="text-xs font-semibold text-slate-900">Detail Tiket Pesawat</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
            </div>
          )}

          {/* Sarana Berangkat & Kembali */}
          <div className="space-y-5 pt-3 border-t border-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-xs text-slate-700">
                <span className="font-semibold text-slate-900">Pilihan Sarana: </span>
                <span className="font-medium text-karunia-800">
                  {buildTransportasiLabel(gunakanTravel, gunakanPesawat)}
                </span>
                {!gunakanPesawat && (
                  <span className="text-slate-500"> · Centang Pesawat untuk menampilkan jadwal pesawat berangkat &amp; kembali.</span>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={gunakanTravel}
                    onChange={(e) => handleToggleTravel(e.target.checked)}
                    className="w-4 h-4 accent-karunia-700 rounded"
                  />
                  Travel
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={gunakanPesawat}
                    onChange={(e) => handleTogglePesawat(e.target.checked)}
                    className="w-4 h-4 accent-karunia-700 rounded"
                  />
                  Pesawat
                </label>
              </div>
            </div>

            {!gunakanTravel && !gunakanPesawat ? (
              <div className="p-4 rounded-lg border border-dashed border-slate-300 text-center text-xs text-slate-500">
                Tidak ada sarana Travel atau Pesawat yang dipilih (mandiri). Centang Travel atau Pesawat di atas untuk mengisi jadwal.
              </div>
            ) : (
              <>
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-900">Sarana Keberangkatan</h3>
                      <p className="text-[11px] text-slate-500">
                        Otomatis mengikuti tanggal mulai cuti ({formatIDDate(tanggalMulaiCuti)}) dan tujuan POH ({karyawan?.poh || '-'}).
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={resetSaranaBerangkatAuto}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-karunia-800 bg-karunia-50 border border-karunia-200 hover:bg-karunia-100 rounded-md"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Sesuaikan Otomatis
                      </button>
                      <button
                        type="button"
                        onClick={() => setSaranaBerangkat({ ...DEFAULT_SARANA_LEG })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-300 hover:text-red-700 hover:border-red-200 hover:bg-red-50 rounded-md"
                      >
                        <Trash2 className="w-3 h-3" />
                        Kosongkan
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {gunakanTravel && (
                      <>
                        <div>
                          <label className={labelCls}>Tgl Travel</label>
                          <input type="date" value={saranaBerangkat.travelTanggal} onChange={(e) => setSaranaBerangkat((s) => ({ ...s, travelTanggal: e.target.value }))} className={`${fieldCls} font-mono`} />
                        </div>
                        <div>
                          <label className={labelCls}>Pukul Travel</label>
                          <input placeholder="08:00" value={saranaBerangkat.travelPukul} onChange={(e) => setSaranaBerangkat((s) => ({ ...s, travelPukul: e.target.value }))} className={fieldCls} />
                        </div>
                        <div>
                          <label className={labelCls}>Travel Dari</label>
                          <input placeholder="Site / Asal" value={saranaBerangkat.travelDari} onChange={(e) => setSaranaBerangkat((s) => ({ ...s, travelDari: e.target.value }))} className={fieldCls} />
                        </div>
                        <div>
                          <label className={labelCls}>Travel Tujuan (POH)</label>
                          <input placeholder="Sesuai POH" value={saranaBerangkat.travelTujuan} onChange={(e) => setSaranaBerangkat((s) => ({ ...s, travelTujuan: e.target.value }))} className={fieldCls} />
                        </div>
                      </>
                    )}
                    {gunakanPesawat && (
                      <>
                        <div>
                          <label className={labelCls}>Tgl Pesawat</label>
                          <input type="date" value={saranaBerangkat.pesawatTanggal} onChange={(e) => setSaranaBerangkat((s) => ({ ...s, pesawatTanggal: e.target.value }))} className={`${fieldCls} font-mono`} />
                        </div>
                        <div>
                          <label className={labelCls}>Pukul Pesawat</label>
                          <input placeholder="10:30" value={saranaBerangkat.pesawatPukul} onChange={(e) => setSaranaBerangkat((s) => ({ ...s, pesawatPukul: e.target.value }))} className={fieldCls} />
                        </div>
                        <div>
                          <label className={labelCls}>Pesawat Dari</label>
                          <input placeholder="Bandara Asal" value={saranaBerangkat.pesawatDari} onChange={(e) => setSaranaBerangkat((s) => ({ ...s, pesawatDari: e.target.value }))} className={fieldCls} />
                        </div>
                        <div>
                          <label className={labelCls}>Pesawat Tujuan (POH)</label>
                          <input placeholder="Sesuai POH" value={saranaBerangkat.pesawatTujuan} onChange={(e) => setSaranaBerangkat((s) => ({ ...s, pesawatTujuan: e.target.value }))} className={fieldCls} />
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-900">Sarana Kembali</h3>
                      <p className="text-[11px] text-slate-500">
                        Otomatis: {formatIDDate(tanggalMulaiCuti)} + {totalHariCuti} hr ={' '}
                        <span className="font-mono font-semibold text-slate-800">
                          {formatIDDate(tanggalKembaliAuto)}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={resetSaranaKembaliAuto}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-karunia-800 bg-karunia-50 border border-karunia-200 hover:bg-karunia-100 rounded-md"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Sesuaikan Otomatis
                      </button>
                      <button
                        type="button"
                        onClick={() => setSaranaKembali({ ...DEFAULT_SARANA_LEG })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-300 hover:text-red-700 hover:border-red-200 hover:bg-red-50 rounded-md"
                      >
                        <Trash2 className="w-3 h-3" />
                        Kosongkan
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {gunakanTravel && (
                      <>
                        <div>
                          <label className={labelCls}>Tgl Travel Kembali</label>
                          <input type="date" value={saranaKembali.travelTanggal} onChange={(e) => setSaranaKembali((s) => ({ ...s, travelTanggal: e.target.value }))} className={`${fieldCls} font-mono`} />
                        </div>
                        <div>
                          <label className={labelCls}>Pukul Travel</label>
                          <input placeholder="08:00" value={saranaKembali.travelPukul} onChange={(e) => setSaranaKembali((s) => ({ ...s, travelPukul: e.target.value }))} className={fieldCls} />
                        </div>
                        <div>
                          <label className={labelCls}>Travel Dari (POH)</label>
                          <input placeholder="Sesuai POH" value={saranaKembali.travelDari} onChange={(e) => setSaranaKembali((s) => ({ ...s, travelDari: e.target.value }))} className={fieldCls} />
                        </div>
                        <div>
                          <label className={labelCls}>Travel Tujuan</label>
                          <input placeholder="Site / Tujuan" value={saranaKembali.travelTujuan} onChange={(e) => setSaranaKembali((s) => ({ ...s, travelTujuan: e.target.value }))} className={fieldCls} />
                        </div>
                      </>
                    )}
                    {gunakanPesawat && (
                      <>
                        <div>
                          <label className={labelCls}>Tgl Pesawat Kembali</label>
                          <input type="date" value={saranaKembali.pesawatTanggal} onChange={(e) => setSaranaKembali((s) => ({ ...s, pesawatTanggal: e.target.value }))} className={`${fieldCls} font-mono`} />
                        </div>
                        <div>
                          <label className={labelCls}>Pukul Pesawat</label>
                          <input placeholder="10:30" value={saranaKembali.pesawatPukul} onChange={(e) => setSaranaKembali((s) => ({ ...s, pesawatPukul: e.target.value }))} className={fieldCls} />
                        </div>
                        <div>
                          <label className={labelCls}>Pesawat Dari (POH)</label>
                          <input placeholder="Sesuai POH" value={saranaKembali.pesawatDari} onChange={(e) => setSaranaKembali((s) => ({ ...s, pesawatDari: e.target.value }))} className={fieldCls} />
                        </div>
                        <div>
                          <label className={labelCls}>Pesawat Tujuan</label>
                          <input placeholder="Bandara Tujuan" value={saranaKembali.pesawatTujuan} onChange={(e) => setSaranaKembali((s) => ({ ...s, pesawatTujuan: e.target.value }))} className={fieldCls} />
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {saveError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{saveError}</span>
            </div>
          )}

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
              {saving ? 'Menyimpan...' : isEditing ? 'Simpan Perubahan' : 'Simpan Pengajuan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
