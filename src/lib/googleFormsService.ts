import type { JenisCutiItem, JenisTiket, RuteTiket } from '../types/cuti';
import { todayISO } from './dateUtils';
import type { CreatePengajuanInput } from './firestoreService';

export class GoogleFormsAuthError extends Error {
  constructor(message = 'Sesi izin Google Forms berakhir. Silakan izinkan ulang.') {
    super(message);
    this.name = 'GoogleFormsAuthError';
  }
}

export interface CreatedGoogleFormResult {
  formId: string;
  responderUri: string;
  editUrl: string;
  title: string;
}

interface GoogleFormItemResponse {
  questionId?: string;
  textAnswers?: { answers?: { value?: string }[] };
}

interface GoogleFormResponse {
  responseId?: string;
  createTime?: string;
  lastSubmittedTime?: string;
  answers?: Record<string, GoogleFormItemResponse>;
}

interface GoogleFormDefinition {
  formId?: string;
  responderUri?: string;
  info?: { title?: string };
  items?: {
    title?: string;
    questionItem?: {
      question?: { questionId?: string };
    };
  }[];
}

export function extractGoogleFormId(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  // URL editor: https://docs.google.com/forms/d/{FORM_ID}/edit
  const match = s.match(/\/forms\/d\/(?!e\/)([a-zA-Z0-9_-]{15,})/);
  if (match) return match[1];
  // Jika pengguna menempelkan ID form langsung
  if (/^[a-zA-Z0-9_-]{15,120}$/.test(s)) return s;
  return null;
}

interface FormQuestionSpec {
  title: string;
  description?: string;
  required?: boolean;
  kind: 'text' | 'paragraph' | 'date' | 'checkbox' | 'radio';
  options?: string[];
}

const LEAVE_FORM_QUESTIONS: FormQuestionSpec[] = [
  {
    title: 'NIK Karyawan',
    description: 'Masukkan NIK resmi Anda. Nama, jabatan, POH, alamat, dan nomor telepon akan ditarik otomatis oleh sistem.',
    required: true,
    kind: 'text',
  },
  {
    title: 'NIK Pengganti',
    description: 'Wajib diisi untuk serah terima pekerjaan selama cuti (jika ada).',
    kind: 'text',
  },
  {
    title: 'Jenis Cuti',
    description: 'Boleh pilih lebih dari satu jika digabung.',
    required: true,
    kind: 'checkbox',
    options: ['Periodik', 'Tahunan', 'Ijin Istri Melahirkan'],
  },
  {
    title: 'Tanggal Mulai Cuti',
    required: true,
    kind: 'date',
  },
  {
    title: 'Jumlah Hari Periodik',
    description: 'Contoh: 14 (isi 0 jika tidak mengambil cuti periodik).',
    kind: 'text',
  },
  {
    title: 'Jumlah Hari Tahunan',
    description: 'Contoh: 0 atau 4 (isi 0 jika tidak mengambil cuti tahunan).',
    kind: 'text',
  },
  {
    title: 'Jumlah Hari Ijin Istri Melahirkan',
    description: 'Isi 0 jika tidak mengambil.',
    kind: 'text',
  },
  {
    title: 'Hari Perjalanan',
    description: 'Standar 2 hari perjalanan (isi 0 jika tidak ada).',
    kind: 'text',
  },
  {
    title: 'Alasan Maju/Mundur',
    description: 'Wajib diisi apabila tanggal mulai cuti maju atau mundur dari jatuh tempo.',
    kind: 'paragraph',
  },
  {
    title: 'Lokasi Tujuan Cuti',
    description: 'Kosongkan jika sama dengan POH karyawan.',
    kind: 'text',
  },
  {
    title: 'Transportasi',
    required: true,
    kind: 'radio',
    options: ['Travel Only', 'Travel + Pesawat'],
  },
  {
    title: 'Fasilitas Rumah',
    kind: 'radio',
    options: ['Tidak', 'Ya'],
  },
  {
    title: 'Alamat Saat Cuti',
    description: 'Kosongkan jika sama dengan alamat pada data karyawan.',
    kind: 'paragraph',
  },
  {
    title: 'No Telp Saat Cuti',
    description: 'Kosongkan jika sama dengan nomor HP pada data karyawan.',
    kind: 'text',
  },
  {
    title: 'Jenis Pengajuan Tiket',
    kind: 'radio',
    options: ['Sesuai POH', 'Tidak Sesuai POH', 'Pinjaman'],
  },
  {
    title: 'OW atau VV',
    kind: 'radio',
    options: ['VV', 'OW'],
  },
  {
    title: 'Jurusan',
    description: 'Contoh rute pesawat: BPN - SUB (kosongkan jika Travel Only).',
    kind: 'text',
  },
  {
    title: 'Plafon Tiket',
    description: 'Opsional (khusus tiket pesawat / pinjaman).',
    kind: 'text',
  },
  {
    title: 'Tanggal Pemesanan Tiket',
    description: 'Kosongkan jika Travel Only.',
    kind: 'date',
  },
  {
    title: 'Tanggal Berangkat',
    description: 'Kosongkan jika sama dengan Tanggal Mulai Cuti.',
    kind: 'date',
  },
  {
    title: 'Travel Berangkat Tanggal',
    description: 'Kosongkan jika otomatis mengikuti tanggal mulai cuti.',
    kind: 'date',
  },
  {
    title: 'Travel Berangkat Pukul',
    description: 'Contoh: 06:30',
    kind: 'text',
  },
  {
    title: 'Travel Berangkat Dari',
    description: 'Contoh: Muara Pahu / Site',
    kind: 'text',
  },
  {
    title: 'Travel Berangkat Tujuan',
    description: 'Kosongkan jika sesuai POH.',
    kind: 'text',
  },
  {
    title: 'Pesawat Berangkat Tanggal',
    description: 'Isi hanya jika memilih Travel + Pesawat.',
    kind: 'date',
  },
  {
    title: 'Pesawat Berangkat Pukul',
    kind: 'text',
  },
  {
    title: 'Pesawat Berangkat Dari',
    kind: 'text',
  },
  {
    title: 'Pesawat Berangkat Tujuan',
    kind: 'text',
  },
  {
    title: 'Travel Kembali Tanggal',
    description: 'Kosongkan jika otomatis sesuai tanggal aktif kembali.',
    kind: 'date',
  },
  {
    title: 'Travel Kembali Pukul',
    description: 'Contoh: 06:30',
    kind: 'text',
  },
  {
    title: 'Travel Kembali Dari',
    kind: 'text',
  },
  {
    title: 'Travel Kembali Tujuan',
    kind: 'text',
  },
  {
    title: 'Pesawat Kembali Tanggal',
    description: 'Isi hanya jika memilih Travel + Pesawat.',
    kind: 'date',
  },
  {
    title: 'Pesawat Kembali Pukul',
    kind: 'text',
  },
  {
    title: 'Pesawat Kembali Dari',
    kind: 'text',
  },
  {
    title: 'Pesawat Kembali Tujuan',
    kind: 'text',
  },
];

function buildCreateItemRequest(spec: FormQuestionSpec, index: number) {
  let question: Record<string, unknown>;
  if (spec.kind === 'date') {
    question = {
      required: Boolean(spec.required),
      dateQuestion: { includeTime: false, includeYear: true },
    };
  } else if (spec.kind === 'checkbox') {
    question = {
      required: Boolean(spec.required),
      choiceQuestion: {
        type: 'CHECKBOX',
        options: (spec.options || []).map((value) => ({ value })),
      },
    };
  } else if (spec.kind === 'radio') {
    question = {
      required: Boolean(spec.required),
      choiceQuestion: {
        type: 'RADIO',
        options: (spec.options || []).map((value) => ({ value })),
      },
    };
  } else {
    question = {
      required: Boolean(spec.required),
      textQuestion: { paragraph: spec.kind === 'paragraph' },
    };
  }

  return {
    createItem: {
      item: {
        title: spec.title,
        ...(spec.description ? { description: spec.description } : {}),
        questionItem: { question },
      },
      location: { index },
    },
  };
}

async function parseFormsError(res: Response, fallback: string): Promise<Error> {
  if (res.status === 401) {
    return new GoogleFormsAuthError();
  }
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    if (body?.error?.message) {
      return new Error(`Google Forms API (${res.status}): ${body.error.message}`);
    }
  } catch {
    // abaikan error parse
  }
  return new Error(`${fallback} (HTTP ${res.status}).`);
}

/**
 * Membuat Google Form pengajuan cuti lengkap di akun Google admin dan
 * mengembalikan responderUri untuk langsung dihubungkan ke tombol "Isi Form Cuti".
 */
export async function createLeaveGoogleForm(
  accessToken: string,
  siteName: string,
  jobsite: string
): Promise<CreatedGoogleFormResult> {
  const title = `Form Pengajuan Cuti — PT. Karunia Armada Indonesia (${siteName} / ${jobsite})`;

  // 1. Buat formulir kosong terlebih dahulu (sesuai spesifikasi Google Forms API v1)
  const createRes = await fetch('https://forms.googleapis.com/v1/forms', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      info: {
        title,
        documentTitle: `Form Cuti KAI ${siteName}`,
      },
    }),
  });

  if (!createRes.ok) {
    throw await parseFormsError(createRes, 'Gagal membuat Google Form baru');
  }

  const created = (await createRes.json()) as GoogleFormDefinition;
  const formId = created.formId?.trim();
  if (!formId) {
    throw new Error('Google Forms tidak mengembalikan ID formulir.');
  }

  const safeFormId = encodeURIComponent(formId);

  // 2. Tambahkan deskripsi & seluruh pertanyaan cuti melalui batchUpdate
  const description = [
    `Formulir resmi pengajuan cuti karyawan PT. Karunia Armada Indonesia (Site ${siteName} / Jobsite ${jobsite}).`,
    'Masukkan NIK sesuai data karyawan — nama, jabatan, POH, alamat, dan nomor telepon akan ditarik otomatis oleh sistem HC.',
    'Pengajuan yang masuk akan berstatus Menunggu Persetujuan di menu Data Cuti.',
    'Khusus kategori jabatan Dept Head, alur persetujuan adalah: Deputy Project Manager, Dept Head HC & GSF, dan Project Manager.',
  ].join('\n');

  const requests: Record<string, unknown>[] = [
    {
      updateFormInfo: {
        info: { description },
        updateMask: 'description',
      },
    },
    ...LEAVE_FORM_QUESTIONS.map((spec, idx) => buildCreateItemRequest(spec, idx)),
  ];

  const batchRes = await fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}:batchUpdate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ requests }),
  });

  if (!batchRes.ok) {
    throw await parseFormsError(batchRes, 'Formulir dibuat tetapi gagal menambahkan daftar pertanyaan');
  }

  const responderUri =
    created.responderUri?.trim() || `https://docs.google.com/forms/d/${safeFormId}/viewform`;
  const editUrl = `https://docs.google.com/forms/d/${safeFormId}/edit`;

  return { formId, responderUri, editUrl, title };
}

function normalizeDate(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m) {
    return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return '';
}

function parseIntSafe(raw: string, fallback = 0): number {
  const cleaned = raw.replace(/[^\d]/g, '');
  if (!cleaned) return fallback;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Mengambil seluruh respons dari Google Form terhubung lalu mengonversinya menjadi
 * input pengajuan cuti (status default MENUNGGU / Menunggu Persetujuan).
 */
export async function fetchGoogleFormSubmissions(
  accessToken: string,
  formId: string
): Promise<CreatePengajuanInput[]> {
  const safeFormId = encodeURIComponent(formId.trim());
  if (!safeFormId) {
    throw new Error('ID Google Form belum diatur.');
  }

  const headers = { Authorization: `Bearer ${accessToken}` };
  const [formRes, respRes] = await Promise.all([
    fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}`, { headers }),
    fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}/responses`, { headers }),
  ]);

  if (!formRes.ok) {
    throw await parseFormsError(formRes, 'Gagal membaca struktur Google Form');
  }
  if (!respRes.ok) {
    throw await parseFormsError(respRes, 'Gagal membaca jawaban Google Form');
  }

  const formDef = (await formRes.json()) as GoogleFormDefinition;
  const respJson = (await respRes.json()) as { responses?: GoogleFormResponse[] };

  const titleByQuestionId = new Map<string, string>();
  for (const item of formDef.items || []) {
    const qid = item.questionItem?.question?.questionId;
    const title = item.title?.trim();
    if (qid && title) {
      titleByQuestionId.set(qid, title.toLowerCase());
    }
  }

  const results: CreatePengajuanInput[] = [];
  for (const r of respJson.responses || []) {
    const responseId = r.responseId?.trim();
    if (!responseId || !r.answers) continue;

    const map = new Map<string, string[]>();
    for (const [qid, ans] of Object.entries(r.answers)) {
      const key = titleByQuestionId.get(qid);
      if (!key) continue;
      const vals = (ans.textAnswers?.answers || [])
        .map((a) => String(a.value || '').trim())
        .filter(Boolean);
      if (vals.length > 0) map.set(key, vals);
    }

    const getOne = (...candidates: string[]): string => {
      for (const c of candidates) {
        const vals = map.get(c.toLowerCase());
        if (vals && vals.length > 0) return vals[0];
      }
      return '';
    };

    const getAll = (...candidates: string[]): string[] => {
      for (const c of candidates) {
        const vals = map.get(c.toLowerCase());
        if (vals && vals.length > 0) return vals;
      }
      return [];
    };

    const nik = getOne('NIK Karyawan', 'NIK');
    if (!nik) continue;

    const jenisRaw = getAll('Jenis Cuti');
    const validJenis = new Set<JenisCutiItem>(['Periodik', 'Tahunan', 'Ijin Istri Melahirkan']);
    const jenisCuti: JenisCutiItem[] = jenisRaw
      .flatMap((v) => v.split(','))
      .map((s) => s.trim())
      .filter((s): s is JenisCutiItem => validJenis.has(s as JenisCutiItem));

    const tglPengajuan =
      normalizeDate((r.lastSubmittedTime || r.createTime || '').slice(0, 10)) || todayISO();
    const tanggalMulaiCuti = normalizeDate(getOne('Tanggal Mulai Cuti', 'Mulai Cuti')) || tglPengajuan;

    const rawJenisTiket = getOne('Jenis Pengajuan Tiket', 'Jenis Tiket');
    const jenisTiket: JenisTiket =
      rawJenisTiket === 'Tidak Sesuai POH' || rawJenisTiket === 'Pinjaman'
        ? rawJenisTiket
        : 'Sesuai POH';
    const rawRute = getOne('OW atau VV', 'Rute Tiket').toUpperCase();
    const ruteTiket: RuteTiket = rawRute === 'OW' ? 'OW' : 'VV';
    const rawRumah = getOne('Fasilitas Rumah');

    const hariPeriodik = parseIntSafe(getOne('Jumlah Hari Periodik', 'Hari Periodik'), jenisCuti.includes('Periodik') || jenisCuti.length === 0 ? 14 : 0);
    const hariTahunan = parseIntSafe(getOne('Jumlah Hari Tahunan', 'Hari Tahunan'), 0);
    const hariIjinMelahirkan = parseIntSafe(getOne('Jumlah Hari Ijin Istri Melahirkan', 'Hari Melahirkan'), 0);
    const hariPerjalanan = parseIntSafe(getOne('Hari Perjalanan'), 2);

    results.push({
      nik,
      nikPengganti: getOne('NIK Pengganti'),
      tanggalPengajuan: tglPengajuan,
      jenisCuti: jenisCuti.length > 0 ? jenisCuti : ['Periodik'],
      tanggalMulaiCuti,
      hariPeriodik,
      hariTahunan,
      hariIjinMelahirkan,
      hariPerjalanan,
      alasanPerubahan: getOne('Alasan Maju/Mundur', 'Alasan Perubahan'),
      lokasiTujuan: getOne('Lokasi Tujuan Cuti', 'Lokasi Tujuan'),
      transportasi: getOne('Transportasi') || 'Travel Only',
      fasilitasRumah: rawRumah === 'Ya' ? 'Ya' : 'Tidak',
      alamatSaatCuti: getOne('Alamat Saat Cuti', 'Alamat'),
      telpSaatCuti: getOne('No Telp Saat Cuti', 'No. Telp'),
      kepentingan: getOne('Kepentingan') || `Cuti ${(jenisCuti.length > 0 ? jenisCuti : ['Periodik']).join(' + ')}`,
      tanggalPemesananTiket: normalizeDate(getOne('Tanggal Pemesanan Tiket')),
      tanggalBerangkat: normalizeDate(getOne('Tanggal Berangkat')) || tanggalMulaiCuti,
      jurusan: getOne('Jurusan', 'Rute'),
      jenisTiket,
      ruteTiket,
      plafonTiket: getOne('Plafon Tiket', 'Plafon'),
      saranaBerangkat: {
        travelTanggal: normalizeDate(getOne('Travel Berangkat Tanggal')) || tanggalMulaiCuti,
        travelPukul: getOne('Travel Berangkat Pukul'),
        travelDari: getOne('Travel Berangkat Dari'),
        travelTujuan: getOne('Travel Berangkat Tujuan'),
        pesawatTanggal: normalizeDate(getOne('Pesawat Berangkat Tanggal')),
        pesawatPukul: getOne('Pesawat Berangkat Pukul'),
        pesawatDari: getOne('Pesawat Berangkat Dari'),
        pesawatTujuan: getOne('Pesawat Berangkat Tujuan'),
      },
      saranaKembali: {
        travelTanggal: normalizeDate(getOne('Travel Kembali Tanggal')),
        travelPukul: getOne('Travel Kembali Pukul'),
        travelDari: getOne('Travel Kembali Dari'),
        travelTujuan: getOne('Travel Kembali Tujuan'),
        pesawatTanggal: normalizeDate(getOne('Pesawat Kembali Tanggal')),
        pesawatPukul: getOne('Pesawat Kembali Pukul'),
        pesawatDari: getOne('Pesawat Kembali Dari'),
        pesawatTujuan: getOne('Pesawat Kembali Tujuan'),
      },
      sumber: 'google_form',
      googleFormResponseId: responseId,
    });
  }

  return results;
}
