import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bell,
  CalendarClock,
  CalendarDays,
  FileSpreadsheet,
  Home,
  LayoutList,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  UserCircle2,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastContainer, type ToastKind, type ToastMessage } from './components/Toast';
import { BerandaView } from './components/BerandaView';
import { DataCutiView } from './components/DataCutiView';
import { NotifikasiView } from './components/NotifikasiView';
import { MonitoringCutiView } from './components/MonitoringCutiView';
import { RosterCutiView } from './components/RosterCutiView';
import { JatuhTempoView } from './components/JatuhTempoView';
import { ProfilKaryawanView } from './components/ProfilKaryawanView';
import { ImporDataView } from './components/ImporDataView';
import { ManajemenAkunView } from './components/ManajemenAkunView';
import { PengaturanView } from './components/PengaturanView';
import { PengajuanModal } from './components/PengajuanModal';
import { DetailPengajuanDrawer } from './components/DetailPengajuanDrawer';
import {
  createPengajuanCuti,
  deletePengajuan,
  fetchAdmins,
  fetchAllKaryawan,
  fetchAllPengajuan,
  fetchAllRiwayatCuti,
  fetchLogPengiriman,
  fetchPengaturan,
  fetchPublicConfig,
  publishDokumenKaryawan,
  removeAdminUser,
  retryLogPengiriman,
  savePengaturan,
  updateAktualOnsite,
  updatePengajuanCuti,
  updateStatusPengajuan,
  upsertAdminUser,
  type CreatePengajuanInput,
} from './lib/firestoreService';
import { DEFAULT_PENGATURAN } from './lib/pdfCoordinates';
import {
  createLeaveGoogleForm,
  extractGoogleFormId,
  fetchGoogleFormSubmissions,
  GoogleFormsAuthError,
} from './lib/googleFormsService';
import { buildNotifikasiList, findDuplicatesForPengajuan } from './lib/notifikasiUtils';
import type {
  AdminUser,
  Karyawan,
  LogPengirimanForm,
  NavRoute,
  PengajuanCuti,
  Pengaturan,
  PublicConfig,
  RiwayatCuti,
} from './types/cuti';

const NAV_ITEMS: { id: NavRoute; label: string; icon: typeof LayoutList }[] = [
  { id: 'data-cuti', label: 'Data Cuti', icon: LayoutList },
  { id: 'notifikasi', label: 'Notifikasi', icon: Bell },
  { id: 'monitoring-cuti', label: 'Monitoring Cuti', icon: Activity },
  { id: 'roster-cuti', label: 'Roster Cuti', icon: CalendarDays },
  { id: 'jatuh-tempo', label: 'Jatuh Tempo', icon: CalendarClock },
  { id: 'profil', label: 'Profil Karyawan', icon: UserCircle2 },
  { id: 'impor-data', label: 'Impor Data', icon: FileSpreadsheet },
  { id: 'manajemen-akun', label: 'Manajemen Akun', icon: ShieldCheck },
  { id: 'pengaturan', label: 'Pengaturan', icon: Settings },
];

function AppShell() {
  const {
    user,
    authReady,
    isAdmin,
    isSuperAdmin,
    checkingRole,
    authError,
    loginWithGoogle,
    ensureGoogleFormsToken,
    clearGoogleAccessToken,
    logout,
  } = useAuth();
  const [route, setRoute] = useState<NavRoute>('beranda');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [syncingGForm, setSyncingGForm] = useState(false);
  const [creatingGForm, setCreatingGForm] = useState(false);

  const [publicConfig, setPublicConfig] = useState<PublicConfig>({
    siteName: 'IPR-SYR',
    jobsite: 'IP-Hauling',
    linkGoogleForm: '',
  });
  const [pengaturan, setPengaturan] = useState<Pengaturan>(DEFAULT_PENGATURAN);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [karyawanList, setKaryawanList] = useState<Karyawan[]>([]);
  const [riwayatList, setRiwayatList] = useState<RiwayatCuti[]>([]);
  const [pengajuanList, setPengajuanList] = useState<PengajuanCuti[]>([]);
  const [logList, setLogList] = useState<LogPengirimanForm[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const [selectedNik, setSelectedNik] = useState('');
  const [selectedPengajuan, setSelectedPengajuan] = useState<PengajuanCuti | null>(null);
  const [editingPengajuan, setEditingPengajuan] = useState<PengajuanCuti | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((kind: ToastKind, text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, kind, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  // Muat konfigurasi publik non-PII untuk Beranda
  useEffect(() => {
    void fetchPublicConfig().then(setPublicConfig);
  }, []);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingData(true);
    try {
      const [cfg, adm, kar, rw, pg, lg] = await Promise.all([
        fetchPengaturan(),
        isSuperAdmin ? fetchAdmins() : Promise.resolve([]),
        fetchAllKaryawan(),
        fetchAllRiwayatCuti(),
        fetchAllPengajuan(),
        fetchLogPengiriman(),
      ]);
      setPengaturan(cfg);
      setPublicConfig({
        siteName: cfg.siteName,
        jobsite: cfg.jobsite,
        linkGoogleForm: cfg.linkGoogleForm,
      });
      setAdmins(adm);
      setKaryawanList(kar);
      setRiwayatList(rw);
      setPengajuanList(pg);
      setLogList(lg);
      if (!selectedNik && kar.length > 0) {
        setSelectedNik(kar[0].nik);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memuat data dari Firestore.');
    } finally {
      setLoadingData(false);
    }
  }, [isAdmin, isSuperAdmin, notify, selectedNik]);

  useEffect(() => {
    if (authReady && isAdmin) {
      void loadAdminData();
    }
  }, [authReady, isAdmin, loadAdminData]);

  // Jika pengguna keluar dari akun admin, kembali ke Beranda
  useEffect(() => {
    if (authReady && !isAdmin && route !== 'beranda') {
      setRoute('beranda');
    }
  }, [authReady, isAdmin, route]);

  const notifikasiSummary = useMemo(
    () => buildNotifikasiList(pengajuanList, riwayatList, karyawanList),
    [pengajuanList, riwayatList, karyawanList]
  );

  const handleCreatePengajuan = async (input: CreatePengajuanInput) => {
    const created = await createPengajuanCuti(input, pengaturan);
    const nextList = [created, ...pengajuanList];
    setPengajuanList(nextList);
    setRoute('data-cuti');
    setSelectedPengajuan(created);

    const byNik = new Map(karyawanList.map((k) => [k.nik.trim().toLowerCase(), k]));
    const dupes = findDuplicatesForPengajuan(created, nextList, riwayatList, byNik);
    const namaLabel = created.karyawanSnapshot?.name || created.nik;
    if (dupes.length > 0) {
      notify(
        'error',
        `Data ${namaLabel} masuk, tetapi terdeteksi DOUBLE DATA! Cek menu Notifikasi untuk menghapus pengajuan baru.`
      );
    } else {
      notify(
        'success',
        `Pengajuan ${namaLabel} masuk ke sistem, Notifikasi, Monitoring Cuti, dan Jatuh Tempo.`
      );
    }
  };

  const handleUpdatePengajuan = async (
    pengajuanId: string,
    input: CreatePengajuanInput,
    existing: PengajuanCuti
  ) => {
    const updated = await updatePengajuanCuti(pengajuanId, input, existing, pengaturan);
    setPengajuanList((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setSelectedPengajuan((prev) => (prev && prev.id === updated.id ? updated : prev));
    notify('success', `Perubahan pengajuan cuti ${updated.nik} berhasil disimpan.`);
  };

  const handleApprove = async (item: PengajuanCuti, note: string) => {
    const updated = await updateStatusPengajuan(
      item.id,
      'APPROVED',
      user?.email || '',
      note,
      pengaturan
    );
    setPengajuanList((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setSelectedPengajuan(updated);
    notify('success', `Disetujui. Nomor surat: ${updated.nomorSurat}`);
  };

  const handleReject = async (item: PengajuanCuti, note: string) => {
    const updated = await updateStatusPengajuan(
      item.id,
      'REJECTED',
      user?.email || '',
      note,
      pengaturan
    );
    setPengajuanList((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setSelectedPengajuan(updated);
    notify('info', `Pengajuan ${item.nik} di-cancel.`);
  };

  const handleSetPending = async (item: PengajuanCuti, note: string) => {
    const updated = await updateStatusPengajuan(
      item.id,
      'MENUNGGU',
      user?.email || '',
      note,
      pengaturan
    );
    setPengajuanList((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setSelectedPengajuan(updated);
    notify('info', `Status pengajuan ${item.nik} dikembalikan ke Menunggu Persetujuan.`);
  };

  const handleDelete = async (item: PengajuanCuti) => {
    await deletePengajuan(item.id);
    setPengajuanList((prev) => prev.filter((p) => p.id !== item.id));
    setSelectedPengajuan((prev) => (prev && prev.id === item.id ? null : prev));
    setEditingPengajuan((prev) => (prev && prev.id === item.id ? null : prev));
    notify('info', `Pengajuan ${item.nik} dihapus.`);
  };

  const handleSaveAktualOnsite = async (
    pengajuanId: string,
    aktualOnsite: string,
    catatanOnsite: string
  ) => {
    await updateAktualOnsite(pengajuanId, aktualOnsite, catatanOnsite);
    setPengajuanList((prev) =>
      prev.map((p) => (p.id === pengajuanId ? { ...p, aktualOnsite, catatanOnsite } : p))
    );
    setSelectedPengajuan((prev) =>
      prev && prev.id === pengajuanId ? { ...prev, aktualOnsite, catatanOnsite } : prev
    );
    notify(
      'success',
      aktualOnsite
        ? 'Tanggal aktual onsite berhasil disimpan.'
        : 'Tanggal aktual onsite dikosongkan.'
    );
  };

  const handlePublishDownload = async (item: PengajuanCuti): Promise<string> => {
    const kodeUnduh = await publishDokumenKaryawan(item, pengaturan);
    setPengajuanList((prev) =>
      prev.map((p) => (p.id === item.id ? { ...p, kodeUnduh } : p))
    );
    setSelectedPengajuan((prev) =>
      prev && prev.id === item.id ? { ...prev, kodeUnduh } : prev
    );
    return kodeUnduh;
  };

  const handleRetryLog = async (log: LogPengirimanForm) => {
    try {
      const created = await retryLogPengiriman(log, pengaturan);
      setPengajuanList((prev) => [created, ...prev]);
      setLogList((prev) =>
        prev.map((l) => (l.id === log.id ? { ...l, statusKirim: 'SELESAI', pesanError: '' } : l))
      );
      notify('success', `Kirim ulang berhasil untuk ${created.nik}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Kirim ulang gagal.');
    }
  };

  const handleSaveSettings = async (next: Pengaturan) => {
    await savePengaturan(next);
    setPengaturan(next);
    setPublicConfig({
      siteName: next.siteName,
      jobsite: next.jobsite,
      linkGoogleForm: next.linkGoogleForm,
    });
  };

  const handleCreateGoogleForm = async (): Promise<boolean> => {
    setCreatingGForm(true);
    try {
      let token = await ensureGoogleFormsToken();
      let created;
      try {
        created = await createLeaveGoogleForm(token, pengaturan.siteName, pengaturan.jobsite);
      } catch (err) {
        if (err instanceof GoogleFormsAuthError) {
          clearGoogleAccessToken();
          token = await ensureGoogleFormsToken(true);
          created = await createLeaveGoogleForm(token, pengaturan.siteName, pengaturan.jobsite);
        } else {
          throw err;
        }
      }
      const nextSettings: Pengaturan = {
        ...pengaturan,
        linkGoogleForm: created.responderUri,
        googleFormId: created.formId,
      };
      await handleSaveSettings(nextSettings);
      notify(
        'success',
        'Google Form pengajuan cuti berhasil dibuat dan langsung terhubung ke tombol Isi Form Cuti!'
      );
      return true;
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/popup-closed-by-user') return false;
      notify(
        'error',
        err instanceof Error ? err.message : 'Gagal membuat Google Form otomatis.'
      );
      return false;
    } finally {
      setCreatingGForm(false);
    }
  };

  const handleSyncGoogleFormResponses = async () => {
    const formId =
      pengaturan.googleFormId?.trim() || extractGoogleFormId(pengaturan.linkGoogleForm || '');
    if (!formId) {
      notify(
        'info',
        'Google Form belum terhubung. Buka menu Pengaturan → klik "Buat Google Form Otomatis" terlebih dahulu.'
      );
      return;
    }

    setSyncingGForm(true);
    try {
      let token = await ensureGoogleFormsToken();
      let submissions;
      try {
        submissions = await fetchGoogleFormSubmissions(token, formId);
      } catch (err) {
        if (err instanceof GoogleFormsAuthError) {
          clearGoogleAccessToken();
          token = await ensureGoogleFormsToken(true);
          submissions = await fetchGoogleFormSubmissions(token, formId);
        } else {
          throw err;
        }
      }

      const existingIds = new Set(
        pengajuanList
          .map((p) => p.googleFormResponseId?.trim())
          .filter((v): v is string => Boolean(v))
      );

      const fresh = submissions.filter(
        (s) => s.googleFormResponseId && !existingIds.has(s.googleFormResponseId)
      );

      if (fresh.length === 0) {
        notify(
          'info',
          `Tidak ada respons Google Form baru (${submissions.length} total sudah tersinkron).`
        );
        return;
      }

      const createdItems: PengajuanCuti[] = [];
      for (const input of fresh) {
        const created = await createPengajuanCuti(input, pengaturan);
        createdItems.push(created);
      }

      const nextList = [...createdItems, ...pengajuanList];
      setPengajuanList(nextList);

      const byNik = new Map(karyawanList.map((k) => [k.nik.trim().toLowerCase(), k]));
      const dupeFound = createdItems.some(
        (item) => findDuplicatesForPengajuan(item, nextList, riwayatList, byNik).length > 0
      );

      if (dupeFound) {
        notify(
          'error',
          `${createdItems.length} pengajuan baru masuk (Menunggu Persetujuan), tetapi ada DOUBLE DATA — cek menu Notifikasi.`
        );
      } else {
        notify(
          'success',
          `${createdItems.length} pengajuan baru dari Google Form berhasil masuk dengan status Menunggu Persetujuan.`
        );
      }
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/popup-closed-by-user') return;
      notify(
        'error',
        err instanceof Error ? err.message : 'Gagal menarik respons dari Google Form.'
      );
    } finally {
      setSyncingGForm(false);
    }
  };

  const handleAddAdmin = async (email: string, nama: string, catatan: string) => {
    await upsertAdminUser(email, nama, true, catatan, user?.email || '');
    setAdmins(await fetchAdmins());
    notify('success', `Email ${email} berhasil didaftarkan dan diizinkan login.`);
  };

  const handleUpdateAdmin = async (
    email: string,
    nama: string,
    catatan: string,
    aktif: boolean
  ) => {
    await upsertAdminUser(email, nama, aktif, catatan, user?.email || '');
    setAdmins(await fetchAdmins());
    notify(
      'success',
      aktif ? `Akun ${email} diperbarui / diaktifkan.` : `Akun ${email} dinonaktifkan (akses login diblokir).`
    );
  };

  const handleRemoveAdmin = async (email: string) => {
    await removeAdminUser(email);
    setAdmins(await fetchAdmins());
    notify('info', `Akun ${email} dihapus dari daftar login.`);
  };

  if (!authReady || checkingRole) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm text-slate-600">Memuat Portal Cuti PT. Karunia Armada Indonesia...</p>
      </div>
    );
  }

  // Halaman publik Beranda (atau kunci non-admin)
  if (route === 'beranda' || !isAdmin) {
    return (
      <>
        <BerandaView
          config={publicConfig}
          isAdmin={isAdmin}
          isSignedIn={Boolean(user)}
          authError={authError}
          onLoginAdmin={() => void loginWithGoogle()}
          onOpenAdmin={() => setRoute('data-cuti')}
          onNotify={notify}
        />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  const navigate = (target: NavRoute) => {
    setRoute(target);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64">
      <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
        <div>
          <div className="font-display font-bold text-sm text-slate-900 leading-tight">
            PT. KAI · Cuti
          </div>
          <div className="text-[11px] text-slate-500">
            {pengaturan.siteName} · {pengaturan.jobsite}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
          aria-label="Tutup menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                active
                  ? 'bg-karunia-50 text-karunia-800'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="flex-1 text-left">{item.label}</span>
              {item.id === 'notifikasi' && notifikasiSummary.doubleCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold font-mono tabular-nums rounded-full bg-red-600 text-white">
                  {notifikasiSummary.doubleCount}
                </span>
              )}
              {item.id === 'notifikasi' &&
                notifikasiSummary.doubleCount === 0 &&
                notifikasiSummary.masukCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-semibold font-mono tabular-nums rounded-full bg-karunia-100 text-karunia-800">
                    {notifikasiSummary.masukCount}
                  </span>
                )}
            </button>
          );
        })}

        <div className="pt-3 mt-3 border-t border-slate-200">
          <button
            type="button"
            onClick={() => navigate('beranda')}
            className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 rounded-lg whitespace-nowrap"
          >
            <Home className="w-4 h-4 shrink-0" />
            <span>Lihat Beranda</span>
          </button>
        </div>
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-900 truncate">
            {user?.displayName || (isSuperAdmin ? 'Superadmin' : 'Admin Terdaftar')}
          </div>
          <div className="text-[11px] font-semibold text-karunia-700">
            {isSuperAdmin ? 'Superadmin' : 'Admin Terdaftar'}
          </div>
          <div className="font-mono text-[11px] text-slate-500 truncate">{user?.email}</div>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
        >
          <LogOut className="w-3.5 h-3.5" />
          Keluar
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f4f7f5] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex bg-slate-950/40">
          <div className="h-full">{sidebarContent}</div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-white border-b border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 -ml-2 text-slate-700"
            aria-label="Buka menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display font-bold text-sm text-slate-900">
            PT. KAI · {NAV_ITEMS.find((n) => n.id === route)?.label}
          </span>
          <div className="w-9" />
        </header>

        <main className="flex-1 p-5 sm:p-8 max-w-7xl w-full mx-auto">
          {route === 'data-cuti' && (
            <DataCutiView
              pengajuanList={pengajuanList}
              riwayatList={riwayatList}
              logList={logList}
              pengaturan={pengaturan}
              loading={loadingData}
              onRefresh={() => void loadAdminData()}
              onSyncGoogleForm={() => void handleSyncGoogleFormResponses()}
              syncingGForm={syncingGForm}
              onOpenPengaturan={() => setRoute('pengaturan')}
              onOpenNewModal={() => {
                setEditingPengajuan(null);
                setShowNewModal(true);
              }}
              onSelectItem={setSelectedPengajuan}
              onEditItem={(item) => {
                setEditingPengajuan(item);
                setShowNewModal(true);
              }}
              onDeleteItem={handleDelete}
              onRetryLog={handleRetryLog}
              doubleAlertCount={notifikasiSummary.doubleCount}
              onOpenNotifikasi={() => setRoute('notifikasi')}
              onNotify={notify}
            />
          )}

          {route === 'notifikasi' && (
            <NotifikasiView
              karyawanList={karyawanList}
              pengajuanList={pengajuanList}
              riwayatList={riwayatList}
              onSelectPengajuan={setSelectedPengajuan}
              onDeletePengajuan={handleDelete}
              onOpenMonitoring={() => setRoute('monitoring-cuti')}
              onOpenJatuhTempo={() => setRoute('jatuh-tempo')}
              onNotify={notify}
            />
          )}

          {route === 'monitoring-cuti' && (
            <MonitoringCutiView
              karyawanList={karyawanList}
              pengajuanList={pengajuanList}
              riwayatList={riwayatList}
              pengaturan={pengaturan}
              onSaveAktualOnsite={handleSaveAktualOnsite}
              onSelectPengajuan={setSelectedPengajuan}
              onNotify={notify}
            />
          )}

          {route === 'roster-cuti' && (
            <RosterCutiView
              karyawanList={karyawanList}
              pengajuanList={pengajuanList}
              riwayatList={riwayatList}
              pengaturan={pengaturan}
              onSelectKaryawan={(nik) => {
                setSelectedNik(nik);
                setRoute('profil');
              }}
              onNotify={notify}
            />
          )}

          {route === 'jatuh-tempo' && (
            <JatuhTempoView
              karyawanList={karyawanList}
              riwayatList={riwayatList}
              pengajuanList={pengajuanList}
              pengaturan={pengaturan}
              onSelectKaryawan={(nik) => {
                setSelectedNik(nik);
                setRoute('profil');
              }}
            />
          )}

          {route === 'profil' && (
            <ProfilKaryawanView
              karyawanList={karyawanList}
              riwayatList={riwayatList}
              pengajuanList={pengajuanList}
              pengaturan={pengaturan}
              selectedNik={selectedNik}
              onSelectNik={setSelectedNik}
              onSelectPengajuan={setSelectedPengajuan}
            />
          )}

          {route === 'impor-data' && (
            <ImporDataView
              onImportComplete={() => void loadAdminData()}
              onNotify={notify}
            />
          )}

          {route === 'manajemen-akun' && (
            <ManajemenAkunView
              isSuperAdmin={isSuperAdmin}
              currentEmail={user?.email || ''}
              admins={admins}
              onAddAdmin={handleAddAdmin}
              onUpdateAdmin={handleUpdateAdmin}
              onRemoveAdmin={handleRemoveAdmin}
            />
          )}

          {route === 'pengaturan' && (
            <PengaturanView
              pengaturan={pengaturan}
              onSavePengaturan={handleSaveSettings}
              onCreateGoogleForm={handleCreateGoogleForm}
              creatingGForm={creatingGForm}
              onSyncGoogleForm={() => void handleSyncGoogleFormResponses()}
              syncingGForm={syncingGForm}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      <PengajuanModal
        open={showNewModal}
        onClose={() => {
          setShowNewModal(false);
          setEditingPengajuan(null);
        }}
        karyawanList={karyawanList}
        riwayatList={riwayatList}
        pengaturan={pengaturan}
        editingItem={editingPengajuan}
        onSubmit={handleCreatePengajuan}
        onUpdate={handleUpdatePengajuan}
        onNotify={notify}
      />

      <DetailPengajuanDrawer
        item={selectedPengajuan}
        pengaturan={pengaturan}
        onClose={() => setSelectedPengajuan(null)}
        onApprove={handleApprove}
        onReject={handleReject}
        onSetPending={handleSetPending}
        onEdit={(item) => {
          setSelectedPengajuan(null);
          setEditingPengajuan(item);
          setShowNewModal(true);
        }}
        onDelete={handleDelete}
        onPublishDownload={handlePublishDownload}
        onOpenProfil={(nik) => {
          setSelectedNik(nik);
          setSelectedPengajuan(null);
          setRoute('profil');
        }}
        onNotify={notify}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
