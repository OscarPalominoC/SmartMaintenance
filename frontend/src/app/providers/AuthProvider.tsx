import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { User, Company } from '../../types/domain';
import { tokenStorage } from '../../lib/auth/tokenStorage';
import { authApi, companyApi } from '../../lib/api/services';
import { ApiError } from '../../lib/api/client';

interface AuthContextType {
  user: User | null;
  company: Company | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  /** True when the session check failed transiently (network/5xx) and a token is kept. */
  sessionError: boolean;
  login: (tokens: { access_token: string; refresh_token?: string }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUserData: () => Promise<void>;
  retrySession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [sessionError, setSessionError] = useState<boolean>(false);
  // Latest loaded user, readable inside async callbacks without stale closures.
  const userRef = useRef<User | null>(null);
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
    const isCurrent = () => tokenStorage.getAccessToken() === requestToken;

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
        tokenStorage.clearTokens();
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

  const login = async (tokens: { access_token: string; refresh_token?: string }) => {
    tokenStorage.setTokens(tokens.access_token, tokens.refresh_token);
    if (!(await fetchUserAndCompany())) {
      // Tokens were issued but the session could not be loaded: report it to the caller.
      // Only remove *our* tokens: another tab may have stored a newer session meanwhile.
      if (tokenStorage.getAccessToken() === tokens.access_token) {
        tokenStorage.clearTokens();
        setSessionError(false);
      }
      throw new Error('Session could not be established');
    }
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch (e) {
      console.error('Logout error:', e);
    } finally {
      tokenStorage.clearTokens();
      setUser(null);
      setCompany(null);
      setSessionError(false);
    }
  };

  const refreshUserData = async () => {
    await fetchUserAndCompany();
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
        login,
        logout,
        refreshUserData,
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
