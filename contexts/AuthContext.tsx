import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { ensureUserProfile, type UserProfileData } from '../services/userFirestoreService';

interface AuthContextValue {
  user: User | null;
  profile: UserProfileData | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  authReady: false,
  authLoading: false,
  authError: null,
  signInWithGoogle: async () => {},
  signOutUser: async () => {},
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

  useEffect(() => {
    let isMounted = true;
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!isMounted) return;
      setUser(firebaseUser);
      setAuthError(null);

      if (firebaseUser) {
        try {
          const loadedProfile = await ensureUserProfile(firebaseUser);
          if (isMounted) {
            setProfile(loadedProfile);
          }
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
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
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
      await signOut(auth);
      setProfile(null);
    } catch (err) {
      setAuthError(mapAuthErrorCode(err));
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      authReady,
      authLoading,
      authError,
      signInWithGoogle,
      signOutUser,
      clearAuthError,
    }),
    [user, profile, authReady, authLoading, authError, signInWithGoogle, signOutUser, clearAuthError]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
