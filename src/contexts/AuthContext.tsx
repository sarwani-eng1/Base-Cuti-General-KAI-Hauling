import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider, testConnection } from '../lib/firebase';
import { checkAccountAccess } from '../lib/firestoreService';
import type { AdminRole } from '../types/cuti';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  role: AdminRole | null;
  checkingRole: boolean;
  authError: string;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [role, setRole] = useState<AdminRole | null>(null);
  const [checkingRole, setCheckingRole] = useState(false);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        setUser(null);
        setIsAdmin(false);
        setRole(null);
        setCheckingRole(false);
        setAuthReady(true);
        return;
      }

      setCheckingRole(true);
      const emailDisplay = currentUser.email || '(tanpa email)';

      if (!currentUser.emailVerified) {
        await signOut(auth);
        setUser(null);
        setIsAdmin(false);
        setRole(null);
        setAuthError(
          `Akses ditolak: email ${emailDisplay} belum terverifikasi oleh Google.`
        );
        setCheckingRole(false);
        setAuthReady(true);
        return;
      }

      const access = await checkAccountAccess(currentUser.email);

      if (!access.allowed) {
        // Tolak & keluarkan otomatis akun yang tidak terdaftar atau berstatus nonaktif
        await signOut(auth);
        setUser(null);
        setIsAdmin(false);
        setRole(null);
        setAuthError(
          access.reason === 'nonaktif'
            ? `Akses ditolak: akun ${emailDisplay} sedang dinonaktifkan oleh Superadmin.`
            : `Akses ditolak: email ${emailDisplay} belum terdaftar. Hanya Superadmin dan email terdaftar aktif yang dapat login.`
        );
        setCheckingRole(false);
        setAuthReady(true);
        return;
      }

      setUser(currentUser);
      setIsAdmin(true);
      setRole(access.role);
      setAuthError('');
      setCheckingRole(false);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loginWithGoogle = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';

      if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed-by-user')) {
        return;
      }
      if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthError(
          `Domain belum diizinkan untuk login Google (${host || 'domain ini'}). Tambahkan domain tersebut di Firebase Console → Authentication → Settings → Authorized domains.`
        );
        return;
      }
      if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
        setAuthError(
          'Jendela login Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.'
        );
        return;
      }
      if (code === 'auth/network-request-failed' || msg.includes('network-request-failed')) {
        setAuthError('Koneksi jaringan bermasalah saat menghubungi Google. Periksa internet Anda lalu coba lagi.');
        return;
      }
      setAuthError(msg);
    }
  };

  const logout = async () => {
    await signOut(auth);
    setAuthError('');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        isAdmin,
        isSuperAdmin: role === 'superadmin',
        role,
        checkingRole,
        authError,
        loginWithGoogle,
        logout,
        clearAuthError: () => setAuthError(''),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam AuthProvider.');
  return ctx;
}
