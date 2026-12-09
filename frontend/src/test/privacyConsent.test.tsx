/**
 * Final review: the selfie is sensitive data (Ley 1581 de 2012). The reviewer must accept
 * the processing notice before approving, the request says so (consent=true, which the
 * server audits), and the privacy notice is a public page linked where data is collected.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { workOrdersApi } from '../lib/api/services';
import { tokenStorage } from '../lib/auth/tokenStorage';
import { ReviewWorkOrderModal } from '../features/maintenance/components/ReviewWorkOrderModal';
import type { WorkOrder, WorkOrderApproval } from '../types/domain';
import { mockRoleSession } from './fixtures/authSession';
import { mockSampleApi, SAMPLE_WORK_ORDERS } from './fixtures/sampleApi';
import { formatDate } from '../lib/utils/formatters';
import { PRIVACY_NOTICE_VERSION } from '../features/legal/privacyNotice';

vi.mock('../components/forms/SignaturePad', () => ({
  SignaturePad: ({ onSave }: { onSave: (data: string) => void }) => (
    <button type="button" data-testid="mock-sign" onClick={() => onSave('data:image/png;base64,iVBORw0KGgo=')}>
      sign
    </button>
  ),
}));
vi.mock('../features/maintenance/components/SelfieCapture', () => ({
  SelfieCapture: ({ onCapture }: { onCapture: (photo: Blob | null) => void }) => (
    <button type="button" data-testid="mock-selfie" onClick={() => onCapture(new Blob(['selfie'], { type: 'image/jpeg' }))}>
      selfie
    </button>
  ),
}));

const providers = (ui: React.ReactNode) => (
  <ThemeProvider>
    <AuthProvider>
      <ToastProvider>{ui}</ToastProvider>
    </AuthProvider>
  </ThemeProvider>
);

const inReview = { ...SAMPLE_WORK_ORDERS[0], status: 'IN_REVIEW' } as WorkOrder;

beforeEach(async () => {
  await i18n.changeLanguage('es');
});
afterEach(() => {
  vi.restoreAllMocks();
  tokenStorage.clearTokens();
});

describe('selfie consent', () => {
  it('approval waits for the reviewer to accept the notice, which links to the privacy page', async () => {
    mockSampleApi();
    vi.spyOn(workOrdersApi, 'getEvidences').mockResolvedValue([]);
    vi.spyOn(workOrdersApi, 'getReviews').mockResolvedValue([]);
    mockRoleSession(7, 'SUPERVISOR', {
      WORK_ORDERS: { read: true, write: true, approve: true },
      SIGNATURES: { read: true, write: true, approve: true },
    });
    const approve = vi.spyOn(workOrdersApi, 'approve').mockResolvedValue({
      ...inReview, status: 'COMPLETED', next_maintenance: null,
    } as WorkOrderApproval);
    render(providers(<BrowserRouter><ReviewWorkOrderModal order={inReview} onClose={vi.fn()} onDone={vi.fn()} /></BrowserRouter>));
    fireEvent.click(await screen.findByTestId('review-choose-approve'));
    fireEvent.click(screen.getByTestId('mock-sign'));
    fireEvent.click(screen.getByTestId('mock-selfie'));
    const confirm = screen.getByTestId('review-approve-btn');
    expect(confirm).toBeDisabled();
    const link = screen.getByRole('link', { name: i18n.t('privacy.linkText') });
    expect(link).toHaveAttribute('href', '/privacy');
    expect(link).toHaveAttribute('target', '_blank');
    fireEvent.click(screen.getByTestId('selfie-consent-checkbox'));
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(approve).toHaveBeenCalledTimes(1));
  });

  it('the approval request carries consent=true', async () => {
    tokenStorage.setTokens('t', 'r');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ...inReview, status: 'COMPLETED', next_maintenance: null }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      }),
    );
    await workOrdersApi.approve(1, new Blob(['s'], { type: 'image/png' }), new Blob(['f'], { type: 'image/jpeg' }));
    const body = fetchSpy.mock.calls[0][1]?.body as FormData;
    expect(body.get('consent')).toBe('true');
  });
});

describe('privacy notice page', () => {
  const renderAt = async (path: string) => {
    const { AppRouter } = await import('../app/router');
    return render(providers(<MemoryRouter initialEntries={[path]}><AppRouter /></MemoryRouter>));
  };

  it.each(['es', 'en'])('is public and explains the selfie in %s', async (lang) => {
    await i18n.changeLanguage(lang);
    await renderAt('/privacy');
    expect(await screen.findByRole('heading', { level: 1, name: i18n.t('privacy.title') })).toBeInTheDocument();
    expect(screen.getByText(i18n.t('privacy.selfie.title'))).toBeInTheDocument();
    expect(screen.getByText(i18n.t('privacy.version', { date: formatDate(PRIVACY_NOTICE_VERSION) }))).toBeInTheDocument();
  });

  it('the registration form asks to authorize the processing under that policy, with no dead terms link', async () => {
    await renderAt('/register');
    const link = await screen.findByRole('link', { name: i18n.t('privacy.linkText') });
    expect(link).toHaveAttribute('href', '/privacy');
    expect(screen.getByText(i18n.t('auth.register.consentText'), { exact: false })).toBeInTheDocument();
    expect(document.querySelector('a[href="/terms"]')).toBeNull();
  });
});
