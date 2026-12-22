# Spesifikasi Keamanan Firestore — Portal Cuti PT. Karunia Armada Indonesia

## 1. Invarian Data
1. Seluruh koleksi berisi data karyawan, riwayat cuti, pengajuan cuti, penomoran surat, pengaturan internal, dan log pengiriman hanya dapat dibaca/diubah oleh **email admin terdaftar** dengan `email_verified == true`.
2. Satu-satunya dokumen yang boleh dibaca publik tanpa login adalah `/publicConfig/portal` (hanya berisi nama site, jobsite, dan URL Google Form — tanpa PII).
3. Dokumen `karyawan` **tidak boleh** memuat shadow field seperti KTP, KK, NPWP, nomor rekening, BPJS, agama, atau alamat rumah (ditegakkan via `hasOnly`).
4. Dokumen `counters/{tahun}` hanya dapat dinaikkan nilainya (atau diubah admin) melalui transaksi agar nomor surat tidak pernah bentrok/mundur secara tidak sengaja.
5. `createdAt` tidak dapat diubah setelah dokumen dibuat; semua timestamp sistem dibandingkan dengan `request.time`.

## 2. Dirty Dozen Payloads (Harus PERMISSION_DENIED)
1. Pengguna anonim membaca `/karyawan`.
2. Pengguna login biasa (email bukan admin) membaca `/pengajuanCuti`.
3. Pengguna email admin palsu (`email_verified == false`) membaca `/karyawan`.
4. Admin mencoba menyisipkan field terlarang `ktp` atau `npwp` pada `/karyawan/{nik}` (Shadow Field Attack).
5. Admin mencoba membuat dokumen `/karyawan` dengan ID sepanjang 500 karakter (ID Poisoning).
6. Pengguna non-admin mencoba menambahkan email sendiri ke `/admins/{email}` (Privilege Escalation).
7. Pengguna non-admin mencoba mengubah `/publicConfig/portal` untuk mengganti tautan Google Form (Phishing).
8. Admin mencoba menyisipkan array `jenisCuti` berukuran > 10 elemen (Denial of Wallet).
9. Admin mencoba membuat `/pengajuanCuti` dengan `status: "DIHAPUS"` di luar enum yang diizinkan.
10. Pengguna non-admin mencoba mengakses `/logPengirimanForm`.
11. Pengguna mencoba `list` pada `/publicConfig` (hanya `get` pada dokumen `portal` yang diizinkan).
12. Pengguna mencoba membuat dokumen di koleksi acak `/secretData/1` (tertangkap default deny catch-all).
