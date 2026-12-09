/**
 * C-13 (RF-01): ask for a recovery link and set a new password with it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { ApiError } from '../lib/api/client';
import { authApi } from '../lib/api/services';
import { tokenStorage } from '../lib/auth/tokenStorage';
import { ForgotPasswordPage, ResetPasswordPage } from '../features/auth/PasswordRecoveryPages';
import { LoginPage } from '../features/auth/AuthPages';

const TOKEN = 'a'.repeat(43);

const renderAt = (path: string) =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <Routes>
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/login" element={<LoginPage />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

beforeEach(async () => {
  vi.restoreAllMocks();
  tokenStorage.clearTokens();
  await i18n.changeLanguage('es');
});

describe('ForgotPasswordPage', () => {
  it('sends the email and shows the same confirmation for any address', async () => {
    const forgot = vi.spyOn(authApi, 'forgotPassword').mockResolvedValue({ message: 'ok' });
    renderAt('/forgot-password');
    fireEvent.change(screen.getByLabelText(/correo/i), { target: { value: 'ana@test.co' } });
    fireEvent.click(screen.getByTestId('forgot-submit'));
    expect(await screen.findByTestId('forgot-sent')).toBeInTheDocument();
    expect(forgot).toHaveBeenCalledWith('ana@test.co');
    expect(screen.getByRole('link', { name: /iniciar sesión|volver/i })).toHaveAttribute('href', '/login');
  });

  it('explains when there were too many requests', async () => {
    vi.spyOn(authApi, 'forgotPassword').mockRejectedValue(new ApiError(429, 'Too many requests'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderAt('/forgot-password');
    fireEvent.change(screen.getByLabelText(/correo/i), { target: { value: 'ana@test.co' } });
    fireEvent.click(screen.getByTestId('forgot-submit'));
    expect(await screen.findByTestId('forgot-error')).toHaveTextContent(/demasiad/i);
    expect(screen.queryByTestId('forgot-sent')).not.toBeInTheDocument();
  });
});

describe('ResetPasswordPage', () => {
  it('sets the new password and sends the user to the login with a notice', async () => {
    const reset = vi.spyOn(authApi, 'resetPassword').mockResolvedValue({ message: 'ok' });
    renderAt(`/reset-password?token=${TOKEN}`);
    fireEvent.change(screen.getByTestId('reset-password'), { target: { value: 'BrandNew456*' } });
    fireEvent.change(screen.getByTestId('reset-confirm'), { target: { value: 'BrandNew456*' } });
    fireEvent.click(screen.getByTestId('reset-submit'));
    await waitFor(() => expect(reset).toHaveBeenCalledWith(TOKEN, 'BrandNew456*'));
    expect(await screen.findByText(/contraseña fue cambiada/i)).toBeInTheDocument();
  });

  it('checks length and confirmation before calling the server', async () => {
    const reset = vi.spyOn(authApi, 'resetPassword').mockResolvedValue({ message: 'ok' });
    renderAt(`/reset-password?token=${TOKEN}`);
    fireEvent.change(screen.getByTestId('reset-password'), { target: { value: 'short' } });
    expect(screen.getByTestId('reset-submit')).toBeDisabled();
    fireEvent.change(screen.getByTestId('reset-password'), { target: { value: 'BrandNew456*' } });
    fireEvent.change(screen.getByTestId('reset-confirm'), { target: { value: 'Different1*' } });
    expect(screen.getByTestId('reset-mismatch')).toBeInTheDocument();
    expect(screen.getByTestId('reset-submit')).toBeDisabled();
    expect(reset).not.toHaveBeenCalled();
  });

  it('without a token offers a new link', () => {
    renderAt('/reset-password');
    expect(screen.getByTestId('reset-invalid-link')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /nuevo enlace/i })).toHaveAttribute('href', '/forgot-password');
  });

  it('an expired or used link offers a new one', async () => {
    vi.spyOn(authApi, 'resetPassword').mockRejectedValue(new ApiError(400, 'The recovery link is invalid or has expired'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderAt(`/reset-password?token=${TOKEN}`);
    fireEvent.change(screen.getByTestId('reset-password'), { target: { value: 'BrandNew456*' } });
    fireEvent.change(screen.getByTestId('reset-confirm'), { target: { value: 'BrandNew456*' } });
    fireEvent.click(screen.getByTestId('reset-submit'));
    expect(await screen.findByTestId('reset-invalid-link')).toBeInTheDocument();
  });
});
