import { FIREBASE_CONFIG } from './firebase';

/** Menghasilkan skrip Google Apps Script onFormSubmit yang mengirim langsung ke Firestore REST API */
export function buildGoogleFormAppsScript(): string {
  const projectId = FIREBASE_CONFIG.projectId;
  const databaseId = FIREBASE_CONFIG.firestoreDatabaseId;

  return `/**
 * PENGHUBUNG GOOGLE FORM -> FIRESTORE REST API
 * PT. Karunia Armada Indonesia (Site IPR-SYR / IP-Hauling)
 *
 * Cara kerja:
 * - Hanya PENGIRIM DATA ke Firestore (bukan database Google Sheets).
 * - Menggunakan OAuth akun Google admin yang sudah terdaftar di website.
 * - Jika gagal terkirim, payload dicatat di PropertiesService dan bisa
 *   dikirim ulang dengan menjalankan fungsi kirimUlangGagal().
 */

const PROJECT_ID = '${projectId}';
const DATABASE_ID = '${databaseId}';
const BASE_URL = 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID +
  '/databases/' + DATABASE_ID + '/documents';

function toFirestoreValue(v) {
  if (v === null || v === undefined) return { stringValue: '' };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number' && !isNaN(v)) return { doubleValue: v };
  if (Array.isArray(v)) {
    return { arrayValue: { values: v.map(toFirestoreValue) } };
  }
  if (typeof v === 'object') {
    const fields = {};
    Object.keys(v).forEach(function (k) { fields[k] = toFirestoreValue(v[k]); });
    return { mapValue: { fields: fields } };
  }
  return { stringValue: String(v).trim() };
}

function parseDateID(raw) {
  if (!raw) return '';
  const s = String(raw).trim();
  if (/^\\d{4}-\\d{2}-\\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\\d{1,2})[\\/-](\\d{1,2})[\\/-](\\d{4})/);
  if (!m) return s;
  return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
}

function getVal(named, keys) {
  for (var i = 0; i < keys.length; i++) {
    if (named[keys[i]] && named[keys[i]].length > 0 && String(named[keys[i]][0]).trim() !== '') {
      return named[keys[i]][0];
    }
  }
  return '';
}

function onFormSubmit(e) {
  const named = e && e.namedValues ? e.namedValues : {};
  const responseId = (e && e.response && e.response.getId)
    ? e.response.getId()
    : 'gf_' + new Date().getTime();

  const jenisRaw = getVal(named, ['Jenis Cuti', 'Jenis cuti']);
  const jenisCuti = String(jenisRaw || 'Periodik')
    .split(',')
    .map(function (s) { return s.trim(); })
    .filter(Boolean);

  const hariPeriodik = Number(getVal(named, ['Jumlah Hari Periodik', 'Hari Periodik']) || 0);
  const hariTahunan = Number(getVal(named, ['Jumlah Hari Tahunan', 'Hari Tahunan']) || 0);
  const hariIjinMelahirkan = Number(getVal(named, ['Jumlah Hari Ijin Istri Melahirkan', 'Hari Melahirkan']) || 0);
  const hariPerjalanan = Number(getVal(named, ['Hari Perjalanan']) || 2);
  const totalHari = hariPeriodik + hariTahunan + hariIjinMelahirkan + hariPerjalanan;

  const today = Utilities.formatDate(new Date(), 'Asia/Makassar', 'yyyy-MM-dd');
  const nowIso = new Date().toISOString();

  const docData = {
    nik: String(getVal(named, ['NIK', 'NIK Karyawan'])).trim(),
    nikPengganti: String(getVal(named, ['NIK Pengganti'])).trim(),
    tanggalPengajuan: today,
    status: 'MENUNGGU',
    sumber: 'google_form',
    nomorSurat: '',
    urutanNomor: 0,
    tahunNomor: Number(today.slice(0, 4)),
    jenisCuti: jenisCuti.length > 0 ? jenisCuti : ['Periodik'],
    tanggalMulaiCuti: parseDateID(getVal(named, ['Tanggal Mulai Cuti', 'Mulai Cuti'])),
    hariPeriodik: hariPeriodik,
    hariTahunan: hariTahunan,
    hariIjinMelahirkan: hariIjinMelahirkan,
    hariPerjalanan: hariPerjalanan,
    totalHari: totalHari,
    alasanPerubahan: getVal(named, ['Alasan Maju/Mundur', 'Alasan Perubahan']),
    lokasiTujuan: getVal(named, ['Lokasi Tujuan Cuti', 'Lokasi Tujuan']),
    transportasi: getVal(named, ['Transportasi']),
    fasilitasRumah: getVal(named, ['Fasilitas Rumah']) === 'Ya' ? 'Ya' : 'Tidak',
    tanggalPemesananTiket: parseDateID(getVal(named, ['Tanggal Pemesanan Tiket'])),
    tanggalBerangkat: parseDateID(getVal(named, ['Tanggal Berangkat'])),
    jurusan: getVal(named, ['Jurusan', 'Rute']),
    alamatSaatCuti: getVal(named, ['Alamat Saat Cuti', 'Alamat']),
    telpSaatCuti: getVal(named, ['No Telp Saat Cuti', 'No. Telp']),
    kepentingan: getVal(named, ['Kepentingan']),
    jenisTiket: getVal(named, ['Jenis Pengajuan Tiket', 'Jenis Tiket']) || 'Sesuai POH',
    ruteTiket: getVal(named, ['OW atau VV', 'Rute Tiket']) || 'VV',
    plafonTiket: getVal(named, ['Plafon Tiket', 'Plafon']),
    saranaBerangkat: {
      travelTanggal: parseDateID(getVal(named, ['Travel Berangkat Tanggal'])),
      travelPukul: getVal(named, ['Travel Berangkat Pukul']),
      travelDari: getVal(named, ['Travel Berangkat Dari']),
      travelTujuan: getVal(named, ['Travel Berangkat Tujuan']),
      pesawatTanggal: parseDateID(getVal(named, ['Pesawat Berangkat Tanggal'])),
      pesawatPukul: getVal(named, ['Pesawat Berangkat Pukul']),
      pesawatDari: getVal(named, ['Pesawat Berangkat Dari']),
      pesawatTujuan: getVal(named, ['Pesawat Berangkat Tujuan']),
    },
    saranaKembali: {
      travelTanggal: parseDateID(getVal(named, ['Travel Kembali Tanggal'])),
      travelPukul: getVal(named, ['Travel Kembali Pukul']),
      travelDari: getVal(named, ['Travel Kembali Dari']),
      travelTujuan: getVal(named, ['Travel Kembali Tujuan']),
      pesawatTanggal: parseDateID(getVal(named, ['Pesawat Kembali Tanggal'])),
      pesawatPukul: getVal(named, ['Pesawat Kembali Pukul']),
      pesawatDari: getVal(named, ['Pesawat Kembali Dari']),
      pesawatTujuan: getVal(named, ['Pesawat Kembali Tujuan']),
    },
    googleFormResponseId: responseId,
    catatanAdmin: '',
    disetujuiOleh: '',
    disetujuiPada: '',
  };

  kirimKeFirestore('pengajuanCuti', 'gf_' + responseId, docData, nowIso);
}

function kirimKeFirestore(collectionName, docId, dataObj, nowIso) {
  const fields = {};
  Object.keys(dataObj).forEach(function (k) { fields[k] = toFirestoreValue(dataObj[k]); });
  fields.createdAt = { timestampValue: nowIso };
  fields.updatedAt = { timestampValue: nowIso };

  const url = BASE_URL + '/' + collectionName + '?documentId=' + encodeURIComponent(docId);
  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: JSON.stringify({ fields: fields }),
  });

  if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) {
    simpanAntreanGagal(docId, dataObj, res.getContentText());
    Logger.log('GAGAL kirim ' + docId + ': ' + res.getContentText());
    return false;
  }
  return true;
}

function simpanAntreanGagal(docId, payload, errorMsg) {
  const props = PropertiesService.getScriptProperties();
  const list = JSON.parse(props.getProperty('GAGAL_QUEUE') || '[]');
  list.push({ docId: docId, payload: payload, errorMsg: String(errorMsg).slice(0, 400), time: new Date().toISOString() });
  props.setProperty('GAGAL_QUEUE', JSON.stringify(list.slice(-50)));

  // Coba catat juga ke koleksi logPengirimanForm
  try {
    const logUrl = BASE_URL + '/logPengirimanForm?documentId=log_' + encodeURIComponent(docId);
    const nowIso = new Date().toISOString();
    UrlFetchApp.fetch(logUrl, {
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      payload: JSON.stringify({
        fields: {
          responseId: toFirestoreValue(docId),
          nik: toFirestoreValue(payload.nik || ''),
          statusKirim: toFirestoreValue('GAGAL'),
          pesanError: toFirestoreValue(String(errorMsg).slice(0, 400)),
          jumlahCoba: { doubleValue: 1 },
          payload: toFirestoreValue(payload),
          createdAt: { timestampValue: nowIso },
          updatedAt: { timestampValue: nowIso },
        },
      }),
    });
  } catch (err) {
    Logger.log('Tidak bisa tulis logPengirimanForm: ' + err);
  }
}

function kirimUlangGagal() {
  const props = PropertiesService.getScriptProperties();
  const list = JSON.parse(props.getProperty('GAGAL_QUEUE') || '[]');
  const sisa = [];
  list.forEach(function (item) {
    const ok = kirimKeFirestore('pengajuanCuti', item.docId, item.payload, item.time || new Date().toISOString());
    if (!ok) sisa.push(item);
  });
  props.setProperty('GAGAL_QUEUE', JSON.stringify(sisa));
  Logger.log('Kirim ulang selesai. Sisa gagal: ' + sisa.length);
}
`;
}
