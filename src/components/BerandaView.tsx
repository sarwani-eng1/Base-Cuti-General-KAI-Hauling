import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  FileText,
  LogIn,
  Search,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import type { DokumenSiapUnduh, Pengaturan, PublicConfig } from '../types/cuti';
import { formatIDDate } from '../lib/dateUtils';
import { fetchDokumenKaryawan } from '../lib/firestoreService';
import { DEFAULT_PENGATURAN } from '../lib/pdfCoordinates';
import {
  generateAndDownloadFormSarana,
  generateAndDownloadSuratCuti,
} from '../lib/pdfGenerator';

interface BerandaViewProps {
  config: PublicConfig;
  isAdmin: boolean;
  isSignedIn: boolean;
  authError: string;
  onLoginAdmin: () => void;
  onOpenAdmin: () => void;
  onNotify?: (kind: 'success' | 'error' | 'info', text: string) => void;
}

const STEPS = [
  {
    num: '01',
    title: 'Isi Google Form Cuti',
    desc: 'Masukkan NIK, jenis cuti, tanggal mulai, alasan perubahan jadwal, serta kebutuhan travel dan tiket pesawat.',
  },
  {
    num: '02',
    title: 'Tarik Data & Hitung Otomatis',
    desc: 'Data karyawan dan pengganti ditarik otomatis dari NIK. Jatuh tempo, sisa cuti tahunan, dan masa kerja langsung dihitung.',
  },
  {
    num: '03',
    title: 'Verifikasi Admin HC',
    desc: 'Admin meninjau pengajuan, memeriksa peringatan jadwal atau pengajuan ganda, lalu menerbitkan nomor surat resmi.',
  },
  {
    num: '04',
    title: 'Cetak PDF Siap Tanda Tangan',
    desc: 'Surat Permohonan Cuti dan Form Pemesanan Sarana Darat & Tiket Pesawat terisi rapi di atas template perusahaan.',
  },
];

export function BerandaView({
  config,
  isAdmin,
  isSignedIn,
  authError,
  onLoginAdmin,
  onOpenAdmin,
  onNotify,
}: BerandaViewProps) {
  const formHref = config.linkGoogleForm?.trim() || 'https://docs.google.com/forms';

  const [nikCari, setNikCari] = useState('');
  const [nomorCari, setNomorCari] = useState('');
  const [mencari, setMencari] = useState(false);
  const [unduhError, setUnduhError] = useState('');
  const [dokumen, setDokumen] = useState<DokumenSiapUnduh | null>(null);
  const [mengunduh, setMengunduh] = useState<'cuti' | 'sarana' | null>(null);
  const [bannerError, setBannerError] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const kode = params.get('unduh')?.trim();
    if (!kode) return;

    let active = true;
    setMencari(true);
    setUnduhError('');
    void fetchDokumenKaryawan(kode)
      .then((res) => {
        if (!active) return;
        if (res) {
          setDokumen(res);
          setNikCari(res.nik);
          setNomorCari(res.nomorSurat);
        } else {
          setUnduhError(
            'Dokumen dari tautan tersebut tidak ditemukan atau belum dipublikasikan oleh admin HC.'
          );
        }
        const section = document.getElementById('unduh-dokumen');
        section?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      })
      .finally(() => {
        if (active) setMencari(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleCariDokumen = async (e: FormEvent) => {
    e.preventDefault();
    const cleanNik = nikCari.trim();
    const cleanNomor = nomorCari.trim();
    if (!cleanNik || !cleanNomor) {
      setUnduhError('Masukkan NIK dan Nomor Surat lengkap untuk mencari dokumen.');
      return;
    }
    setMencari(true);
    setUnduhError('');
    setDokumen(null);
    try {
      const res = await fetchDokumenKaryawan(cleanNik, cleanNomor);
      if (!res) {
        setUnduhError(
          'Dokumen tidak ditemukan. Pastikan NIK dan Nomor Surat sesuai surat resmi yang sudah disetujui admin HC.'
        );
      } else {
        setDokumen(res);
      }
    } finally {
      setMencari(false);
    }
  };

  const buildPdfPengaturan = (doc: DokumenSiapUnduh): Pengaturan => ({
    ...DEFAULT_PENGATURAN,
    siteName: doc.siteName || config.siteName || DEFAULT_PENGATURAN.siteName,
    jobsite: doc.jobsite || config.jobsite || DEFAULT_PENGATURAN.jobsite,
  });

  const handleDownloadPdf = async (jenis: 'cuti' | 'sarana') => {
    if (!dokumen) return;
    setMengunduh(jenis);
    try {
      const cfg = buildPdfPengaturan(dokumen);
      if (jenis === 'cuti') {
        await generateAndDownloadSuratCuti(dokumen.pengajuan, cfg);
        onNotify?.('success', 'PDF Surat Permohonan Cuti berhasil diunduh.');
      } else {
        await generateAndDownloadFormSarana(dokumen.pengajuan, cfg);
        onNotify?.('success', 'PDF Form Sarana & Tiket Pesawat berhasil diunduh.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat file PDF.';
      setUnduhError(msg);
      onNotify?.('error', msg);
    } finally {
      setMengunduh(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f7f5] text-[#0b1f17] flex flex-col">
      {/* Top Bar Contract: 3 zones */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#beranda"
            className="font-display font-bold text-base sm:text-lg tracking-tight text-karunia-950 whitespace-nowrap shrink-0"
          >
            PT. Karunia Armada Indonesia
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#unduh-dokumen"
              className="hover:text-karunia-800 transition-colors whitespace-nowrap shrink-0"
            >
              Unduh PDF
            </a>
            <a
              href="#alur"
              className="hover:text-karunia-800 transition-colors whitespace-nowrap shrink-0"
            >
              Alur Pengajuan
            </a>
            <a
              href="#dokumen"
              className="hover:text-karunia-800 transition-colors whitespace-nowrap shrink-0"
            >
              Dokumen
            </a>
            <a
              href="#ketentuan"
              className="hover:text-karunia-800 transition-colors whitespace-nowrap shrink-0"
            >
              Ketentuan
            </a>
          </nav>

          <div className="shrink-0">
            {isAdmin ? (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-karunia-950 hover:bg-karunia-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Buka Panel Admin
              </button>
            ) : (
              <button
                type="button"
                onClick={onLoginAdmin}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-karunia-950 hover:bg-karunia-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-4 h-4" />
                Masuk Admin
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="beranda" className="flex-1">
        {/* Hero Executive Showcase */}
        <section className="bg-gradient-to-b from-white via-[#f1f7f3] to-[#f4f7f5]">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-6 pb-12 lg:pt-8 lg:pb-16 space-y-8 lg:space-y-10">
            {authError && (
              <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-sm text-red-800 flex items-center justify-between gap-4">
                <span>{authError}</span>
                {isSignedIn && (
                  <button
                    type="button"
                    onClick={onLoginAdmin}
                    className="text-red-900 underline font-medium whitespace-nowrap shrink-0"
                  >
                    Ganti Akun
                  </button>
                )}
              </div>
            )}

            {/* Panoramic Brand Banner (Full Width, Uncropped, Zero Overlay Clutter) */}
            <div className="relative rounded-2xl overflow-hidden border border-karunia-900/10 bg-white shadow-[0_18px_45px_-24px_rgba(7,35,26,0.28)]">
              {bannerError ? (
                <div className="w-full py-16 px-8 bg-gradient-to-br from-karunia-950 via-karunia-900 to-karunia-700 text-white text-center space-y-2">
                  <p className="text-xs font-medium tracking-wide text-karunia-100">
                    KARUNIA Group · Site {config.siteName}
                  </p>
                  <p className="font-display text-2xl sm:text-4xl font-bold tracking-tight">
                    Selamat Datang di Website Cuti
                  </p>
                  <p className="text-sm text-karunia-100">PT. Karunia Armada Indonesia</p>
                </div>
              ) : (
                <img
                  src="/assets/aistudio/Karunia_Cuti_Website_Welcome_Banner_927f2d2d.png"
                  alt="Selamat datang di Website Cuti PT. Karunia Armada Indonesia - Karunia Group"
                  className="w-full h-auto block"
                  referrerPolicy="no-referrer"
                  onError={() => setBannerError(true)}
                />
              )}
            </div>

            {/* Executive Action & Standards Split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
              <div className="lg:col-span-7 space-y-5">
                <div className="text-xs font-semibold text-karunia-800 flex flex-wrap items-center gap-2">
                  <span>Site {config.siteName}</span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span>Jobsite {config.jobsite}</span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="font-normal text-slate-600">Departemen HC &amp; Logistik</span>
                </div>

                <h1
                  className="font-display font-bold text-karunia-950 tracking-tight leading-[1.12]"
                  style={{ fontSize: 'clamp(1.95rem, 3.2vw, 2.85rem)', textWrap: 'balance' }}
                >
                  Portal Pendataan Cuti &amp; Sarana Karyawan
                </h1>

                <p className="text-base text-slate-600 leading-relaxed max-w-[58ch]">
                  Ajukan cuti periodik, cuti tahunan, atau ijin istri melahirkan tanpa mengetik ulang biodata.
                  Surat Permohonan Cuti dan Form Pemesanan Sarana disiapkan otomatis dari NIK Anda.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <a
                    href={formHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                      const raw = config.linkGoogleForm?.trim() || '';
                      if (!raw || raw === 'https://docs.google.com/forms') {
                        e.preventDefault();
                        onNotify?.(
                          'info',
                          isAdmin
                            ? 'Link Google Form belum dibuat. Buka Panel Admin → Pengaturan → klik "Buat Google Form Otomatis".'
                            : 'Link Google Form pengajuan cuti belum dipublikasikan oleh admin HC.'
                        );
                      }
                    }}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-karunia-700 hover:bg-karunia-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Isi Form Cuti
                    <ArrowUpRight className="w-4 h-4" />
                  </a>

                  <a
                    href="#unduh-dokumen"
                    className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-karunia-950 bg-white border border-slate-300 hover:border-karunia-700/40 hover:bg-karunia-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Download className="w-4 h-4 text-karunia-700" />
                    Unduh PDF Saya
                  </a>

                  <a
                    href="#alur"
                    className="inline-flex items-center gap-2 px-3 py-3 text-sm font-medium text-slate-600 hover:text-karunia-800 transition-colors whitespace-nowrap"
                  >
                    Lihat Alur
                  </a>
                </div>
              </div>

              <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-6">
                <h2 className="font-display text-sm font-semibold text-karunia-950 pb-3 border-b border-slate-100">
                  Ketentuan Standar Cuti
                </h2>
                <dl className="divide-y divide-slate-100">
                  <div className="py-3.5 flex items-baseline justify-between gap-4">
                    <dt className="text-sm text-slate-600">Siklus Non Staff / Staff</dt>
                    <dd className="font-mono tabular-nums text-base font-semibold text-karunia-900 whitespace-nowrap">
                      90 / 60 hr
                    </dd>
                  </div>
                  <div className="py-3.5 flex items-baseline justify-between gap-4">
                    <dt className="text-sm text-slate-600">Hak Periodik + Perjalanan</dt>
                    <dd className="font-mono tabular-nums text-base font-semibold text-karunia-900 whitespace-nowrap">
                      14 + 2 hr
                    </dd>
                  </div>
                  <div className="pt-3.5 pb-1 flex items-baseline justify-between gap-4">
                    <dt className="text-sm text-slate-600">Batas Pengajuan Ideal</dt>
                    <dd className="font-mono tabular-nums text-base font-semibold text-karunia-900 whitespace-nowrap">
                      H-14
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        </section>

        {/* Unduh Dokumen Mandiri Karyawan */}
        <section
          id="unduh-dokumen"
          className="bg-white border-y border-slate-200/80 py-14 lg:py-16 scroll-mt-16"
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
              <div className="lg:col-span-4 space-y-2.5">
                <p className="text-xs font-semibold text-karunia-700">Layanan Mandiri</p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-karunia-950">
                  Unduh Dokumen Cuti
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Pengajuan yang sudah disetujui admin HC dapat langsung diunduh dalam format PDF menggunakan NIK dan Nomor Surat resmi.
                </p>
                <p className="text-xs text-slate-500 pt-1">
                  Hanya pemilik tautan atau pemegang kombinasi NIK dan Nomor Surat yang dapat membuka dokumen ini.
                </p>
              </div>

              <div className="lg:col-span-8 space-y-5">
                <form
                  onSubmit={(e) => void handleCariDokumen(e)}
                  className="bg-[#f4f7f5] border border-slate-200/90 rounded-2xl p-5 sm:p-6 space-y-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="unduh-nik" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        NIK Karyawan
                      </label>
                      <input
                        id="unduh-nik"
                        type="text"
                        value={nikCari}
                        onChange={(e) => setNikCari(e.target.value)}
                        placeholder="Contoh: 2401001"
                        className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-karunia-600/25 focus:border-karunia-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="unduh-nomor" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Nomor Surat Resmi
                      </label>
                      <input
                        id="unduh-nomor"
                        type="text"
                        value={nomorCari}
                        onChange={(e) => setNomorCari(e.target.value)}
                        placeholder="Contoh: PLANT/001/01-2027/IP-Hauling"
                        className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-karunia-600/25 focus:border-karunia-600"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="submit"
                      disabled={mencari}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-karunia-700 hover:bg-karunia-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Search className="w-4 h-4" />
                      {mencari ? 'Mencari...' : 'Cari Dokumen'}
                    </button>
                    {(dokumen || unduhError) && (
                      <button
                        type="button"
                        onClick={() => {
                          setDokumen(null);
                          setUnduhError('');
                          setNikCari('');
                          setNomorCari('');
                        }}
                        className="text-xs font-medium text-slate-600 hover:text-karunia-800"
                      >
                        Bersihkan pencarian
                      </button>
                    )}
                  </div>
                </form>

                {unduhError && (
                  <div className="p-4 rounded-xl border border-red-200 bg-red-50 flex items-start gap-3 text-sm text-red-800">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{unduhError}</span>
                  </div>
                )}

                {dokumen && (
                  <div className="bg-white border border-karunia-200 rounded-2xl p-5 sm:p-6 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <CheckCircle2 className="w-3.5 h-3.5 text-karunia-700 shrink-0" />
                          <span className="font-semibold text-karunia-800">
                            {dokumen.pengajuan.status}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{dokumen.nik}</span>
                        </div>
                        <h3 className="font-display text-lg font-bold text-karunia-950 mt-1">
                          {dokumen.nama}
                        </h3>
                        <p className="font-mono text-xs text-slate-600 mt-0.5">
                          No. Surat: {dokumen.nomorSurat}
                        </p>
                      </div>
                      <div className="text-xs text-slate-500 sm:text-right">
                        <div>Site {dokumen.siteName} · {dokumen.jobsite}</div>
                      </div>
                    </div>

                    <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                      <div>
                        <dt className="text-xs text-slate-500">Mulai Cuti</dt>
                        <dd className="font-mono tabular-nums text-xs font-semibold text-karunia-950 mt-0.5">
                          {formatIDDate(dokumen.pengajuan.tanggalMulaiCuti)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Target Onsite</dt>
                        <dd className="font-mono tabular-nums text-xs font-semibold text-karunia-950 mt-0.5">
                          {formatIDDate(dokumen.pengajuan.tanggalAktif)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Total Durasi</dt>
                        <dd className="font-mono tabular-nums text-xs font-semibold text-karunia-950 mt-0.5">
                          {dokumen.pengajuan.totalHari} hari
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Jenis Cuti</dt>
                        <dd className="text-xs font-medium text-karunia-950 mt-0.5">
                          {dokumen.pengajuan.jenisCuti?.join(', ') || '-'}
                        </dd>
                      </div>
                    </dl>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        disabled={mengunduh !== null}
                        onClick={() => void handleDownloadPdf('cuti')}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-karunia-700 hover:bg-karunia-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Download className="w-4 h-4" />
                        {mengunduh === 'cuti' ? 'Menyiapkan PDF...' : 'PDF Surat Permohonan Cuti'}
                      </button>
                      <button
                        type="button"
                        disabled={mengunduh !== null}
                        onClick={() => void handleDownloadPdf('sarana')}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-karunia-950 bg-white border border-slate-300 hover:border-karunia-700/40 hover:bg-karunia-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Download className="w-4 h-4 text-karunia-700" />
                        {mengunduh === 'sarana' ? 'Menyiapkan PDF...' : 'PDF Form Sarana'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Alur Pengajuan */}
        <section id="alur" className="bg-[#f4f7f5] py-14 lg:py-16">
          <div className="max-w-7xl mx-auto px-5 sm:px-8">
            <div className="max-w-2xl mb-10">
              <p className="text-xs font-semibold text-karunia-700 mb-2">Tahapan Proses</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-karunia-950">
                Alur Pengajuan Cuti
              </h2>
              <p className="text-sm sm:text-base text-slate-600 mt-2">
                Empat tahapan terstruktur mulai dari pengisian Google Form hingga pencetakan dua dokumen PDF resmi.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
              {STEPS.map((s) => (
                <div key={s.num} className="space-y-2.5 pt-5 border-t border-karunia-900/15">
                  <div className="font-mono tabular-nums text-xs font-semibold text-karunia-700">
                    {s.num}
                  </div>
                  <h3 className="font-display text-base font-semibold text-karunia-950">
                    {s.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{s.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Dokumen & Ketentuan (Asymmetric Executive Grid) */}
        <section id="dokumen" className="bg-white border-t border-slate-200/80 py-14 lg:py-16">
          <div className="max-w-7xl mx-auto px-5 sm:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="bg-[#f4f7f5] border border-slate-200/80 rounded-2xl p-6 space-y-3 flex flex-col">
                  <div className="w-10 h-10 rounded-xl bg-white border border-karunia-200 flex items-center justify-center text-karunia-800">
                    <FileText className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-semibold text-karunia-950 pt-1">
                    Surat Permohonan Cuti
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Otomatis memuat nomor surat berurutan tahunan, POH, DOH, masa kerja, jatuh tempo periodik/tahunan, sisa cuti, alasan maju/mundur, dan nama pengganti.
                  </p>
                </div>

                <div className="bg-[#f4f7f5] border border-slate-200/80 rounded-2xl p-6 space-y-3 flex flex-col">
                  <div className="w-10 h-10 rounded-xl bg-white border border-karunia-200 flex items-center justify-center text-karunia-800">
                    <Truck className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-semibold text-karunia-950 pt-1">
                    Form Sarana &amp; Tiket Pesawat
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Menampilkan kontak darurat, checklist jenis tiket (Sesuai POH / Tidak Sesuai / Pinjaman, OW / VV, plafon), serta jadwal travel dan pesawat berangkat-kembali.
                  </p>
                </div>
              </div>

              <div
                id="ketentuan"
                className="lg:col-span-5 bg-karunia-950 text-white rounded-2xl p-7 flex flex-col justify-between space-y-6"
              >
                <div className="space-y-3">
                  <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-karunia-100">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-semibold text-white pt-1">
                    Privasi &amp; Akses Terbatas
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    KTP, KK, NPWP, rekening, BPJS, dan agama tidak disimpan di sistem. Seluruh data karyawan hanya dapat diakses oleh akun superadmin dan email admin terdaftar.
                  </p>
                </div>
                <div className="pt-4 border-t border-white/10 text-xs text-karunia-100/90 flex items-center justify-between gap-4">
                  <span>Site {config.siteName} · {config.jobsite}</span>
                  <span className="font-mono">HC Internal</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-karunia-950 border-t border-white/10 py-7">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-300">
          <span className="font-medium text-white">
            PT. Karunia Armada Indonesia · Site {config.siteName} ({config.jobsite})
          </span>
          <span>Data cuti &amp; dokumen dikelola secara internal oleh Dept HC.</span>
        </div>
      </footer>
    </div>
  );
}
