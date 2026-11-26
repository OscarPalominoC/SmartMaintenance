const TOKEN_KEY = 'sm_access_token';
const REFRESH_TOKEN_KEY = 'sm_refresh_token';
/** Set by a deliberate logout so other tabs can tell it from an expired session. */
const LOGGED_OUT_KEY = 'sm_logged_out';

export const tokenStorage = {
  getAccessToken: (): string | null => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  wasLoggedOut: (): boolean => {
    try {
      return localStorage.getItem(LOGGED_OUT_KEY) === '1';
    } catch {
      return false;
    }
  },
  getRefreshToken: (): string | null => {
    try {
      return localStorage.getItem(REFRESH_TOKEN_KEY);
    } catch {
      return null;
    }
  },
  setTokens: (accessToken: string, refreshToken?: string): void => {
    try {
      localStorage.setItem(TOKEN_KEY, accessToken);
      localStorage.removeItem(LOGGED_OUT_KEY);
      if (refreshToken) {
        localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
      } else {
        // Never keep an earlier session's refresh token next to a new access token.
        localStorage.removeItem(REFRESH_TOKEN_KEY);
      }
    } catch (e) {
      console.error('Failed to store tokens in localStorage', e);
    }
  },
  clearTokens: (options?: { loggedOut?: boolean }): void => {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFRESH_TOKEN_KEY);
      if (options?.loggedOut) localStorage.setItem(LOGGED_OUT_KEY, '1');
    } catch (e) {
      console.error('Failed to clear tokens', e);
    }
  },
};
