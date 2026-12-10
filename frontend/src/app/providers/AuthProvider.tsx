import React, { createContext, useCallback, useContext, useState, useEffect, useRef } from 'react';
import { User, Company } from '../../types/domain';
import { tokenStorage } from '../../lib/auth/tokenStorage';
import { authApi, companyApi } from '../../lib/api/services';
import {
  ApiError,
  AUTH_CHANGED_EVENT,
  AUTH_EXPIRED_EVENT,
  sameSessionOwner,
  settlePendingRefresh,
  settlePendingSessionChange,
} from '../../lib/api/client';

interface AuthContextType {
  user: User | null;
  company: Company | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  /** True when the session check failed transiently (network/5xx) and a token is kept. */
  sessionError: boolean;
  /** True after the session could not be renewed (C-04); the login page explains it. */
  sessionExpired: boolean;
  /** The login page showed the "session expired" notice: clear it so it is not repeated (C-23). */
  acknowledgeSessionExpired: () => void;
  login: (tokens: { access_token: string; refresh_token?: string }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUserData: () => Promise<void>;
  /** Store a fresh copy of the signed-in user returned by the API (same id only). */
  replaceUser: (fresh: User) => void;
  retrySession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** How often an open session reloads its roles and permissions. */
const PERMISSION_REFRESH_MS = 60_000;

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [sessionError, setSessionError] = useState<boolean>(false);
  const [sessionExpired, setSessionExpired] = useState<boolean>(false);
  // Latest loaded user, readable inside async callbacks without stale closures.
  const userRef = useRef<User | null>(null);
  // Bumped by login/logout/expiry only: a token renewed by apiClient mid-call is the
  // same session, so results are matched by generation, not by the raw token.
  const sessionGen = useRef(0);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  /**
   * Load the session for the token currently stored. Returns true when a user is
   * authenticated. A check started with a token that has since been replaced
   * (e.g. the page-load check racing a fresh login) is ignored, so a stale 401
   * can never wipe a newer session.
   */
  const fetchUserAndCompany = async (): Promise<boolean> => {
    const requestToken = tokenStorage.getAccessToken();
    const gen = sessionGen.current;
    const startRefresh = tokenStorage.getRefreshToken();
    // Current = no login/logout/expiry since, and storage still holds this session
    // (a renewal of the same user's tokens counts as the same session).
    const isCurrent = () => {
      if (sessionGen.current !== gen) return false;
      const nowRefresh = tokenStorage.getRefreshToken();
      return nowRefresh === startRefresh || sameSessionOwner(nowRefresh, startRefresh);
    };

    if (!requestToken) {
      setUser(null);
      setCompany(null);
      setSessionError(false);
      setIsLoading(false);
      return false;
    }

    try {
      const userData = await authApi.getMe();
      if (!isCurrent()) return false; // stale: a newer call owns the session state
      setUser(userData);
      setSessionError(false);

      try {
        const companyData = await companyApi.getMe();
        if (isCurrent()) setCompany(companyData);
      } catch (err) {
        console.warn('Company fetch failed:', err);
      }
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      console.warn('Session check failed:', error);
      // No fallback user (C-03). Only a rejected token (401/403) ends the session;
      // a transient failure (network, 5xx) keeps it and exposes `sessionError`.
      const rejected = error instanceof ApiError && (error.status === 401 || error.status === 403);
      if (rejected) {
        // Only remove the tokens this check used: another tab may have stored a newer session.
        // Clear unless another session is stored now (a renewal of this one counts as ours).
        const nowRefresh = tokenStorage.getRefreshToken();
        if (
          tokenStorage.getAccessToken() === requestToken ||
          nowRefresh === startRefresh ||
          sameSessionOwner(nowRefresh, startRefresh)
        ) {
          tokenStorage.clearTokens();
        }
        setSessionError(false);
        setUser(null);
        setCompany(null);
      } else {
        setSessionError(true);
        // Keep an already-loaded user on a transient failure (e.g. refreshUserData during
        // a 503) so the current page and its unsaved state are not unmounted.
        if (!userRef.current) {
          setUser(null);
          setCompany(null);
        }
      }
      return false;
    } finally {
      // Always leave the loading state, even for a stale result: otherwise the app
      // could spin forever after another tab changed the token.
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchUserAndCompany();
  }, []);

  // Roles and permissions edited by the owner reach an open session without a new login:
  // the user is reloaded when the window gets the focus back and every minute while visible.
  // The server checks every request on its own; this only keeps menus and buttons in step.
  useEffect(() => {
    const reload = () => {
      if (userRef.current && document.visibilityState !== 'hidden') void fetchUserAndCompany();
    };
    window.addEventListener('focus', reload);
    document.addEventListener('visibilitychange', reload);
    const timer = window.setInterval(reload, PERMISSION_REFRESH_MS);
    return () => {
      window.removeEventListener('focus', reload);
      document.removeEventListener('visibilitychange', reload);
      window.clearInterval(timer);
    };
  }, []);

  // apiClient could not renew the token: end the session (C-04).
  useEffect(() => {
    const onExpired = (event: Event) => {
      const wasSignedIn = !!userRef.current;
      const reason = (event as CustomEvent<{ reason?: string }>).detail?.reason;
      sessionGen.current += 1;
      setUser(null);
      setCompany(null);
      setSessionError(false);
      // Only a session that existed can "expire" (no notice on the login page itself).
      // (nor after a deliberate logout, possibly in another tab).
      if (wasSignedIn && reason !== 'logout') setSessionExpired(true);
    };
    // Another tab replaced the stored session: load whoever is signed in now.
    // No generation bump: a login in progress must not be invalidated; fetches whose
    // session no longer matches storage discard themselves (isCurrent).
    const onChanged = () => {
      fetchUserAndCompany();
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    window.addEventListener(AUTH_CHANGED_EVENT, onChanged);
    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
      window.removeEventListener(AUTH_CHANGED_EVENT, onChanged);
    };
  }, []);

  const acknowledgeSessionExpired = useCallback(() => setSessionExpired(false), []);

  const login = async (tokens: { access_token: string; refresh_token?: string }) => {
    sessionGen.current += 1;
    tokenStorage.setTokens(tokens.access_token, tokens.refresh_token);
    setSessionExpired(false);
    if (!(await fetchUserAndCompany())) {
      // Tokens were issued but the session could not be loaded: report it to the caller.
      // Only remove *our* tokens: another tab may have stored a newer session meanwhile.
      if (tokenStorage.getAccessToken() === tokens.access_token) {
        tokenStorage.clearTokens();
        setSessionError(false);
      }
      // The issued pair is abandoned: revoke it so it cannot be used for its lifetime.
      if (tokens.refresh_token) authApi.revokePair(tokens.refresh_token);
      throw new Error('Session could not be established');
    }
  };

  const logout = async () => {
    try {
      // A renewal in flight would otherwise leave its new refresh token alive.
      await settlePendingRefresh();
      await settlePendingSessionChange();
      await authApi.logout(tokenStorage.getRefreshToken());
    } catch (e) {
      console.error('Logout error:', e);
    } finally {
      sessionGen.current += 1;
      tokenStorage.clearTokens({ loggedOut: true });
      setSessionExpired(false);
      setUser(null);
      setCompany(null);
      setSessionError(false);
    }
  };

  const refreshUserData = async () => {
    await fetchUserAndCompany();
  };

  const replaceUser = (fresh: User) => {
    setUser((current) => (current && current.id === fresh.id ? { ...current, ...fresh } : current));
  };

  const retrySession = async () => {
    setIsLoading(true);
    await fetchUserAndCompany();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        company,
        isAuthenticated: !!user,
        isLoading,
        sessionError,
        sessionExpired,
        acknowledgeSessionExpired,
        login,
        logout,
        refreshUserData,
        replaceUser,
        retrySession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
