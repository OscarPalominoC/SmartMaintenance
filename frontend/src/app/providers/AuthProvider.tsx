import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, Company } from '../../types/domain';
import { tokenStorage } from '../../lib/auth/tokenStorage';
import { authApi, companyApi } from '../../lib/api/services';

interface AuthContextType {
  user: User | null;
  company: Company | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (tokens: { access_token: string; refresh_token?: string }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUserData: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const fetchUserAndCompany = async () => {
    try {
      const token = tokenStorage.getAccessToken();
      if (!token) {
        setUser(null);
        setCompany(null);
        setIsLoading(false);
        return;
      }

      const userData = await authApi.getMe();
      setUser(userData);

      try {
        const companyData = await companyApi.getMe();
        setCompany(companyData);
      } catch (err) {
        console.warn('Company fetch fallback:', err);
      }
    } catch (error) {
      console.warn('Session check failed:', error);
      // Fallback demo user for offline presentation if token exists
      const token = tokenStorage.getAccessToken();
      if (token && token.startsWith('demo-')) {
        setUser({
          id: 1,
          company_id: 1,
          first_name: 'Carlos',
          last_name: 'Gómez',
          email: 'carlos.gomez@indmetal.com',
          phone: '+573001234567',
          is_owner: true,
          active: true,
          last_login: new Date().toISOString(),
          created_at: '2026-08-01T10:00:00',
        });
        setCompany({
          id: 1,
          name: 'Industrias Metalmecánicas S.A.S.',
          nit: '900123456-1',
          address: 'Calle 45 # 12-34',
          phone: '+573001234567',
          email: 'contacto@indmetal.com',
          active: true,
          created_at: '2026-08-01T10:00:00',
        });
      } else {
        tokenStorage.clearTokens();
        setUser(null);
        setCompany(null);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchUserAndCompany();
  }, []);

  const login = async (tokens: { access_token: string; refresh_token?: string }) => {
    tokenStorage.setTokens(tokens.access_token, tokens.refresh_token);
    await fetchUserAndCompany();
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
    }
  };

  const refreshUserData = async () => {
    await fetchUserAndCompany();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        company,
        isAuthenticated: !!user,
        isLoading,
        login,
        logout,
        refreshUserData,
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
