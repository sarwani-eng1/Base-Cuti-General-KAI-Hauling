import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { Karyawan, PengajuanCuti, Pengaturan, RiwayatCuti } from '../types/cuti';
import { formatIDDate } from '../lib/dateUtils';
import { evaluasiJatuhTempoKaryawan } from '../lib/kalkulasi';

interface Props {
  karyawanList: Karyawan[];
  riwayatList: RiwayatCuti[];
  pengajuanList: PengajuanCuti[];
  pengaturan: Pengaturan;
  selectedNik: string;
  onSelectNik: (nik: string) => void;
  onSelectPengajuan: (item: PengajuanCuti) => void;
}

export function ProfilKaryawanView({
  karyawanList,
  riwayatList,
  pengajuanList,
  pengaturan,
  selectedNik,
  onSelectNik,
  onSelectPengajuan,
}: Props) {
  const [search, setSearch] = useState('');

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return karyawanList.slice(0, 60);
    return karyawanList
      .filter((k) => `${k.nik} ${k.name} ${k.department}`.toLowerCase().includes(q))
      .slice(0, 60);
  }, [karyawanList, search]);

  const activeKaryawan = useMemo(
    () =>
      karyawanList.find((k) => k.nik === selectedNik) ||
      karyawanList[0] ||
      null,
    [karyawanList, selectedNik]
  );

  const riwayat = useMemo(() => {
    if (!activeKaryawan) return [];
    return riwayatList
      .filter((r) => r.nik.trim().toLowerCase() === activeKaryawan.nik.trim().toLowerCase())
      .sort((a, b) => (a.leaveDate < b.leaveDate ? 1 : -1));
  }, [riwayatList, activeKaryawan]);

  const pengajuan = useMemo(() => {
    if (!activeKaryawan) return [];
    return pengajuanList.filter(
      (p) => p.nik.trim().toLowerCase() === activeKaryawan.nik.trim().toLowerCase()
    );
  }, [pengajuanList, activeKaryawan]);

  const evalData = useMemo(() => {
    if (!activeKaryawan) return null;
    return evaluasiJatuhTempoKaryawan(activeKaryawan, riwayat, pengaturan);
  }, [activeKaryawan, riwayat, pengaturan]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Profil Karyawan
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Lihat on site terakhir, hari kerja aktif, masa kerja, sisa cuti tahunan, dan seluruh riwayat cuti per NIK.
        </p>
      </div>

      {karyawanList.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-slate-800">Data karyawan belum tersedia</p>
          <p className="text-xs text-slate-500 mt-1">
            Silakan unggah file data_karyawan.xlsx pada halaman Impor Data terlebih dahulu.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Daftar Karyawan */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-200">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari NIK atau nama..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="max-h-[540px] overflow-y-auto thin-scroll divide-y divide-slate-100">
              {filteredList.map((k) => {
                const isActive = activeKaryawan?.nik === k.nik;
                return (
                  <button
                    key={k.nik}
                    type="button"
                    onClick={() => onSelectNik(k.nik)}
                    className={`w-full text-left px-4 py-3 transition-colors ${
                      isActive ? 'bg-karunia-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className={`text-sm font-medium ${isActive ? 'text-karunia-800' : 'text-slate-900'}`}>
                      {k.name}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">
                      <span className="font-mono">{k.nik}</span> · {k.department} · {k.level}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Detail Profil */}
          {activeKaryawan && evalData && (
            <div className="lg:col-span-8 space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-4 border-b border-slate-200">
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-900">
                      {activeKaryawan.name}
                    </h2>
                    <p className="text-sm text-slate-600 mt-0.5">
                      <span className="font-mono">{activeKaryawan.nik}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{activeKaryawan.jobTitle || '-'}</span>
                    </p>
                  </div>
                  <div className="text-xs text-slate-600 sm:text-right">
                    <div className="font-semibold text-slate-900">{activeKaryawan.department}</div>
                    <div>{activeKaryawan.section || '-'} · {activeKaryawan.level} ({activeKaryawan.golongan || '-'})</div>
                  </div>
                </div>

                {/* Metrik terhitung */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <div className="text-xs text-slate-500">On Site Terakhir</div>
                    <div className="font-mono text-sm font-semibold text-slate-900 mt-0.5">
                      {formatIDDate(evalData.kalkulasi.onSiteTerakhir)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {evalData.kalkulasi.sumberOnSite === 'doh' ? 'Dari DOH' : 'Riwayat APPROVED'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Hari Kerja Aktif</div>
                    <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-0.5">
                      {evalData.kalkulasi.hariKerjaAktif} hari
                    </div>
                    <div className="text-[11px] text-slate-500">Siklus {evalData.kalkulasi.siklusHari} hr</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Sisa Cuti Tahunan</div>
                    <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 mt-0.5">
                      {evalData.kalkulasi.sisaTahunanSebelum} hari
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Terpakai {evalData.kalkulasi.terpakaiTahunanBerjalan} / {evalData.kalkulasi.hakTahunanAktif}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Masa Kerja</div>
                    <div className="font-mono text-sm font-semibold text-slate-900 mt-0.5">
                      {evalData.kalkulasi.masaKerja.label}
                    </div>
                    <div className="text-[11px] text-slate-500">DOH {formatIDDate(activeKaryawan.doh)}</div>
                  </div>
                </div>

                {/* Biodata & Kontak Darurat */}
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100 text-xs">
                  <div>
                    <dt className="text-slate-500">POH</dt>
                    <dd className="text-slate-900 font-medium mt-0.5">{activeKaryawan.poh || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Area</dt>
                    <dd className="text-slate-900 font-medium mt-0.5">{activeKaryawan.area || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">No. Telepon</dt>
                    <dd className="font-mono text-slate-900 font-medium mt-0.5">{activeKaryawan.phone || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Emergency 1</dt>
                    <dd className="text-slate-900 font-medium mt-0.5">
                      {[activeKaryawan.emergencyNama1, activeKaryawan.emergencyTelepon1].filter(Boolean).join(' - ') || '-'}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Pengajuan Baru */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">Pengajuan Baru (Website / Google Form)</h3>
                  <span className="font-mono text-xs text-slate-500">{pengajuan.length} data</span>
                </div>
                <div className="overflow-x-auto thin-scroll">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="py-2.5 px-4">No. Surat</th>
                        <th className="py-2.5 px-4">Mulai Cuti</th>
                        <th className="py-2.5 px-4">Aktif Kembali</th>
                        <th className="py-2.5 px-4 text-right">Total</th>
                        <th className="py-2.5 px-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pengajuan.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 px-4 text-center text-slate-500">
                            Belum ada pengajuan baru untuk karyawan ini.
                          </td>
                        </tr>
                      ) : (
                        pengajuan.map((p) => (
                          <tr
                            key={p.id}
                            onClick={() => onSelectPengajuan(p)}
                            className="hover:bg-slate-50 cursor-pointer"
                          >
                            <td className="py-2.5 px-4 font-mono">{p.nomorSurat || '-'}</td>
                            <td className="py-2.5 px-4 font-mono">{formatIDDate(p.tanggalMulaiCuti)}</td>
                            <td className="py-2.5 px-4 font-mono">{formatIDDate(p.tanggalAktif)}</td>
                            <td className="py-2.5 px-4 text-right font-mono">{p.totalHari} hr</td>
                            <td className="py-2.5 px-4 font-semibold">{p.status}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Riwayat Cuti Excel */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">Riwayat Cuti (Impor Excel)</h3>
                  <span className="font-mono text-xs text-slate-500">{riwayat.length} data</span>
                </div>
                <div className="overflow-x-auto thin-scroll">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="py-2.5 px-4">Request Date</th>
                        <th className="py-2.5 px-4">Leave Date</th>
                        <th className="py-2.5 px-4">On Job</th>
                        <th className="py-2.5 px-4 text-right">Durasi</th>
                        <th className="py-2.5 px-4 text-right">Tahunan</th>
                        <th className="py-2.5 px-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {riwayat.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 px-4 text-center text-slate-500">
                            Belum ada riwayat cuti impor Excel. On Site Terakhir memakai DOH.
                          </td>
                        </tr>
                      ) : (
                        riwayat.map((r) => (
                          <tr key={r.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-4 font-mono">{formatIDDate(r.requestDate)}</td>
                            <td className="py-2.5 px-4 font-mono">{formatIDDate(r.leaveDate)}</td>
                            <td className="py-2.5 px-4 font-mono">{formatIDDate(r.onJob)}</td>
                            <td className="py-2.5 px-4 text-right font-mono">{r.durasi} hr</td>
                            <td className="py-2.5 px-4 text-right font-mono">{r.cutiTahunan} hr</td>
                            <td
                              className={`py-2.5 px-4 font-semibold ${
                                r.status === 'APPROVED'
                                  ? 'text-emerald-700'
                                  : r.status === 'WAITING'
                                    ? 'text-amber-700'
                                    : 'text-slate-500'
                              }`}
                            >
                              {r.rawStatus || r.status}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
