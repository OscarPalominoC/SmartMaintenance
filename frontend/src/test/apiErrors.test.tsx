/** C-05 / H-02: API failures must be visible, never turned into fake success. */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import i18n from '../lib/i18n';
import { ApiError } from '../lib/api/client';
import { apiErrorKey, apiErrorMessage } from '../lib/api/apiErrors';
import { ErrorState } from '../components/ui/FeedbackStates';
import es from '../lib/i18n/locales/es.json';
import en from '../lib/i18n/locales/en.json';

describe('apiErrorKey', () => {
  it.each([
    [401, 'common.errors.unauthorized'],
    [403, 'common.errors.forbidden'],
    [404, 'common.errors.notFound'],
    [409, 'common.errors.conflict'],
    [410, 'common.errors.notFound'],
    [422, 'common.errors.validation'],
    [400, 'common.errors.validation'],
    [500, 'common.errors.server'],
    [503, 'common.errors.server'],
  ])('maps HTTP %i to %s', (status, key) => {
    expect(apiErrorKey(new ApiError(status, 'x'))).toBe(key);
  });

  it('maps "no HTTP response" (status 0 from apiClient) to the network key', () => {
    expect(apiErrorKey(new ApiError(0, 'Failed to fetch'))).toBe('common.errors.network');
  });

  it('maps bugs in our own code (non-ApiError) to "unexpected", never to "check your connection"', () => {
    expect(apiErrorKey(new TypeError('Cannot read properties of undefined'))).toBe('common.errors.unexpected');
  });

  it('every key exists in es and en', () => {
    for (const locale of [es, en]) {
      for (const key of ['unauthorized', 'forbidden', 'notFound', 'conflict', 'validation', 'server', 'network', 'loadFailed', 'retry'] as const) {
        expect((locale.common as unknown as { errors: Record<string, string> }).errors[key]).toBeTruthy();
      }
    }
  });
});

describe('apiErrorMessage', () => {
  it('uses the readable server detail for business-rule errors (400/409)', () => {
    const t = i18n.getFixedT('es');
    expect(apiErrorMessage(new ApiError(409, 'Equipment code already exists', { detail: 'Equipment code already exists' }), t)).toBe('Equipment code already exists');
  });

  it('never exposes technical text for other errors', () => {
    const t = i18n.getFixedT('es');
    expect(apiErrorMessage(new ApiError(500, 'Traceback (most recent call last)...'), t)).toBe(t('common.errors.server'));
    expect(apiErrorMessage(new ApiError(403, 'Not allowed'), t)).toBe(t('common.errors.forbidden'));
  });
});

describe('ErrorState', () => {
  it('is translated (no hardcoded Spanish defaults)', async () => {
    await i18n.changeLanguage('en');
    render(<ErrorState onRetry={() => {}} />);
    expect(screen.getByText(en.common.errors.loadFailed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: en.common.errors.retry })).toBeInTheDocument();
    await i18n.changeLanguage('es');
  });
});

describe('apiErrorKey for other HTTP statuses (C-05 review)', () => {
  it.each([
    [413, 'common.errors.tooLarge'],
    [429, 'common.errors.tooManyRequests'],
    [405, 'common.errors.unexpected'],
  ])('maps HTTP %i to %s (never "check your connection")', (status, key) => {
    expect(apiErrorKey(new ApiError(status, 'x'))).toBe(key);
  });
});

describe('useApiErrorToast', () => {
  it('keeps a stable identity when the language changes (no data reloads)', async () => {
    const { renderHook } = await import('@testing-library/react');
    const { useApiErrorToast } = await import('../lib/api/apiErrors');
    const { ToastProvider } = await import('../app/providers/ToastProvider');
    const wrapper = ({ children }: { children: React.ReactNode }) => <ToastProvider>{children}</ToastProvider>;
    const { result, rerender } = renderHook(() => useApiErrorToast(), { wrapper });
    const first = result.current;
    await i18n.changeLanguage('en');
    rerender();
    expect(result.current).toBe(first);
    await i18n.changeLanguage('es');
  });
});
