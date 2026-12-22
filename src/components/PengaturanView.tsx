import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  FilePlus2,
  FileUp,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  LABEL_PERINGATAN,
  type PdfCoordinateMap,
  type Pengaturan,
} from '../types/cuti';
import { buildGoogleFormAppsScript } from '../lib/appsScriptTemplate';
import { formatIDDate } from '../lib/dateUtils';
import { getSkenarioUjiBaku, hitungCutiKaryawan } from '../lib/kalkulasi';
import {
  deletePdfTemplate,
  getPdfTemplate,
  savePdfTemplate,
  type StoredTemplate,
  type TemplateKey,
} from '../lib/templateStore';

interface Props {
  pengaturan: Pengaturan;
  onSavePengaturan: (next: Pengaturan) => Promise<void>;
  onCreateGoogleForm?: () => Promise<boolean>;
  creatingGForm?: boolean;
  onSyncGoogleForm?: () => void;
  syncingGForm?: boolean;
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void;
}

type TabKey = 'aturan' | 'pdf' | 'uji' | 'panduan';

export function PengaturanView({
  pengaturan,
  onSavePengaturan,
  onCreateGoogleForm,
  creatingGForm = false,
  onSyncGoogleForm,
  syncingGForm = false,
  onNotify,
}: Props) {
  const [tab, setTab] = useState<TabKey>('aturan');
  const [draft, setDraft] = useState<Pengaturan>(pengaturan);
  const [saving, setSaving] = useState(false);
  const [confirmCreateForm, setConfirmCreateForm] = useState(false);

  // Kode departemen baru
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptCode, setNewDeptCode] = useState('');

  // Template PDF lokal
  const [tplCuti, setTplCuti] = useState<StoredTemplate | null>(null);
  const [tplSarana, setTplSarana] = useState<StoredTemplate | null>(null);
  const [coordTarget, setCoordTarget] = useState<'cuti' | 'sarana'>('cuti');

  const scriptCode = useMemo(() => buildGoogleFormAppsScript(), []);
  const skenarioUji = useMemo(() => getSkenarioUjiBaku(draft), [draft]);

  useEffect(() => {
    setDraft(pengaturan);
  }, [pengaturan]);

  useEffect(() => {
    void (async () => {
      const [c, s] = await Promise.all([
        getPdfTemplate('form_cuti_kosong'),
        getPdfTemplate('sarana_kosong'),
      ]);
      setTplCuti(c);
      setTplSarana(s);
    })();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSavePengaturan(draft);
      onNotify('success', 'Pengaturan dan tautan Google Form berhasil disimpan.');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadTemplate = async (key: TemplateKey, file: File | undefined) => {
    if (!file) return;
    try {
      const saved = await savePdfTemplate(key, file);
      if (key === 'form_cuti_kosong') setTplCuti(saved);
      else setTplSarana(saved);
      onNotify('success', `Template ${file.name} tersimpan di browser ini.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan template PDF.');
    }
  };

  const handleDeleteTemplate = async (key: TemplateKey) => {
    await deletePdfTemplate(key);
    if (key === 'form_cuti_kosong') setTplCuti(null);
    else setTplSarana(null);
    onNotify('info', 'Template PDF lokal dihapus (kembali ke format standar A4).');
  };

  const updateCoord = (
    target: 'cuti' | 'sarana',
    fieldKey: string,
    prop: 'x' | 'y' | 'size' | 'maskWidth',
    value: number
  ) => {
    const mapKey = target === 'cuti' ? 'pdfKoordinatCuti' : 'pdfKoordinatSarana';
    setDraft((prev) => ({
      ...prev,
      [mapKey]: {
        ...prev[mapKey],
        [fieldKey]: {
          ...prev[mapKey][fieldKey],
          [prop]: value,
        },
      },
    }));
  };

  const activeCoords: PdfCoordinateMap =
    coordTarget === 'cuti' ? draft.pdfKoordinatCuti : draft.pdfKoordinatSarana;

  const copyScript = async () => {
    try {
      await navigator.clipboard.writeText(scriptCode);
      onNotify('success', 'Kode skrip Google Form onFormSubmit berhasil disalin.');
    } catch {
      onNotify('error', 'Gagal menyalin otomatis. Silakan blok dan salin manual.');
    }
  };

  const fieldCls =
    'w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-karunia-600/25 focus:border-karunia-600';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Pengaturan &amp; Uji Hitung
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Atur angka aturan cuti, kode departemen, admin, template PDF asli, verifikasi 3 kasus, dan panduan pemasangan.
          </p>
        </div>
        {(tab === 'aturan' || tab === 'pdf') && (
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-karunia-700 hover:bg-karunia-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto thin-scroll w-full sm:w-fit">
        {[
          { id: 'aturan', label: 'Aturan & Dept' },
          { id: 'pdf', label: 'Template PDF' },
          { id: 'uji', label: 'Uji Hitung (3 Kasus)' },
          { id: 'panduan', label: 'Skrip & Panduan Pasang' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as TabKey)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB: ATURAN & DEPT */}
      {tab === 'aturan' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Identitas Site &amp; Tautan Google Form
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nama Site</label>
                <input
                  value={draft.siteName}
                  onChange={(e) => setDraft({ ...draft, siteName: e.target.value })}
                  className={fieldCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Jobsite</label>
                <input
                  value={draft.jobsite}
                  onChange={(e) => setDraft({ ...draft, jobsite: e.target.value })}
                  className={fieldCls}
                />
              </div>
            </div>
            <div className="space-y-3 p-4 rounded-xl bg-karunia-50/70 border border-karunia-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-karunia-950">
                    Google Form Cuti (Terhubung ke Tombol Isi Form Cuti)
                  </h3>
                  <p className="text-[11px] text-karunia-800/90 mt-0.5">
                    Buat formulir otomatis berisi seluruh data cuti karyawan, langsung terhubung ke Beranda &amp; tarik respons ke Data Cuti.
                  </p>
                </div>
                {onCreateGoogleForm && (
                  <button
                    type="button"
                    disabled={creatingGForm}
                    onClick={() => setConfirmCreateForm(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-karunia-700 hover:bg-karunia-800 disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    {creatingGForm ? 'Membuat Form...' : 'Buat Google Form Otomatis'}
                  </button>
                )}
              </div>

              {confirmCreateForm && (
                <div className="p-3 rounded-lg bg-white border border-amber-300 text-xs text-slate-800 space-y-2.5">
                  <p>
                    Buat Google Form pengajuan cuti baru di akun Google Anda dan langsung hubungkan tautannya ke tombol{' '}
                    <strong>Isi Form Cuti</strong>?{' '}
                    {draft.googleFormId ? 'Tautan lama di aplikasi akan diganti dengan form baru (form lama di Drive tidak dihapus).' : ''}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={creatingGForm}
                      onClick={async () => {
                        setConfirmCreateForm(false);
                        await onCreateGoogleForm?.();
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-karunia-700 hover:bg-karunia-800 disabled:opacity-50 rounded-md"
                    >
                      Ya, Buat Sekarang
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCreateForm(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Link Google Form Cuti (Tombol di Beranda)
                </label>
                <input
                  type="url"
                  value={draft.linkGoogleForm}
                  onChange={(e) => setDraft({ ...draft, linkGoogleForm: e.target.value })}
                  placeholder="https://docs.google.com/forms/d/.../viewform"
                  className={`${fieldCls} font-mono text-xs`}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ID Google Form (untuk tarik respons otomatis)
                </label>
                <input
                  type="text"
                  value={draft.googleFormId || ''}
                  onChange={(e) => setDraft({ ...draft, googleFormId: e.target.value.trim() })}
                  placeholder="Terisi otomatis saat membuat form baru"
                  className={`${fieldCls} font-mono text-xs`}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {draft.linkGoogleForm && draft.linkGoogleForm.includes('/forms/d/') && (
                  <a
                    href={draft.linkGoogleForm}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-karunia-800 bg-white border border-karunia-200 hover:bg-karunia-50 rounded-md"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Buka Form Karyawan
                  </a>
                )}
                {draft.googleFormId && (
                  <a
                    href={`https://docs.google.com/forms/d/${encodeURIComponent(draft.googleFormId)}/edit`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Edit di Google Forms
                  </a>
                )}
                {onSyncGoogleForm && (draft.googleFormId || draft.linkGoogleForm.includes('/forms/d/')) && (
                  <button
                    type="button"
                    disabled={syncingGForm}
                    onClick={onSyncGoogleForm}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingGForm ? 'animate-spin' : ''}`} />
                    {syncingGForm ? 'Menarik...' : 'Tarik Respons Sekarang'}
                  </button>
                )}
              </div>
            </div>

            <h3 className="font-display text-sm font-semibold text-slate-900 pt-3 border-t border-slate-200">
              Parameter Aturan Cuti (hari)
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                { key: 'siklusNonStaff', label: 'Siklus Non Staff' },
                { key: 'siklusStaff', label: 'Siklus Staff/Mgr' },
                { key: 'hakPeriodik', label: 'Hak Periodik' },
                { key: 'hariPerjalananStandar', label: 'Perjalanan' },
                { key: 'hakTahunan', label: 'Hak Tahunan' },
                { key: 'batasHariPengajuan', label: 'Batas Peringatan' },
              ].map((item) => (
                <div key={item.key}>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {item.label}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={draft[item.key as keyof Pengaturan] as number}
                    onChange={(e) =>
                      setDraft({ ...draft, [item.key]: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className={`${fieldCls} font-mono tabular-nums`}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Kode Departemen Penomoran Surat
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Format: <span className="font-mono">KODE_DEPT/NNN/MM-YYYY/{draft.jobsite}</span>
              </p>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {Object.entries(draft.kodeDepartemen).map(([dept, kode]) => (
                <div key={dept} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="text-slate-800 truncate">{dept}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      value={kode}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          kodeDepartemen: {
                            ...draft.kodeDepartemen,
                            [dept]: e.target.value.toUpperCase(),
                          },
                        })
                      }
                      className="w-24 px-2 py-1 text-xs font-mono uppercase border border-slate-300 rounded"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const copy = { ...draft.kodeDepartemen };
                        delete copy[dept];
                        setDraft({ ...draft, kodeDepartemen: copy });
                      }}
                      className="p-1 text-slate-400 hover:text-red-600"
                      aria-label={`Hapus ${dept}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                value={newDeptName}
                onChange={(e) => setNewDeptName(e.target.value)}
                placeholder="Nama departemen persis Excel"
                className={fieldCls}
              />
              <input
                value={newDeptCode}
                onChange={(e) => setNewDeptCode(e.target.value.toUpperCase())}
                placeholder="KODE"
                className={`${fieldCls} sm:w-28 font-mono uppercase`}
              />
              <button
                type="button"
                onClick={() => {
                  if (!newDeptName.trim() || !newDeptCode.trim()) return;
                  setDraft({
                    ...draft,
                    kodeDepartemen: {
                      ...draft.kodeDepartemen,
                      [newDeptName.trim()]: newDeptCode.trim().toUpperCase(),
                    },
                  });
                  setNewDeptName('');
                  setNewDeptCode('');
                }}
                className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Tambah
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB: TEMPLATE PDF */}
      {tab === 'pdf' && (
        <div className="space-y-6">
          <div className="p-4 rounded-xl bg-karunia-50 border border-karunia-200 text-xs text-karunia-900 leading-relaxed">
            <strong>Format Resmi KAI A4 aktif otomatis:</strong> Unduhan <em>Surat Permohonan Cuti</em> dan{' '}
            <em>Form Pemesanan Sarana &amp; Tiket Pesawat</em> kini langsung menggunakan tata letak resmi PT. Karunia
            Armada Indonesia A4 yang rapi, presisi, dan bebas tumpang tindih di semua perangkat. Template PDF lokal di
            bawah ini disimpan sebagai arsip opsional / mode overlay kalibrasi.
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[
              {
                key: 'form_cuti_kosong' as TemplateKey,
                title: 'Template Surat Permohonan Cuti',
                sub: 'form_cuti_kosong.pdf',
                stored: tplCuti,
              },
              {
                key: 'sarana_kosong' as TemplateKey,
                title: 'Template Form Sarana & Tiket Pesawat',
                sub: 'sarana_kosong.pdf',
                stored: tplSarana,
              },
            ].map((item) => (
              <div key={item.key} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    {item.title}
                  </h2>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">{item.sub}</p>
                </div>

                {item.stored ? (
                  <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
                    <div className="text-xs text-emerald-900 min-w-0">
                      <div className="font-semibold truncate">{item.stored.fileName}</div>
                      <div className="text-emerald-700 font-mono">
                        {(item.stored.sizeBytes / 1024).toFixed(1)} KB · Tersimpan di browser
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteTemplate(item.key)}
                      className="text-xs font-medium text-red-700 hover:underline whitespace-nowrap shrink-0"
                    >
                      Hapus
                    </button>
                  </div>
                ) : (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                    Belum diunggah. Saat ini unduhan memakai format standar A4 resmi.
                  </div>
                )}

                <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer">
                  <FileUp className="w-4 h-4" />
                  Unggah Template PDF Asli
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={(e) => {
                      void handleUploadTemplate(item.key, e.target.files?.[0]);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Kalibrasi Posisi Teks Overlay PDF (Satuan Poin PDF)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sesuaikan X, Y, ukuran font, dan lebar kotak pemutih (mask) agar tepat menimpa contoh isian pada template asli.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setCoordTarget('cuti')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md ${
                    coordTarget === 'cuti' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Surat Cuti
                </button>
                <button
                  type="button"
                  onClick={() => setCoordTarget('sarana')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md ${
                    coordTarget === 'sarana' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Form Sarana
                </button>
              </div>
            </div>
            <div className="overflow-x-auto thin-scroll max-h-80">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                  <tr>
                    <th className="py-2 px-4">Field</th>
                    <th className="py-2 px-3">X</th>
                    <th className="py-2 px-3">Y</th>
                    <th className="py-2 px-3">Ukuran</th>
                    <th className="py-2 px-3">Lebar Mask</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {Object.entries(activeCoords).map(([key, spec]) => (
                    <tr key={key}>
                      <td className="py-2 px-4 font-medium text-slate-800">{spec.label || key}</td>
                      <td className="py-1.5 px-3">
                        <input
                          type="number"
                          value={spec.x}
                          onChange={(e) => updateCoord(coordTarget, key, 'x', Number(e.target.value))}
                          className="w-20 px-2 py-1 border border-slate-300 rounded font-mono"
                        />
                      </td>
                      <td className="py-1.5 px-3">
                        <input
                          type="number"
                          value={spec.y}
                          onChange={(e) => updateCoord(coordTarget, key, 'y', Number(e.target.value))}
                          className="w-20 px-2 py-1 border border-slate-300 rounded font-mono"
                        />
                      </td>
                      <td className="py-1.5 px-3">
                        <input
                          type="number"
                          step="0.5"
                          value={spec.size}
                          onChange={(e) => updateCoord(coordTarget, key, 'size', Number(e.target.value))}
                          className="w-16 px-2 py-1 border border-slate-300 rounded font-mono"
                        />
                      </td>
                      <td className="py-1.5 px-3">
                        <input
                          type="number"
                          value={spec.maskWidth || 0}
                          onChange={(e) =>
                            updateCoord(coordTarget, key, 'maskWidth', Number(e.target.value))
                          }
                          className="w-20 px-2 py-1 border border-slate-300 rounded font-mono"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}



      {/* TAB: UJI HITUNG 3 KASUS */}
      {tab === 'uji' && (
        <div className="space-y-4">
          <div className="p-4 bg-white border border-slate-200 rounded-xl text-xs text-slate-600 leading-relaxed">
            Pengujian otomatis langsung menggunakan mesin hitung yang sama dengan halaman Data Cuti (tanggal acuan:{' '}
            <span className="font-mono font-semibold text-slate-900">21/12/2026</span>) dengan parameter aktif saat ini
            (Non Staff: <span className="font-mono">{draft.siklusNonStaff}</span> hr, Staff:{' '}
            <span className="font-mono">{draft.siklusStaff}</span> hr, Periodik:{' '}
            <span className="font-mono">{draft.hakPeriodik}</span> hr, Perjalanan:{' '}
            <span className="font-mono">{draft.hariPerjalananStandar}</span> hr, Tahunan:{' '}
            <span className="font-mono">{draft.hakTahunan}</span> hr).
          </div>

          <div className="grid grid-cols-1 gap-5">
            {skenarioUji.map((sk) => {
              const res = hitungCutiKaryawan({
                karyawan: sk.karyawan,
                nikDitemukan: true,
                riwayatList: sk.riwayat,
                tanggalPengajuan: sk.tanggalPengajuan,
                tanggalMulaiCuti: sk.tanggalMulaiCuti,
                hariPeriodik: sk.hariPeriodik,
                hariTahunan: sk.hariTahunan,
                hariIjinMelahirkan: sk.hariIjinMelahirkan,
                hariPerjalanan: sk.hariPerjalanan,
                pengaturan: draft,
                hariIni: sk.tanggalPengajuan,
              });

              return (
                <div key={sk.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="pb-3 border-b border-slate-200">
                    <h3 className="font-display text-base font-bold text-slate-900">{sk.judul}</h3>
                    <p className="text-xs text-slate-600 mt-1">{sk.deskripsi}</p>
                    <p className="text-xs text-slate-500 mt-1 font-mono">
                      {sk.karyawan.nik} · {sk.karyawan.name} · Level: {sk.karyawan.level} · DOH: {formatIDDate(sk.karyawan.doh)}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                    <div>
                      <span className="text-slate-500 block">On Site Terakhir</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {formatIDDate(res.onSiteTerakhir)} ({res.sumberOnSite === 'doh' ? 'DOH' : 'APPROVED'})
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Hari Kerja Aktif</span>
                      <span className="font-mono font-semibold text-slate-900">{res.hariKerjaAktif} hari</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">JT Periodik ({res.siklusHari} hr)</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {formatIDDate(res.jatuhTempoPeriodik)} · {res.majuMundur} ({res.selisihPeriodikHari} hr)
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Aktif Kembali ({res.totalHari} hr)</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {formatIDDate(res.tanggalAktif)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Masa Kerja</span>
                      <span className="font-mono font-semibold text-slate-900">{res.masaKerja.label}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">JT Tahunan</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {formatIDDate(res.jatuhTempoTahunan)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Terpakai Tahunan Berjalan</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {res.terpakaiTahunanBerjalan} hr (hak {res.hakTahunanAktif} hr)
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Sisa Tahunan (Sebelum → Sesudah)</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {res.sisaTahunanSebelum} → {res.sisaTahunanSesudah} hr
                      </span>
                    </div>
                  </div>

                  {res.peringatan.length > 0 && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs pt-2 border-t border-slate-100">
                      {res.peringatan.map((code) => (
                        <span
                          key={code}
                          className={`inline-flex items-center gap-1 font-medium ${
                            LABEL_PERINGATAN[code].tingkat === 'error' ? 'text-red-700' : 'text-amber-700'
                          }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {LABEL_PERINGATAN[code].label}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
                    <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Panduan Cek Manual:
                    </div>
                    {sk.hasilManual.map((line, i) => (
                      <div key={i} className="text-xs text-slate-600 font-mono">
                        {i + 1}. {line}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB: PANDUAN & SKRIP */}
      {tab === 'panduan' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-slate-900">
              Panduan Pemasangan Langkah demi Langkah (Untuk Non-Programmer)
            </h2>
            <ol className="space-y-3 text-sm text-slate-700 list-decimal list-inside leading-relaxed">
              <li>
                <strong>Siapkan Firebase gratis (paket Spark):</strong> Login Google sudah aktif dan Firestore sudah
                terhubung ke proyek ini. Saat publikasi mandiri ke GitHub &amp; Firebase Hosting, jalankan{' '}
                <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">firebase login</span>,{' '}
                <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">npm run build</span>, lalu{' '}
                <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">firebase deploy</span>.
              </li>
              <li>
                <strong>Jaga data karyawan tidak masuk GitHub:</strong> File <span className="font-mono text-xs">.gitignore</span>{' '}
                di proyek ini sudah otomatis memblokir semua file <span className="font-mono text-xs">.xlsx</span>,{' '}
                <span className="font-mono text-xs">.xls</span>, dan <span className="font-mono text-xs">data_karyawan*</span>.
              </li>
              <li>
                <strong>Buat Google Form Cuti:</strong> Tambahkan pertanyaan sesuai nama kolom di skrip bawah
                (NIK, Jenis Cuti, Tanggal Mulai Cuti, Jumlah Hari Periodik, Jumlah Hari Tahunan, Jumlah Hari Ijin Istri
                Melahirkan, Hari Perjalanan, Alasan Maju/Mundur, Lokasi Tujuan Cuti, Transportasi, Fasilitas Rumah,
                Tanggal Pemesanan Tiket, Tanggal Berangkat, Jurusan, NIK Pengganti, Alamat Saat Cuti, No Telp Saat Cuti,
                Kepentingan, Jenis Pengajuan Tiket, OW atau VV, Plafon Tiket, serta jadwal Travel/Pesawat berangkat dan kembali).
              </li>
              <li>
                <strong>Pasang skrip pengirim (bukan spreadsheet database):</strong> Di Google Form klik menu titik tiga (⋮)
                → <em>Editor skrip (Apps Script)</em> → hapus isi awal → tempel kode di bawah ini → klik ikon Simpan.
              </li>
              <li>
                <strong>Aktifkan pemicu otomatis (Trigger):</strong> Di menu kiri Apps Script klik ikon jam{' '}
                <em>Pemicu</em> → <em>Tambahkan Pemicu</em> → pilih fungsi{' '}
                <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">onFormSubmit</span> → sumber acara{' '}
                <em>Dari formulir</em> → jenis acara <em>Saat formulir dikirim</em> → Simpan &amp; izinkan akses akun Google admin Anda.
              </li>
              <li>
                <strong>Jika ada kiriman gagal:</strong> Jawaban tersimpan aman di antrean skrip dan juga di tab{' '}
                <em>Log Kirim Gagal</em> pada menu Data Cuti. Jalankan{' '}
                <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">kirimUlangGagal</span> di Apps Script
                atau klik tombol <em>Kirim Ulang</em> di website.
              </li>
              <li>
                <strong>Tempel URL Google Form &amp; unggah template PDF:</strong> Tempel link Google Form pada tab{' '}
                <em>Aturan &amp; Dept</em> lalu simpan agar tombol <em>Isi Form Cuti</em> di Beranda langsung aktif.
                Unggah <span className="font-mono text-xs">form_cuti_kosong.pdf</span> dan{' '}
                <span className="font-mono text-xs">sarana_kosong.pdf</span> di tab <em>Template PDF</em>.
              </li>
            </ol>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Kode Google Apps Script (onFormSubmit → Firestore REST API)
                </h3>
                <p className="text-xs text-slate-500">
                  Sudah otomatis terisi Project ID &amp; Database ID aplikasi ini.
                </p>
              </div>
              <button
                type="button"
                onClick={copyScript}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                Salin Kode
              </button>
            </div>
            <pre className="p-5 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto max-h-[420px] thin-scroll leading-relaxed">
              {scriptCode}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
