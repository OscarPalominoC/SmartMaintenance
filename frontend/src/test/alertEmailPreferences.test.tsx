/**
 * C-14 (HU-008): the user turns the daily alert email on or off and picks its language.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { ApiError } from '../lib/api/client';
import { authApi } from '../lib/api/services';
import { AlertEmailPreferences } from '../features/settings/components/AlertEmailPreferences';
import { TEST_OWNER, mockOwnerSession } from './fixtures/authSession';

const renderUi = () =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <AlertEmailPreferences />
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

beforeEach(async () => {
  vi.restoreAllMocks();
  mockOwnerSession();
  await i18n.changeLanguage('es');
});

describe('AlertEmailPreferences', () => {
  it('shows the current value and turns the emails off', async () => {
    const update = vi
      .spyOn(authApi, 'updatePreferences')
      .mockResolvedValue({ ...TEST_OWNER, email_alerts: false, language: 'es' });
    renderUi();
    const toggle = await screen.findByTestId('profile-email-alerts');
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
    fireEvent.click(toggle);
    await waitFor(() => expect(update).toHaveBeenCalledWith({ email_alerts: false }));
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'));
  });

  it('changes the language of the emails', async () => {
    const update = vi
      .spyOn(authApi, 'updatePreferences')
      .mockResolvedValue({ ...TEST_OWNER, email_alerts: true, language: 'en' });
    renderUi();
    const select = await screen.findByTestId('profile-email-language');
    fireEvent.change(select, { target: { value: 'en' } });
    await waitFor(() => expect(update).toHaveBeenCalledWith({ language: 'en' }));
  });

  it('goes back to the saved value when the server refuses', async () => {
    vi.spyOn(authApi, 'updatePreferences').mockRejectedValue(new ApiError(500, 'boom'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderUi();
    const toggle = await screen.findByTestId('profile-email-alerts');
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
    expect(toggle).not.toBeDisabled();
  });
});
