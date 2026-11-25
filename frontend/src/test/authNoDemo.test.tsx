/**
 * C-03 / H-01: a failed login or registration must never open a session.
 * Before the fix, any error stored a fake `demo-…` token and AuthProvider
 * fabricated an owner user, so any password "worked".
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider, useAuth } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { LoginPage, RegisterPage } from '../features/auth/AuthPages';
import { ApiError } from '../lib/api/client';
import { authApi, companyApi } from '../lib/api/services';
import { tokenStorage } from '../lib/auth/tokenStorage';
import type { User } from '../types/domain';

vi.mock('../lib/api/services', () => ({
  authApi: {
    login: vi.fn(),
    register: vi.fn(),
    getMe: vi.fn(),
    logout: vi.fn(),
  },
  companyApi: { getMe: vi.fn() },
}));

const renderAt = (path: string, element: React.ReactNode) =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <Routes>
              <Route path={path} element={element} />
              <Route path="/dashboard" element={<div>DASHBOARD-PAGE</div>} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

beforeEach(async () => {
  vi.clearAllMocks();
  tokenStorage.clearTokens();
  vi.mocked(authApi.getMe).mockRejectedValue(new ApiError(401, 'Not authenticated'));
  await i18n.changeLanguage('es');
});

describe('LoginPage', () => {
  it('starts with empty credentials (no demo account prefilled)', async () => {
    renderAt('/login', <LoginPage />);
    expect(await screen.findByLabelText(i18n.t('auth.login.emailLabel'))).toHaveValue('');
    expect(screen.getByLabelText(i18n.t('auth.login.passwordLabel'))).toHaveValue('');
  });

  it('shows an error and stays on /login when the credentials are rejected', async () => {
    vi.mocked(authApi.login).mockRejectedValue(new ApiError(401, 'Invalid credentials'));
    renderAt('/login', <LoginPage />);

    await userEvent.type(await screen.findByLabelText(i18n.t('auth.login.emailLabel')), 'x@example.com');
    await userEvent.type(screen.getByLabelText(i18n.t('auth.login.passwordLabel')), 'wrong-password');
    await userEvent.click(screen.getByRole('button', { name: i18n.t('auth.login.submit') }));

    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('auth.login.errors.invalidCredentials'));
    expect(screen.queryByText('DASHBOARD-PAGE')).not.toBeInTheDocument();
    expect(tokenStorage.getAccessToken()).toBeNull();
  });

  it('shows a generic error when the server cannot be reached', async () => {
    vi.mocked(authApi.login).mockRejectedValue(new ApiError(500, 'Network down'));
    renderAt('/login', <LoginPage />);

    await userEvent.type(await screen.findByLabelText(i18n.t('auth.login.emailLabel')), 'x@example.com');
    await userEvent.type(screen.getByLabelText(i18n.t('auth.login.passwordLabel')), 'whatever');
    await userEvent.click(screen.getByRole('button', { name: i18n.t('auth.login.submit') }));

    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('auth.login.errors.generic'));
    expect(tokenStorage.getAccessToken()).toBeNull();
  });
});

describe('RegisterPage', () => {
  it('shows an error and opens no session when registration fails', async () => {
    vi.mocked(authApi.register).mockRejectedValue(new ApiError(409, 'Email already registered'));
    renderAt('/register', <RegisterPage />);

    await userEvent.click(await screen.findByRole('checkbox')); // accept terms
    // fireEvent.submit bypasses HTML `required` validation: we test the API failure path.
    fireEvent.submit(screen.getByTestId('register-form'));

    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('auth.register.errors.emailTaken'));
    expect(screen.queryByText('DASHBOARD-PAGE')).not.toBeInTheDocument();
    expect(tokenStorage.getAccessToken()).toBeNull();
  });
});

describe('AuthProvider', () => {
  const Probe: React.FC = () => {
    const { user, isLoading } = useAuth();
    if (isLoading) return <span>loading</span>;
    return <span>{user ? `user:${user.email}` : 'anonymous'}</span>;
  };

  it('does not authenticate a demo- token and clears it', async () => {
    tokenStorage.setTokens('demo-123', 'demo-r-123');
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    expect(await screen.findByText('anonymous')).toBeInTheDocument();
    expect(tokenStorage.getAccessToken()).toBeNull();
  });

  it('authenticates only with the user returned by the API', async () => {
    tokenStorage.setTokens('real-token', 'real-refresh');
    vi.mocked(authApi.getMe).mockResolvedValue({
      id: 9, company_id: 3, first_name: 'Ana', last_name: 'Ruiz', email: 'ana@example.com',
      is_owner: false, active: true, created_at: '2026-01-01T00:00:00',
    } as Awaited<ReturnType<typeof authApi.getMe>>);
    vi.mocked(companyApi.getMe).mockResolvedValue({ id: 3, name: 'Real Co', active: true, created_at: '' } as Awaited<ReturnType<typeof companyApi.getMe>>);
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByText('user:ana@example.com')).toBeInTheDocument());
  });
});

describe('C-03 code review follow-ups', () => {
  const fillLogin = async (email = 'x@example.com') => {
    await userEvent.type(await screen.findByLabelText(i18n.t('auth.login.emailLabel')), email);
    await userEvent.type(screen.getByLabelText(i18n.t('auth.login.passwordLabel')), 'whatever1');
    await userEvent.click(screen.getByRole('button', { name: i18n.t('auth.login.submit') }));
  };

  it('shows an error when login succeeds but the session check (/auth/me) fails', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ access_token: 'a', refresh_token: 'r', token_type: 'bearer' } as Awaited<ReturnType<typeof authApi.login>>);
    vi.mocked(authApi.getMe).mockRejectedValue(new ApiError(500, 'boom'));
    renderAt('/login', <LoginPage />);
    await fillLogin();
    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('auth.login.errors.generic'));
    expect(screen.queryByText('DASHBOARD-PAGE')).not.toBeInTheDocument();
  });

  it('maps a 422 (malformed email) to invalid credentials, not to a network error', async () => {
    vi.mocked(authApi.login).mockRejectedValue(new ApiError(422, 'value is not a valid email'));
    renderAt('/login', <LoginPage />);
    await fillLogin('user@host');
    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('auth.login.errors.invalidCredentials'));
  });

  it('distinguishes an existing company (409) from an existing email', async () => {
    vi.mocked(authApi.register).mockRejectedValue(
      new ApiError(409, 'Company registration failed due to existing name or NIT'),
    );
    renderAt('/register', <RegisterPage />);
    await userEvent.click(await screen.findByRole('checkbox'));
    fireEvent.submit(screen.getByTestId('register-form'));
    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('auth.register.errors.companyTaken'));
  });

  it('refuses to register without accepting the terms, even if HTML validation is skipped', async () => {
    renderAt('/register', <RegisterPage />);
    fireEvent.submit(await screen.findByTestId('register-form'));
    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('auth.register.errors.terms'));
    expect(authApi.register).not.toHaveBeenCalled();
  });

  it('keeps the token when /auth/me fails for a reason other than 401/403', async () => {
    tokenStorage.setTokens('valid-token', 'valid-refresh');
    vi.mocked(authApi.getMe).mockRejectedValue(new ApiError(503, 'restarting'));
    render(
      <AuthProvider>
        <span>child</span>
      </AuthProvider>,
    );
    await waitFor(() => expect(authApi.getMe).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(tokenStorage.getAccessToken()).toBe('valid-token');
  });

  it('translates the password visibility toggle label', async () => {
    renderAt('/login', <LoginPage />);
    expect(await screen.findByRole('button', { name: i18n.t('auth.login.togglePassword') })).toBeInTheDocument();
  });
});

describe('C-03 second code review follow-ups', () => {
  it('after a successful registration whose session check fails, sends the user to sign in', async () => {
    vi.mocked(authApi.register).mockResolvedValue({ access_token: 'a', refresh_token: 'r', token_type: 'bearer' } as Awaited<ReturnType<typeof authApi.register>>);
    vi.mocked(authApi.getMe).mockRejectedValue(new ApiError(503, 'restarting'));
    render(
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <MemoryRouter initialEntries={['/register']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
              <Routes>
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/login" element={<LoginPage />} />
              </Routes>
            </MemoryRouter>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>,
    );
    await userEvent.click(await screen.findByRole('checkbox'));
    fireEvent.submit(screen.getByTestId('register-form'));
    expect(await screen.findByRole('status')).toHaveTextContent(i18n.t('auth.login.accountCreated'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a stale session check never clears the session opened by a newer login', async () => {
    let rejectStale: (e: unknown) => void = () => {};
    vi.mocked(authApi.getMe)
      .mockImplementationOnce(() => new Promise((_, reject) => { rejectStale = reject; })) // mount, old token
      .mockResolvedValueOnce({ id: 1, company_id: 1, email: 'new@example.com', first_name: 'N', is_owner: false, active: true, created_at: '' } as Awaited<ReturnType<typeof authApi.getMe>>);
    vi.mocked(companyApi.getMe).mockResolvedValue({ id: 1, name: 'Co', active: true, created_at: '' } as Awaited<ReturnType<typeof companyApi.getMe>>);
    tokenStorage.setTokens('old-expired-token', 'old-refresh');

    const LoginProbe: React.FC = () => {
      const { user, login } = useAuth();
      return (
        <>
          <button onClick={() => login({ access_token: 'fresh-token', refresh_token: 'fresh-refresh' })}>do-login</button>
          <span>{user ? `user:${user.email}` : 'anonymous'}</span>
        </>
      );
    };
    render(
      <AuthProvider>
        <LoginProbe />
      </AuthProvider>,
    );
    await userEvent.click(screen.getByText('do-login'));
    expect(await screen.findByText('user:new@example.com')).toBeInTheDocument();

    rejectStale(new ApiError(401, 'expired')); // the old check finishes last
    await new Promise((r) => setTimeout(r, 10));
    expect(screen.getByText('user:new@example.com')).toBeInTheDocument();
    expect(tokenStorage.getAccessToken()).toBe('fresh-token');
  });

  it('shows a retry screen instead of /login when the session check fails transiently', async () => {
    const { ProtectedRoute } = await import('../app/router');
    tokenStorage.setTokens('valid-token', 'valid-refresh');
    vi.mocked(authApi.getMe)
      .mockRejectedValueOnce(new ApiError(503, 'restarting'))
      .mockResolvedValueOnce({ id: 1, company_id: 1, email: 'ok@example.com', first_name: 'O', is_owner: true, active: true, created_at: '' } as Awaited<ReturnType<typeof authApi.getMe>>);
    vi.mocked(companyApi.getMe).mockResolvedValue({ id: 1, name: 'Co', active: true, created_at: '' } as Awaited<ReturnType<typeof companyApi.getMe>>);
    render(
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <MemoryRouter initialEntries={['/private']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
              <Routes>
                <Route path="/private" element={<ProtectedRoute><div>PRIVATE-PAGE</div></ProtectedRoute>} />
                <Route path="/login" element={<div>LOGIN-PAGE</div>} />
              </Routes>
            </MemoryRouter>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByText(i18n.t('auth.session.unavailable'))).toBeInTheDocument();
    expect(screen.queryByText('LOGIN-PAGE')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: i18n.t('auth.session.retry') }));
    expect(await screen.findByText('PRIVATE-PAGE')).toBeInTheDocument();
  });
});

describe('registerErrorKey maps the backend 409 details exactly', () => {
  it('uses the pinned backend strings, not a fuzzy match', async () => {
    const { registerErrorKey } = await import('../features/auth/authErrors');
    expect(registerErrorKey(new ApiError(409, 'Email already registered'))).toBe('auth.register.errors.emailTaken');
    expect(registerErrorKey(new ApiError(409, 'Company registration failed due to existing name or NIT'))).toBe(
      'auth.register.errors.companyTaken',
    );
    expect(registerErrorKey(new ApiError(409, 'Some other company conflict'))).toBe('auth.register.errors.generic');
  });
});

describe('C-03 third code review follow-ups', () => {
  const user = { id: 1, company_id: 1, email: 'u@example.com', first_name: 'U', is_owner: false, active: true, created_at: '' };

  it('a stale session check still clears the loading state', async () => {
    let resolveStale: (v: User) => void = () => {};
    vi.mocked(authApi.getMe).mockImplementationOnce(() => new Promise((resolve) => { resolveStale = resolve; }));
    tokenStorage.setTokens('tab-token', 'tab-refresh');
    const Probe: React.FC = () => {
      const { isLoading } = useAuth();
      return <span>{isLoading ? 'loading' : 'ready'}</span>;
    };
    render(<AuthProvider><Probe /></AuthProvider>);
    tokenStorage.clearTokens(); // another tab logged out meanwhile
    resolveStale(user as User);
    expect(await screen.findByText('ready')).toBeInTheDocument();
  });

  it("a failed login never clears another tab's newer tokens", async () => {
    let resolveMine: (v: User) => void = () => {};
    // No stored token at mount, so the first /auth/me call is the one started by login().
    vi.mocked(authApi.getMe).mockImplementationOnce(() => new Promise((resolve) => { resolveMine = resolve; }));
    const Probe: React.FC = () => {
      const { login } = useAuth();
      return <button onClick={() => login({ access_token: 'mine', refresh_token: 'mine-r' }).catch(() => {})}>do-login</button>;
    };
    render(<AuthProvider><Probe /></AuthProvider>);
    await userEvent.click(await screen.findByText('do-login'));
    tokenStorage.setTokens('other-tab', 'other-tab-r'); // tab B logs in meanwhile
    resolveMine(user as User);
    await new Promise((r) => setTimeout(r, 10));
    expect(tokenStorage.getAccessToken()).toBe('other-tab');
  });

  it('a transient error while refreshing keeps the loaded user on screen', async () => {
    tokenStorage.setTokens('valid', 'valid-r');
    vi.mocked(authApi.getMe).mockResolvedValueOnce(user as Awaited<ReturnType<typeof authApi.getMe>>);
    vi.mocked(companyApi.getMe).mockResolvedValue({ id: 1, name: 'Co', active: true, created_at: '' } as Awaited<ReturnType<typeof companyApi.getMe>>);
    const Probe: React.FC = () => {
      const { user: current, refreshUserData, sessionError } = useAuth();
      return (
        <>
          <button onClick={() => refreshUserData()}>refresh</button>
          <span>{current ? `user:${current.email}` : 'anonymous'}</span>
          <span>{sessionError ? 'session-error' : 'session-ok'}</span>
        </>
      );
    };
    render(<AuthProvider><Probe /></AuthProvider>);
    expect(await screen.findByText('user:u@example.com')).toBeInTheDocument();
    vi.mocked(authApi.getMe).mockRejectedValueOnce(new ApiError(503, 'restarting'));
    await userEvent.click(screen.getByText('refresh'));
    expect(await screen.findByText('session-error')).toBeInTheDocument();
    expect(screen.getByText('user:u@example.com')).toBeInTheDocument();
  });
});

describe('C-03 fourth code review follow-ups', () => {
  it('the session-unavailable screen offers a way out to sign in', async () => {
    const { ProtectedRoute } = await import('../app/router');
    tokenStorage.setTokens('valid-token', 'valid-refresh');
    vi.mocked(authApi.getMe).mockRejectedValue(new ApiError(500, 'persistent backend bug'));
    vi.mocked(authApi.logout).mockResolvedValue(undefined as never);
    render(
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <MemoryRouter initialEntries={['/private']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
              <Routes>
                <Route path="/private" element={<ProtectedRoute><div>PRIVATE-PAGE</div></ProtectedRoute>} />
                <Route path="/login" element={<div>LOGIN-PAGE</div>} />
              </Routes>
            </MemoryRouter>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>,
    );
    await userEvent.click(await screen.findByRole('button', { name: i18n.t('auth.session.signOut') }));
    expect(await screen.findByText('LOGIN-PAGE')).toBeInTheDocument();
    expect(tokenStorage.getAccessToken()).toBeNull();
  });
});
