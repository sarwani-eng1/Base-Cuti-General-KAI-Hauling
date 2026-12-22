import { useMemo, useState } from 'react';
import {
  Check,
  Pencil,
  Plus,
  Search,
  Shield,
  ShieldOff,
  Trash2,
  X,
} from 'lucide-react';
import { BOOTSTRAP_ADMIN_EMAIL, type AdminUser } from '../types/cuti';
import { formatIDDate } from '../lib/dateUtils';

interface Props {
  isSuperAdmin: boolean;
  currentEmail: string;
  admins: AdminUser[];
  onAddAdmin: (email: string, nama: string, catatan: string) => Promise<void>;
  onUpdateAdmin: (email: string, nama: string, catatan: string, aktif: boolean) => Promise<void>;
  onRemoveAdmin: (email: string) => Promise<void>;
}

export function ManajemenAkunView({
  isSuperAdmin,
  currentEmail,
  admins,
  onAddAdmin,
  onUpdateAdmin,
  onRemoveAdmin,
}: Props) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AKTIF' | 'NONAKTIF'>('ALL');

  const [newEmail, setNewEmail] = useState('');
  const [newNama, setNewNama] = useState('');
  const [newCatatan, setNewCatatan] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editingEmail, setEditingEmail] = useState<string | null>(null);
  const [editNama, setEditNama] = useState('');
  const [editCatatan, setEditCatatan] = useState('');
  const [confirmDeleteEmail, setConfirmDeleteEmail] = useState<string | null>(null);
  const [busyEmail, setBusyEmail] = useState<string | null>(null);

  const counts = useMemo(() => {
    const aktif = admins.filter((a) => a.aktif).length;
    const nonaktif = admins.length - aktif;
    return { total: admins.length, aktif, nonaktif };
  }, [admins]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return admins.filter((a) => {
      if (statusFilter === 'AKTIF' && !a.aktif) return false;
      if (statusFilter === 'NONAKTIF' && a.aktif) return false;
      if (q) {
        const hay = `${a.email} ${a.nama} ${a.catatan || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [admins, search, statusFilter]);

  if (!isSuperAdmin) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Manajemen Akun
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Pengaturan daftar email yang diizinkan login ke sistem.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-xl space-y-3">
          <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700">
            <Shield className="w-5 h-5" />
          </div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Akses Khusus Superadmin
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Anda saat ini masuk sebagai <span className="font-mono text-slate-900">{currentEmail}</span> dengan
            peran <strong>Admin Terdaftar</strong>. Penambahan, penonaktifan, atau penghapusan akun hanya dapat
            dilakukan oleh Superadmin (<span className="font-mono text-slate-900">{BOOTSTRAP_ADMIN_EMAIL}</span>).
          </p>
        </div>
      </div>
    );
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const cleanEmail = newEmail.trim().toLowerCase();
    const emailPattern = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

    if (!emailPattern.test(cleanEmail)) {
      setFormError('Masukkan alamat email Google yang valid.');
      return;
    }
    if (cleanEmail === BOOTSTRAP_ADMIN_EMAIL) {
      setFormError('Email ini sudah terdaftar permanen sebagai Superadmin Utama.');
      return;
    }
    if (admins.some((a) => a.email.toLowerCase() === cleanEmail)) {
      setFormError('Email ini sudah ada di daftar akun.');
      return;
    }
    if (!newNama.trim()) {
      setFormError('Nama lengkap pengguna wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      await onAddAdmin(cleanEmail, newNama.trim(), newCatatan.trim());
      setNewEmail('');
      setNewNama('');
      setNewCatatan('');
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (a: AdminUser) => {
    setEditingEmail(a.email);
    setEditNama(a.nama);
    setEditCatatan(a.catatan || '');
    setConfirmDeleteEmail(null);
  };

  const saveEdit = async (a: AdminUser) => {
    if (!editNama.trim()) return;
    setBusyEmail(a.email);
    try {
      await onUpdateAdmin(a.email, editNama.trim(), editCatatan.trim(), a.aktif);
      setEditingEmail(null);
    } finally {
      setBusyEmail(null);
    }
  };

  const toggleStatus = async (a: AdminUser) => {
    setBusyEmail(a.email);
    try {
      await onUpdateAdmin(a.email, a.nama, a.catatan || '', !a.aktif);
    } finally {
      setBusyEmail(null);
    }
  };

  const handleDelete = async (email: string) => {
    setBusyEmail(email);
    try {
      await onRemoveAdmin(email);
      setConfirmDeleteEmail(null);
    } finally {
      setBusyEmail(null);
    }
  };

  const fieldCls =
    'w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-karunia-600/25 focus:border-karunia-600';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Manajemen Akun &amp; Akses Login
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Hanya <strong>Superadmin</strong> dan email berstatus <strong>Aktif</strong> di bawah ini yang dapat login ke sistem. Akun Google lain akan otomatis ditolak dan dikeluarkan.
        </p>
      </div>

      {/* Ringkasan */}
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-xs text-slate-500">Total Akun Terdaftar</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {counts.total}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Diizinkan Login (Aktif)</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 mt-1">
            {counts.aktif}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Dinonaktifkan</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-500 mt-1">
            {counts.nonaktif}
          </div>
        </div>
      </div>

      {/* Form Tambah Email Terdaftar */}
      <form
        onSubmit={handleCreate}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Daftarkan Email Baru
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Email yang ditambahkan akan langsung memiliki akses sebagai Admin Terdaftar setelah login dengan Google.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Alamat Email Google *
            </label>
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="nama.staff@gmail.com"
              className={`${fieldCls} font-mono text-xs`}
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Lengkap *
            </label>
            <input
              required
              value={newNama}
              onChange={(e) => setNewNama(e.target.value)}
              placeholder="Nama pengguna"
              className={fieldCls}
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Jabatan / Catatan
            </label>
            <input
              value={newCatatan}
              onChange={(e) => setNewCatatan(e.target.value)}
              placeholder="Contoh: Admin HC Site"
              className={fieldCls}
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-karunia-700 hover:bg-karunia-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Menyimpan...' : 'Tambah'}
            </button>
          </div>
        </div>

        {formError && <p className="text-xs font-medium text-red-700">{formError}</p>}
      </form>

      {/* Tabel Daftar Akun */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            {[
              { id: 'ALL', label: `Semua (${counts.total})` },
              { id: 'AKTIF', label: `Aktif (${counts.aktif})` },
              { id: 'NONAKTIF', label: `Nonaktif (${counts.nonaktif})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusFilter(t.id as typeof statusFilter)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === t.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari email atau nama..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="overflow-x-auto thin-scroll">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Akun Email</th>
                <th className="py-3 px-4">Peran</th>
                <th className="py-3 px-4">Status Akses</th>
                <th className="py-3 px-4">Didaftarkan</th>
                <th className="py-3 px-4 text-right">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filtered.map((a) => {
                const isRootSuper = a.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
                const isEditing = editingEmail === a.email;
                const isConfirmDelete = confirmDeleteEmail === a.email;
                const isBusy = busyEmail === a.email;

                return (
                  <tr key={a.email} className="hover:bg-slate-50">
                    <td className="py-3 px-4 align-top">
                      {isEditing ? (
                        <div className="space-y-1.5 max-w-xs">
                          <div className="font-mono text-xs text-slate-500">{a.email}</div>
                          <input
                            value={editNama}
                            onChange={(e) => setEditNama(e.target.value)}
                            placeholder="Nama lengkap"
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                          />
                          <input
                            value={editCatatan}
                            onChange={(e) => setEditCatatan(e.target.value)}
                            placeholder="Jabatan / catatan"
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                          />
                        </div>
                      ) : (
                        <div>
                          <div className="font-medium text-slate-900">{a.nama || 'Admin Terdaftar'}</div>
                          <div className="font-mono text-xs text-slate-600 mt-0.5">{a.email}</div>
                          {a.catatan && (
                            <div className="text-xs text-slate-500 mt-0.5">{a.catatan}</div>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top">
                      <span
                        className={`text-xs font-semibold ${
                          isRootSuper ? 'text-karunia-800' : 'text-slate-700'
                        }`}
                      >
                        {isRootSuper ? 'Superadmin' : 'Admin Terdaftar'}
                      </span>
                    </td>

                    <td className="py-3 px-4 align-top">
                      <span
                        className={`text-xs font-semibold ${
                          a.aktif ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {a.aktif ? 'Aktif (Boleh Login)' : 'Nonaktif (Diblokir)'}
                      </span>
                    </td>

                    <td className="py-3 px-4 align-top font-mono text-xs text-slate-600">
                      {isRootSuper
                        ? 'Permanen'
                        : a.createdAt
                          ? formatIDDate(a.createdAt.slice(0, 10))
                          : '-'}
                    </td>

                    <td className="py-3 px-4 align-top text-right">
                      {isRootSuper ? (
                        <span className="text-xs text-slate-400">Terkunci Permanen</span>
                      ) : isEditing ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void saveEdit(a)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Simpan
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingEmail(null)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap"
                          >
                            <X className="w-3.5 h-3.5" />
                            Batal
                          </button>
                        </div>
                      ) : isConfirmDelete ? (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-xs text-red-700 mr-1">Hapus akun?</span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(a.email)}
                            className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md whitespace-nowrap"
                          >
                            Ya, Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteEmail(null)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void toggleStatus(a)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border rounded-md whitespace-nowrap ${
                              a.aktif
                                ? 'text-amber-800 border-amber-300 bg-white hover:bg-amber-50'
                                : 'text-emerald-800 border-emerald-300 bg-white hover:bg-emerald-50'
                            }`}
                          >
                            {a.aktif ? (
                              <>
                                <ShieldOff className="w-3.5 h-3.5" />
                                Nonaktifkan
                              </>
                            ) : (
                              <>
                                <Shield className="w-3.5 h-3.5" />
                                Aktifkan
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(a)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-300 bg-white hover:bg-slate-100 rounded-md"
                            aria-label={`Edit ${a.email}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteEmail(a.email);
                              setEditingEmail(null);
                            }}
                            className="p-1.5 text-slate-500 hover:text-red-700 border border-slate-300 bg-white hover:bg-red-50 rounded-md"
                            aria-label={`Hapus ${a.email}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}

              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 px-4 text-center text-sm text-slate-500">
                    Tidak ada akun yang cocok dengan filter pencarian.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
