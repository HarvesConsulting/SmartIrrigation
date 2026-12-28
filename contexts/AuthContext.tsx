import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, createGoogleProvider } from '../firebase';
import { ensureUserProfile, type UserProfileData } from '../services/userFirestoreService';
import {
  clearLoginTrackingSession,
  recordDemoFunnelEvent,
  recordUserLogin,
} from '../services/loginStatsService';

const DEMO_MODE_STORAGE_KEY = 'smart_irrigation_demo_mode_v1';
const SAVED_ACCOUNTS_STORAGE_KEY = 'smart_irrigation_saved_accounts_v1';

export interface SavedBrowserAccount {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  lastSignedInAt: number;
}

export interface GoogleSignInOptions {
  loginHint?: string;
  forceSelectAccount?: boolean;
}

const loadSavedAccounts = (): SavedBrowserAccount[] => {
  try {
    const raw = localStorage.getItem(SAVED_ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedBrowserAccount =>
          Boolean(item) &&
          typeof item.email === 'string' &&
          item.email.includes('@') &&
          typeof item.displayName === 'string' &&
          item.displayName.trim().length > 0
      )
      .sort((a, b) => (b.lastSignedInAt || 0) - (a.lastSignedInAt || 0))
      .slice(0, 5);
  } catch {
    return [];
  }
};

const persistSavedAccounts = (accounts: SavedBrowserAccount[]): void => {
  try {
    localStorage.setItem(SAVED_ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts.slice(0, 5)));
  } catch {
    // Ignore storage quota/privacy mode errors
  }
};

interface AuthContextValue {
  user: User | null;
  profile: UserProfileData | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  isDemoMode: boolean;
  savedAccounts: SavedBrowserAccount[];
  signInWithGoogle: (options?: GoogleSignInOptions) => Promise<void>;
  signOutUser: () => Promise<void>;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
  removeSavedAccount: (email: string) => void;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  authReady: false,
  authLoading: false,
  authError: null,
  isDemoMode: false,
  savedAccounts: [],
  signInWithGoogle: async () => {},
  signOutUser: async () => {},
  enterDemoMode: () => {},
  exitDemoMode: () => {},
  removeSavedAccount: () => {},
  clearAuthError: () => {},
});

const mapAuthErrorCode = (error: unknown): string => {
  const code = (error as { code?: string })?.code || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'POPUP_CLOSED';
  }
  if (code === 'auth/popup-blocked') {
    return 'POPUP_BLOCKED';
  }
  if (code === 'auth/network-request-failed') {
    return 'NETWORK_ERROR';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'UNAUTHORIZED_DOMAIN';
  }
  return error instanceof Error ? error.message : 'UNKNOWN_AUTH_ERROR';
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<SavedBrowserAccount[]>(() => loadSavedAccounts());
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(DEMO_MODE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const rememberAccount = useCallback((account: Omit<SavedBrowserAccount, 'lastSignedInAt'>) => {
    const cleanEmail = account.email.trim().toLowerCase();
    if (!cleanEmail) return;
    setSavedAccounts((prev) => {
      const filtered = prev.filter((item) => item.email.toLowerCase() !== cleanEmail);
      const next: SavedBrowserAccount[] = [
        {
          uid: account.uid,
          email: account.email.trim(),
          displayName: account.displayName.trim() || account.email.split('@')[0] || 'User',
          photoURL: account.photoURL || undefined,
          lastSignedInAt: Date.now(),
        },
        ...filtered,
      ].slice(0, 5);
      persistSavedAccounts(next);
      return next;
    });
  }, []);

  const removeSavedAccount = useCallback((email: string) => {
    const target = email.trim().toLowerCase();
    setSavedAccounts((prev) => {
      const next = prev.filter((item) => item.email.toLowerCase() !== target);
      persistSavedAccounts(next);
      return next;
    });
  }, []);

  useEffect(() => {
    let isMounted = true;
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!isMounted) return;
      setUser(firebaseUser);
      setAuthError(null);

      if (firebaseUser) {
        setIsDemoMode(false);
        try {
          sessionStorage.removeItem(DEMO_MODE_STORAGE_KEY);
        } catch {
          // Ignore storage access errors in restricted contexts
        }

        if (firebaseUser.email) {
          rememberAccount({
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            displayName: firebaseUser.displayName || firebaseUser.email.split('@')[0] || 'User',
            photoURL: firebaseUser.photoURL || undefined,
          });
        }

        try {
          const loadedProfile = await ensureUserProfile(firebaseUser);
          if (isMounted) {
            setProfile(loadedProfile);
            if (loadedProfile.email) {
              rememberAccount({
                uid: loadedProfile.uid,
                email: loadedProfile.email,
                displayName: loadedProfile.displayName,
                photoURL: loadedProfile.photoURL,
              });
            }
          }
          // Record unique user login asynchronously without blocking dashboard entry
          recordUserLogin(firebaseUser).catch((trackingErr) => {
            console.warn('Could not record login statistics:', trackingErr);
          });
        } catch (err) {
          console.error('Failed to sync user profile:', err);
          if (isMounted) {
            setAuthError(err instanceof Error ? err.message : 'PROFILE_SYNC_ERROR');
          }
        }
      } else {
        setProfile(null);
      }

      if (isMounted) {
        setAuthReady(true);
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [rememberAccount]);

  const enterDemoMode = useCallback(() => {
    setAuthError(null);
    setIsDemoMode(true);
    recordDemoFunnelEvent('demo_visit');
    try {
      sessionStorage.setItem(DEMO_MODE_STORAGE_KEY, '1');
    } catch {
      // Ignore storage access errors in restricted contexts
    }
  }, []);

  const exitDemoMode = useCallback(() => {
    setAuthError(null);
    setIsDemoMode(false);
    try {
      sessionStorage.removeItem(DEMO_MODE_STORAGE_KEY);
    } catch {
      // Ignore storage access errors in restricted contexts
    }
  }, []);

  const signInWithGoogle = useCallback(async (options?: GoogleSignInOptions) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const provider = createGoogleProvider(options);
      await signInWithPopup(auth, provider);
    } catch (err) {
      const mapped = mapAuthErrorCode(err);
      if (mapped !== 'POPUP_CLOSED') {
        setAuthError(mapped);
      }
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      if (user) {
        clearLoginTrackingSession(user.uid);
        await signOut(auth);
      }
      setProfile(null);
      setIsDemoMode(false);
      try {
        sessionStorage.removeItem(DEMO_MODE_STORAGE_KEY);
      } catch {
        // Ignore storage access errors in restricted contexts
      }
    } catch (err) {
      setAuthError(mapAuthErrorCode(err));
    } finally {
      setAuthLoading(false);
    }
  }, [user]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      authReady,
      authLoading,
      authError,
      isDemoMode,
      savedAccounts,
      signInWithGoogle,
      signOutUser,
      enterDemoMode,
      exitDemoMode,
      removeSavedAccount,
      clearAuthError,
    }),
    [
      user,
      profile,
      authReady,
      authLoading,
      authError,
      isDemoMode,
      savedAccounts,
      signInWithGoogle,
      signOutUser,
      enterDemoMode,
      exitDemoMode,
      removeSavedAccount,
      clearAuthError,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
