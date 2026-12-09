import { tokenStorage } from '../auth/tokenStorage';
import { API_BASE_URL } from './basePath';
import type { ProblemDetail } from '../../types/domain';

const BASE_URL = API_BASE_URL;

/** Fired when the session can no longer be renewed; AuthProvider logs the user out (C-04). */
export const AUTH_EXPIRED_EVENT = 'auth:expired';
/** Fired when another tab replaced the stored session; AuthProvider reloads it (C-04). */
export const AUTH_CHANGED_EVENT = 'auth:changed';

/**
 * Announce that this tab's session is over. `reason` tells a deliberate logout
 * (possibly in another tab) from an expiry, so only the latter shows a notice.
 */
function announceSessionEnd(): void {
  const reason = tokenStorage.wasLoggedOut() ? 'logout' : 'expired';
  window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT, { detail: { reason } }));
}

export class ApiError extends Error {
  status: number;
  data: unknown;
  /** Correlation id of the failed request (RFC 7807 `request_id` / X-Request-ID, C-10). */
  requestId?: string;
  /** RFC 7807 `title`, when the server sent one. */
  title?: string;
  /** The whole RFC 7807 body, when the response was one (C-11). */
  problem?: ProblemDetail;

  constructor(status: number, message: string, data?: unknown, requestId?: string) {
    super(message);
    this.status = status;
    this.data = data;
    this.requestId = requestId;
    this.name = 'ApiError';
  }
}

/**
 * ApiError for a non-OK response. The body is an RFC 7807 problem detail that keeps
 * `detail` (a string, or the field list of a 422); the request id comes from the
 * body or, for non-JSON errors (proxy pages), from the X-Request-ID header.
 */
async function errorFromResponse(response: Response): Promise<ApiError> {
  const data: unknown = await response.json().catch(() => ({}));
  const body = (typeof data === 'object' && data !== null ? data : {}) as {
    detail?: unknown;
    message?: unknown;
    title?: unknown;
    request_id?: unknown;
  };
  const detail = body.detail || body.message;
  const requestId =
    (typeof body.request_id === 'string' && body.request_id) || response.headers.get('X-Request-ID') || undefined;
  const error = new ApiError(
    response.status,
    typeof detail === 'string' && detail ? detail : `HTTP Error ${response.status}`,
    data,
    requestId,
  );
  if (typeof body.title === 'string') error.title = body.title;
  if (isProblemDetail(data)) error.problem = data;
  return error;
}

/** A body shaped like the server's `ProblemDetail` (not, say, a proxy error page). */
function isProblemDetail(data: unknown): data is ProblemDetail {
  if (typeof data !== 'object' || data === null) return false;
  const body = data as Record<string, unknown>;
  return typeof body.status === 'number' && typeof body.title === 'string';
}

interface RequestOptions extends RequestInit {
  params?: Record<string, string | number | boolean | undefined>;
  /** Internal: the request belongs to the running session change, so it must not wait for it. */
  partOfSessionChange?: boolean;
}

function buildUrl(endpoint: string, params?: RequestOptions['params']): string {
  let url = `${BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  if (params) {
    const query = Object.entries(params)
      .filter(([, val]) => val !== undefined && val !== null)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&');
    if (query) {
      url += (url.includes('?') ? '&' : '?') + query;
    }
  }
  return url;
}

/**
 * Endpoints that must never trigger a renewal: a 401 there means bad credentials
 * (login/register), a spent refresh token (refresh) or nothing to renew (logout,
 * whose credential is the refresh token itself). /auth/me does renew (page reload).
 */
const NO_RENEW = /^\/?auth\/(login|register|refresh|logout)\b/;

export interface RefreshedTokens {
  access_token: string;
  refresh_token?: string;
}

/** POST /auth/refresh: the single place that knows the refresh contract. */
export async function requestTokenRefresh(refreshToken: string): Promise<RefreshedTokens> {
  let response: Response;
  try {
    response = await fetch(buildUrl('/auth/refresh'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
  } catch (error) {
    throw new ApiError(0, (error as Error).message || 'Network error');
  }
  if (!response.ok) {
    throw await errorFromResponse(response);
  }
  return (await response.json().catch(() => ({}))) as RefreshedTokens;
}

type RefreshOutcome =
  | { kind: 'ok'; token: string }
  | { kind: 'transient' }
  | { kind: 'ended' }
  | { kind: 'changed' };

/** Server detail for a refresh token that was already rotated (tab race or lost response). */
const REFRESH_REUSED_DETAIL = 'Refresh token already used';

/** How long to wait for another tab that won the refresh race to store its pair. */
const OTHER_TAB_GRACE_MS = 5000;

/** How long a cut-off rejection waits for another tab's password change to store its pair. */
const SESSION_CHANGE_GRACE_MS = 15000;
const SESSION_CHANGE_KEY = 'sm_session_change';

function setSessionChangeMarker(active: boolean): void {
  try {
    if (active) localStorage.setItem(SESSION_CHANGE_KEY, String(Date.now()));
    else localStorage.removeItem(SESSION_CHANGE_KEY);
  } catch {
    // Storage unavailable: only this tab is coordinated.
  }
}

/** True while another tab is changing the session (for at most 30 s); never this tab's own change. */
function otherTabChangingSession(): boolean {
  if (sessionChange) return false; // the marker is ours: nobody else will store a pair
  try {
    const since = Number(localStorage.getItem(SESSION_CHANGE_KEY));
    return !!since && Date.now() - since < 30000;
  } catch {
    return false;
  }
}

/** "sub@company" of a JWT, read without verifying (only to tell sessions apart). */
function tokenOwner(token: string | null): string | null {
  try {
    const payload = JSON.parse(atob((token ?? '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload?.sub != null ? `${payload.sub}@${payload.company_id}` : null;
  } catch {
    return null;
  }
}

/**
 * After our refresh was rejected as already used: another tab may have rotated the
 * same token first (its pair may still be on its way to storage). Its access token
 * is used only when it belongs to the same user and company.
 */
async function waitForOtherTab(usedRefresh: string, graceMs = OTHER_TAB_GRACE_MS): Promise<RefreshOutcome | null> {
  const owner = tokenOwner(usedRefresh);
  const deadline = Date.now() + graceMs;
  for (;;) {
    const current = tokenStorage.getRefreshToken();
    if (current && current !== usedRefresh) {
      const token = tokenStorage.getAccessToken();
      if (owner !== null && tokenOwner(current) === owner && token) return { kind: 'ok', token };
      return { kind: 'changed' };
    }
    if (!current || Date.now() >= deadline) return null;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function performRefresh(): Promise<RefreshOutcome> {
  const usedRefresh = tokenStorage.getRefreshToken();
  if (!usedRefresh) {
    // Nothing to renew with (removed meanwhile): the session is over.
    tokenStorage.clearTokens();
    announceSessionEnd();
    return { kind: 'ended' };
  }
  try {
    const tokens = await requestTokenRefresh(usedRefresh);
    const current = tokenStorage.getRefreshToken();
    if (current !== usedRefresh) {
      // Storage changed while renewing: never overwrite it. Drop the pair we just got,
      // revoking only that token while the session lives on (never the whole family).
      if (current) revokeDroppedToken(tokens.refresh_token);
      const stored = tokenStorage.getAccessToken();
      if (current && stored && tokenOwner(current) !== null && tokenOwner(current) === tokenOwner(usedRefresh)) {
        // Same user (e.g. a password change stored a fresh pair): use it and retry.
        return { kind: 'ok', token: stored };
      }
      if (current) {
        window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
        return { kind: 'changed' };
      }
      // Logged out meanwhile (maybe in another tab): this tab must leave too. The pair just
      // received is revoked on its own: a token from before C-04 has no family the logout
      // could end, so it would otherwise stay valid (C-23). Never the family itself.
      revokeDroppedToken(tokens.refresh_token);
      announceSessionEnd();
      return { kind: 'ended' };
    }
    tokenStorage.setTokens(tokens.access_token, tokens.refresh_token);
    return { kind: 'ok', token: tokens.access_token };
  } catch (error) {
    const rejected = error instanceof ApiError && (error.status === 401 || error.status === 403);
    if (!rejected) {
      // Offline or server error: keep the session, the caller sees a network error (C-04).
      return { kind: 'transient' };
    }
    // Only an "already used" rejection can be another tab's race; an expired or
    // invalid token ends the session at once.
    // Wait for another tab's pair when this is a refresh race ("already used") or the
    // token was cut off by a password change still running in another tab.
    const reused = (error as ApiError).message === REFRESH_REUSED_DETAIL;
    if (reused || otherTabChangingSession()) {
      const fromOtherTab = await waitForOtherTab(usedRefresh, reused ? OTHER_TAB_GRACE_MS : SESSION_CHANGE_GRACE_MS);
      if (fromOtherTab) {
        if (fromOtherTab.kind === 'changed') window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
        return fromOtherTab;
      }
    }
    const current = tokenStorage.getRefreshToken();
    if (current && current !== usedRefresh) {
      const stored = tokenStorage.getAccessToken();
      if (stored && sameSessionOwner(current, usedRefresh)) {
        // The same user stored a new pair meanwhile (e.g. a password change): retry with it.
        return { kind: 'ok', token: stored };
      }
      // Another user's session (another tab): reload it, keep it.
      window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
      return { kind: 'changed' };
    }
    if (current === usedRefresh) tokenStorage.clearTokens();
    announceSessionEnd();
    return { kind: 'ended' };
  }
}

/** One refresh shared by every request that hit a 401 at the same time. */
let refreshInFlight: Promise<RefreshOutcome> | null = null;

function refreshAccessToken(): Promise<RefreshOutcome> {
  if (!refreshInFlight) {
    refreshInFlight = performRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

/** A session change in progress (password change): its new pair replaces the current one. */
let sessionChange: Promise<unknown> | null = null;

/**
 * Run an operation that replaces the session tokens (e.g. a password change, which
 * cuts off every earlier token server-side). Requests that get a 401 meanwhile wait
 * for it and retry with the new pair instead of renewing with a cut-off token.
 */
export async function runSessionChange<T>(operation: (startedWith: string | null) => Promise<T>): Promise<T> {
  // Session changes run one after another; requests wait for the last one queued.
  const previous = sessionChange;
  const running = (async () => {
    if (previous) await previous;
    await settlePendingRefresh();
    return operation(tokenStorage.getRefreshToken());
  })();
  const tracked = running.catch(() => undefined);
  sessionChange = tracked;
  // Shared marker: other tabs whose tokens get cut off meanwhile wait for our new pair.
  setSessionChangeMarker(true);
  try {
    return await running;
  } finally {
    if (sessionChange === tracked) {
      sessionChange = null;
      setSessionChangeMarker(false);
    }
  }
}

/** Resolves once a renewal in progress has settled (see also settlePendingSessionChange). */
export async function settlePendingRefresh(): Promise<void> {
  if (refreshInFlight) await refreshInFlight.catch(() => undefined);
}

/** Resolves once a running session change (password change) has settled. */
export async function settlePendingSessionChange(): Promise<void> {
  if (sessionChange) await sessionChange;
}

/** Revoke one dropped refresh token without ending its session family (fire and forget). */
function revokeDroppedToken(refreshToken: string | undefined): void {
  if (!refreshToken) return;
  requestLogout(refreshToken, { onlyThisToken: true }).catch(() => undefined);
}

/**
 * POST /auth/logout: the single place that knows the logout contract (no access token
 * needed: the refresh token is the credential). `onlyThisToken` keeps the family alive.
 */
export async function requestLogout(
  refreshToken: string | null | undefined,
  options: { onlyThisToken?: boolean } = {},
): Promise<{ message: string }> {
  const body: Record<string, unknown> = refreshToken ? { refresh_token: refreshToken } : {};
  if (refreshToken && options.onlyThisToken) body.only_this_token = true;
  const response = await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify(body) });
  await throwIfNotOk(response);
  return (await response.json().catch(() => ({ message: '' }))) as { message: string };
}

/** True when both refresh tokens belong to the same user and company (a renewal, not a new login). */
export function sameSessionOwner(a: string | null, b: string | null): boolean {
  const owner = tokenOwner(a);
  return owner !== null && owner === tokenOwner(b);
}

/** Revoke a pair whose session was abandoned (it started its own family, so only it ends). */
export function revokeOrphanPair(refreshToken: string): void {
  requestLogout(refreshToken).catch(() => undefined);
}

/**
 * Authenticated fetch with the session renewal of C-04: on a 401 it retries with a
 * token renewed meanwhile, or renews once (shared) and retries. Returns the raw
 * Response (JSON or binary); throws ApiError only when no response is usable.
 */
export async function apiFetch(endpoint: string, options: RequestOptions = {}): Promise<Response> {
  const { params, headers, partOfSessionChange, ...customConfig } = options;
  const url = buildUrl(endpoint, params);

  const send = (token: string | null) => {
    // FormData (file uploads) sets its own multipart boundary: never force JSON on it.
    const isForm = typeof FormData !== 'undefined' && customConfig.body instanceof FormData;
    const reqHeaders: Record<string, string> = {
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      Accept: 'application/json',
      ...(headers as Record<string, string>),
    };
    if (token) {
      reqHeaders['Authorization'] = `Bearer ${token}`;
    }
    return fetch(url, { ...customConfig, headers: reqHeaders });
  };

  try {
    const sentToken = tokenStorage.getAccessToken();
    const sentRefresh = tokenStorage.getRefreshToken();
    let response = await send(sentToken);

    if (response.status === 401 && !NO_RENEW.test(endpoint) && sessionChange && !partOfSessionChange) {
      await sessionChange;
    }

    if (response.status === 401 && !NO_RENEW.test(endpoint) && !tokenStorage.getRefreshToken()) {
      // No refresh token left (another tab logged out, a session change that ended the
      // session, or nothing to renew with): this tab's session is over too.
      tokenStorage.clearTokens();
      announceSessionEnd();
      throw new ApiError(401, 'Session expired', { sessionEnded: true });
    }

    if (response.status === 401 && !NO_RENEW.test(endpoint) && tokenStorage.getRefreshToken()) {
      const stored = tokenStorage.getAccessToken();
      if (stored && stored !== sentToken) {
        if (!sameSessionOwner(tokenStorage.getRefreshToken(), sentRefresh)) {
          // Another user signed in meanwhile (another tab): never replay as them.
          window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
          throw new ApiError(401, 'Session expired', { sessionEnded: true });
        }
        // Another request already renewed the same session: retry with it, and
        // renew below if that token is rejected too.
        response = await send(stored);
        if (response.status !== 401) return response;
      }
      const outcome = await refreshAccessToken();
      if (outcome.kind === 'ok') {
        response = await send(outcome.token);
      } else if (outcome.kind === 'transient') {
        throw new ApiError(0, 'Network error');
      } else {
        // The session is over or was replaced (AuthProvider redirects or reloads):
        // mark the error so screens do not show their own failure toast.
        throw new ApiError(401, 'Session expired', { sessionEnded: true });
      }
    }
    return response;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    // No HTTP response at all (offline, DNS, timeout, CORS): status 0, never a fake 500.
    throw new ApiError(0, (error as Error).message || 'Network error');
  }
}

/** Raise an ApiError for a non-OK response, using the server detail when present. */
export async function throwIfNotOk(response: Response): Promise<void> {
  if (response.ok) return;
  throw await errorFromResponse(response);
}

export async function apiClient<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const response = await apiFetch(endpoint, options);
  if (response.status === 204) {
    return {} as T;
  }
  await throwIfNotOk(response);
  return (await response.json().catch(() => ({}))) as T;
}
