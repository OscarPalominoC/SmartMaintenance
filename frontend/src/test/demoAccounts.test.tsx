/**
 * Public demo accounts on the sign-in page: listed only when the server publishes them,
 * and a click fills the form (never signs in by itself).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { LoginPage } from '../features/auth/AuthPages';
import { ApiError } from '../lib/api/client';
import { authApi } from '../lib/api/services';

vi.mock('../lib/api/services', () => ({
  authApi: { login: vi.fn(), getMe: vi.fn(), logout: vi.fn(), getDemoAccounts: vi.fn() },
  companyApi: { getMe: vi.fn() },
}));

const ACCOUNTS = {
  password: 'DemoPass2026*',
  accounts: [
    { email: 'propietario@demo.example.com', role: 'OWNER' },
    { email: 'tecnico@demo.example.com', role: 'FIELD_TECHNICIAN' },
  ],
};

const renderLogin = () =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/login']}>
            <LoginPage />
          </MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(authApi.getMe).mockRejectedValue(new ApiError(401, 'Not authenticated'));
  await i18n.changeLanguage('es');
});

describe('Demo accounts on the sign-in page', () => {
  it('lists every published account with its translated role and the password', async () => {
    vi.mocked(authApi.getDemoAccounts).mockResolvedValue(ACCOUNTS);
    renderLogin();

    const panel = await screen.findByRole('region', { name: i18n.t('auth.login.demo.title') });
    expect(panel).toHaveTextContent('propietario@demo.example.com');
    expect(panel).toHaveTextContent('tecnico@demo.example.com');
    expect(panel).toHaveTextContent(i18n.t('auth.login.demo.roles.OWNER'));
    expect(panel).toHaveTextContent(i18n.t('auth.login.demo.roles.FIELD_TECHNICIAN'));
    expect(panel).toHaveTextContent('DemoPass2026*');
  });

  it('fills the form with the chosen account and does not sign in by itself', async () => {
    vi.mocked(authApi.getDemoAccounts).mockResolvedValue(ACCOUNTS);
    renderLogin();

    await userEvent.click(
      await screen.findByRole('button', {
        name: i18n.t('auth.login.demo.use', { role: i18n.t('auth.login.demo.roles.FIELD_TECHNICIAN') }),
      }),
    );
    expect(screen.getByLabelText(i18n.t('auth.login.emailLabel'))).toHaveValue('tecnico@demo.example.com');
    expect(screen.getByLabelText(i18n.t('auth.login.passwordLabel'))).toHaveValue('DemoPass2026*');
    expect(authApi.login).not.toHaveBeenCalled();
  });

  it('shows nothing when the demo is disabled', async () => {
    vi.mocked(authApi.getDemoAccounts).mockResolvedValue({ password: null, accounts: [] });
    renderLogin();

    await waitFor(() => expect(authApi.getDemoAccounts).toHaveBeenCalled());
    expect(screen.queryByRole('region', { name: i18n.t('auth.login.demo.title') })).not.toBeInTheDocument();
  });

  it('shows nothing and keeps the form usable when the list cannot be loaded', async () => {
    vi.mocked(authApi.getDemoAccounts).mockRejectedValue(new ApiError(500, 'down'));
    renderLogin();

    await waitFor(() => expect(authApi.getDemoAccounts).toHaveBeenCalled());
    expect(screen.queryByRole('region', { name: i18n.t('auth.login.demo.title') })).not.toBeInTheDocument();
    expect(screen.getByLabelText(i18n.t('auth.login.emailLabel'))).toHaveValue('');
  });
});
