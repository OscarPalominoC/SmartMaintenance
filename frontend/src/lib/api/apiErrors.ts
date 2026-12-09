/**
 * Shared translation of API failures into user-facing messages (C-05 / H-02).
 *
 * Pages must surface failures with these helpers instead of swallowing them or
 * inserting mock data: a 403 or 422 has to be visible to the user.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { ApiError } from './client';
import { useToast } from '../../app/providers/ToastProvider';

export type ApiErrorKey =
  | 'common.errors.unauthorized'
  | 'common.errors.forbidden'
  | 'common.errors.notFound'
  | 'common.errors.conflict'
  | 'common.errors.validation'
  | 'common.errors.server'
  | 'common.errors.network'
  | 'common.errors.tooLarge'
  | 'common.errors.tooManyRequests'
  | 'common.errors.unexpected';

/** i18n key for an error thrown by `apiClient` (or any other failure). */
export function apiErrorKey(error: unknown): ApiErrorKey {
  // A non-ApiError is a bug in our own code, not a connectivity problem.
  if (!(error instanceof ApiError)) return 'common.errors.unexpected';
  // status 0 = the request never got an HTTP response (see apiClient).
  if (error.status === 0) return 'common.errors.network';
  switch (error.status) {
    case 401:
      return 'common.errors.unauthorized';
    case 403:
      return 'common.errors.forbidden';
    case 404:
    case 410:
      return 'common.errors.notFound';
    case 409:
      return 'common.errors.conflict';
    case 400:
    case 422:
      return 'common.errors.validation';
    case 413:
      return 'common.errors.tooLarge';
    case 429:
      return 'common.errors.tooManyRequests';
    default:
      // The server did answer: never blame the user's connection for an HTTP status.
      return error.status >= 500 ? 'common.errors.server' : 'common.errors.unexpected';
  }
}

/**
 * Message to show: the server's readable `detail` for business-rule errors
 * (400/409, e.g. "Equipment code already exists"), a translated text otherwise
 * (never stack traces or technical details).
 */
export function apiErrorMessage(error: unknown, t: TFunction): string {
  if (error instanceof ApiError && (error.status === 400 || error.status === 409)) {
    // Only a plain-string server detail is shown verbatim (never "[object Object]").
    const detail = (error.data as { detail?: unknown } | undefined)?.detail;
    if (typeof detail === 'string' && detail) return detail;
  }
  const message = t(apiErrorKey(error));
  // A server failure shows the reference code to quote when reporting it (C-10).
  if (error instanceof ApiError && error.status >= 500 && error.requestId) {
    return `${message} ${t('common.errors.reference', { id: error.requestId })}`;
  }
  return message;
}

/** True for a 403: used to treat optional lists the role may not read as empty. */
export function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

/** First rejection reason of a settled batch, so one outage shows one toast. */
export function firstRejection(results: PromiseSettledResult<unknown>[]): unknown {
  const rejected = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  return rejected ? rejected.reason : undefined;
}

/** True for the 401 of a request whose session could not be renewed (C-04). */
export function isSessionEnded(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 401) return false;
  const data = error.data;
  return typeof data === 'object' && data !== null && (data as { sessionEnded?: unknown }).sessionEnded === true;
}

/**
 * Hook: show an API failure as an error toast.
 *
 * The returned function keeps the same identity across renders and language
 * changes (it reads `t` from a ref), so pages can list it in effect/callback
 * dependencies without reloading data when the UI language switches.
 */
export function useApiErrorToast(): (error: unknown) => void {
  const { t } = useTranslation();
  const { error: showError } = useToast();
  const latest = useRef({ t, showError });
  useEffect(() => {
    latest.current = { t, showError };
  }, [t, showError]);
  return useCallback((error: unknown) => {
    console.error(error);
    // The login page already explains an ended session.
    if (isSessionEnded(error)) return;
    const { t: translate, showError: show } = latest.current;
    show(apiErrorMessage(error, translate), translate('common.error'));
  }, []);
}
