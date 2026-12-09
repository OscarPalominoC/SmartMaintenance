import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ApiError, apiClient } from '../lib/api/client';
import { tokenStorage } from '../lib/auth/tokenStorage';
import { AuthProvider, useAuth } from '../app/providers/AuthProvider';
import { authApi, companyApi } from '../lib/api/services';
import i18n from '../lib/i18n';
import es from '../lib/i18n/locales/es.json';
import en from '../lib/i18n/locales/en.json';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const isRefresh = (input: RequestInfo | URL) => String(input).endsWith('/auth/refresh');

/** Unsigned JWT-shaped token: the client only reads the subject/tenant claims. */
const fakeJwt = (sub: number, company: number, nonce: string) =>
  `h.${btoa(JSON.stringify({ sub: String(sub), company_id: company, type: 'refresh', jti: nonce }))}.s`;
const OLD_R = fakeJwt(1, 1, 'old');
const TAB_B_R = fakeJwt(1, 1, 'tab-b');
const OTHER_USER_R = fakeJwt(2, 1, 'other-user');

describe('C-04: apiClient renews the access token once on 401', () => {
  beforeEach(() => tokenStorage.setTokens('old-access', OLD_R));
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
  });

  it('401 → refresh → retries the original request with the new token', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (isRefresh(input)) return json(200, { access_token: 'new-access', refresh_token: 'new-refresh' });
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      return auth === 'Bearer new-access' ? json(200, { ok: true }) : json(401, { detail: 'expired' });
    });

    await expect(apiClient('/equipment')).resolves.toEqual({ ok: true });
    expect(tokenStorage.getAccessToken()).toBe('new-access');
    expect(tokenStorage.getRefreshToken()).toBe('new-refresh');
    const refreshCall = fetchMock.mock.calls.find(([input]) => isRefresh(input));
    expect(JSON.parse(String(refreshCall?.[1]?.body))).toEqual({ refresh_token: OLD_R });
  });

  it('concurrent 401s share a single refresh', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (isRefresh(input)) {
        await new Promise((r) => setTimeout(r, 10));
        return json(200, { access_token: 'new-access', refresh_token: 'new-refresh' });
      }
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      return auth === 'Bearer new-access' ? json(200, { ok: true }) : json(401, { detail: 'expired' });
    });

    await Promise.all([apiClient('/a'), apiClient('/b'), apiClient('/c')]);
    expect(fetchMock.mock.calls.filter(([input]) => isRefresh(input))).toHaveLength(1);
  });

  it('a failed refresh clears the session and announces auth:expired', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      isRefresh(input) ? json(401, { detail: 'Invalid or expired refresh token' }) : json(401, { detail: 'expired' }),
    );
    const expired = vi.fn();
    window.addEventListener('auth:expired', expired);

    const error = await apiClient('/equipment').catch((e: unknown) => e);
    window.removeEventListener('auth:expired', expired);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(401);
    expect(tokenStorage.getAccessToken()).toBeNull();
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('does not try to refresh for /auth/* endpoints (e.g. wrong password on login)', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(401, { detail: 'Invalid email or password' }));
    await expect(apiClient('/auth/login', { method: 'POST' })).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(tokenStorage.getAccessToken()).toBe('old-access');
  });

  it('retries only once: a second 401 after refreshing is returned as is', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      isRefresh(input) ? json(200, { access_token: 'new-access', refresh_token: 'new-refresh' }) : json(401, { detail: 'nope' }),
    );
    await expect(apiClient('/equipment')).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(3); // original, refresh, single retry
  });

  it('without a refresh token a 401 is returned without calling /auth/refresh', async () => {
    tokenStorage.clearTokens();
    tokenStorage.setTokens('old-access');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(401, { detail: 'expired' }));
    await expect(apiClient('/equipment')).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('if another tab already rotated the tokens, it keeps the session instead of logging out', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (isRefresh(input)) {
        // The other tab won the race: our refresh token is now spent.
        tokenStorage.setTokens('tab-b-access', TAB_B_R);
        return json(401, { detail: 'Refresh token already used' });
      }
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      return auth === 'Bearer tab-b-access' ? json(200, { ok: true }) : json(401, { detail: 'expired' });
    });
    await expect(apiClient('/equipment')).resolves.toEqual({ ok: true });
    expect(tokenStorage.getRefreshToken()).toBe(TAB_B_R);
  });
});

describe('C-04 review: renewal edge cases', () => {
  beforeEach(() => tokenStorage.setTokens('old-access', OLD_R));
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
  });

  it('/auth/me renews the token (page reload after the access token expired)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (isRefresh(input)) return json(200, { access_token: 'new-access', refresh_token: 'new-refresh' });
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      return auth === 'Bearer new-access' ? json(200, { id: 1 }) : json(401, { detail: 'expired' });
    });
    await expect(apiClient('/auth/me')).resolves.toEqual({ id: 1 });
  });

  it('logout never triggers a refresh (the refresh token is its credential)', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(401, { detail: 'x' }));
    await apiClient('/auth/logout', { method: 'POST' }).catch(() => undefined);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['offline', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['server error', () => Promise.resolve(json(503, { detail: 'down' }))],
  ])('a transient refresh failure (%s) keeps the session and reports a network error', async (_label, refreshResult) => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      isRefresh(input) ? refreshResult() : json(401, { detail: 'expired' }),
    );
    const expired = vi.fn();
    window.addEventListener('auth:expired', expired);
    const error = await apiClient('/equipment').catch((e: unknown) => e);
    window.removeEventListener('auth:expired', expired);
    expect((error as ApiError).status).toBe(0);
    expect(tokenStorage.getRefreshToken()).toBe(OLD_R);
    expect(expired).not.toHaveBeenCalled();
  });

  it('waits briefly for another tab that is still storing the rotated tokens', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (isRefresh(input)) {
        // The other tab's refresh committed first; it stores its pair a moment later.
        setTimeout(() => tokenStorage.setTokens('tab-b-access', TAB_B_R), 50);
        return json(401, { detail: 'Refresh token already used' });
      }
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      return auth === 'Bearer tab-b-access' ? json(200, { ok: true }) : json(401, { detail: 'expired' });
    });
    await expect(apiClient('/equipment')).resolves.toEqual({ ok: true });
  });

  it('authApi.refresh and the automatic renewal share the same request', async () => {
    const { requestTokenRefresh } = await import('../lib/api/client');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, { access_token: 'a', refresh_token: 'b' }));
    await expect(requestTokenRefresh('r1')).resolves.toEqual({ access_token: 'a', refresh_token: 'b' });
    const { authApi: auth } = await import('../lib/api/services');
    await auth.refresh('r2');
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { refresh_token: 'r1' },
      { refresh_token: 'r2' },
    ]);
  });
});

describe('C-04 third review: logout and other tabs', () => {
  beforeEach(() => tokenStorage.setTokens('old-access', OLD_R));
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
  });

  it('a refresh that finishes after logout does not restore the session (the logout already ended the family)', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (isRefresh(input)) {
        tokenStorage.clearTokens(); // the user logged out while the refresh was in flight
        return json(200, { access_token: 'late-access', refresh_token: 'late-refresh' });
      }
      return json(401, { detail: 'expired' });
    });
    await apiClient('/equipment').catch(() => undefined);
    expect(tokenStorage.getAccessToken()).toBeNull();
    // The late pair is revoked alone (C-23), never with a request that ends the family.
    const logouts = fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/auth/logout'));
    expect(logouts.every(([, init]) => JSON.parse(String(init?.body)).only_this_token === true)).toBe(true);
  });

  it('never replays a request with the tokens of a different user signed in by another tab', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (isRefresh(input)) {
        tokenStorage.setTokens('other-user-access', OTHER_USER_R);
        return json(401, { detail: 'Refresh token already used' });
      }
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      return auth === 'Bearer other-user-access' ? json(200, { ok: true }) : json(401, { detail: 'expired' });
    });
    await expect(apiClient('/equipment', { method: 'PATCH' })).rejects.toMatchObject({ status: 401 });
    const replayed = fetchMock.mock.calls.filter(
      ([, init]) => (init?.headers as Record<string, string>)?.Authorization === 'Bearer other-user-access',
    );
    expect(replayed).toHaveLength(0);
    // The other tab's session is left alone.
    expect(tokenStorage.getRefreshToken()).toBe(OTHER_USER_R);
  });

  it('logout waits for a pending renewal and revokes the newest refresh token', async () => {
    let release: () => void = () => undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (isRefresh(input)) {
        await new Promise<void>((r) => (release = r));
        return json(200, { access_token: 'new-access', refresh_token: TAB_B_R });
      }
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      return auth === 'Bearer new-access' ? json(200, { id: 1, email: 'x@example.com', roles: [], permissions: {} }) : json(401, { detail: 'expired' });
    });
    const logoutSpy = vi.spyOn(authApi, 'logout').mockResolvedValue({ message: 'ok' });
    vi.spyOn(companyApi, 'getMe').mockResolvedValue({ id: 1 } as never);
    let doLogout: () => Promise<void> = async () => undefined;
    const Grab = () => {
      doLogout = useAuth().logout;
      return null;
    };
    render(
      <AuthProvider>
        <Grab />
      </AuthProvider>,
    );
    await new Promise((r) => setTimeout(r, 20)); // getMe hit 401, refresh pending
    const done = doLogout();
    release();
    await done;
    expect(logoutSpy).toHaveBeenCalledWith(TAB_B_R);
  });

  it('a deliberate logout clears the session-expired notice', async () => {
    tokenStorage.setTokens('a', OLD_R);
    vi.spyOn(authApi, 'getMe').mockResolvedValue({ id: 1, email: 'x@example.com', roles: [], permissions: {} } as never);
    vi.spyOn(companyApi, 'getMe').mockResolvedValue({ id: 1 } as never);
    vi.spyOn(authApi, 'logout').mockResolvedValue({ message: 'ok' });
    let ctx: ReturnType<typeof useAuth> | null = null;
    const Grab = () => {
      ctx = useAuth();
      return <div data-testid="state">{`${ctx.isAuthenticated}-${ctx.sessionExpired}`}</div>;
    };
    render(
      <AuthProvider>
        <Grab />
      </AuthProvider>,
    );
    // Every step waits for its end state (generous timeout: the suite runs in parallel workers).
    const settled = { timeout: 5000 };
    await screen.findByText('true-false', undefined, settled);
    // userRef (read by the expiry handler) is synced in an effect: flush it before expiring.
    await act(async () => {});
    act(() => {
      window.dispatchEvent(new Event('auth:expired'));
    });
    await screen.findByText('false-true', undefined, settled);
    await act(async () => {
      await ctx!.logout();
    });
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('false-false'), settled);
    expect(tokenStorage.getRefreshToken()).toBeNull();
  });
});

describe('C-04 fourth review', () => {
  beforeEach(() => tokenStorage.setTokens('old-access', OLD_R));
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
  });

  it('an expired refresh token ends the session at once (no wait for other tabs)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      isRefresh(input) ? json(401, { detail: 'Invalid or expired refresh token' }) : json(401, { detail: 'expired' }),
    );
    const started = Date.now();
    await apiClient('/equipment').catch(() => undefined);
    expect(Date.now() - started).toBeLessThan(500);
    expect(tokenStorage.getAccessToken()).toBeNull();
  });

  it('a 401 for a token another request already renewed just retries with the stored one', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      if (auth === 'Bearer old-access') {
        tokenStorage.setTokens('renewed-access', TAB_B_R); // renewed meanwhile by another request
        return json(401, { detail: 'expired' });
      }
      return auth === 'Bearer renewed-access' ? json(200, { ok: true }) : json(401, { detail: 'x' });
    });
    await expect(apiClient('/equipment')).resolves.toEqual({ ok: true });
    expect(fetchMock.mock.calls.filter(([input]) => isRefresh(input))).toHaveLength(0);
  });

  it('another user signed in by another tab reloads the session instead of announcing expiry', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (isRefresh(input)) {
        tokenStorage.setTokens('other-user-access', OTHER_USER_R);
        return json(401, { detail: 'Refresh token already used' });
      }
      return json(401, { detail: 'expired' });
    });
    const expired = vi.fn();
    const changed = vi.fn();
    window.addEventListener('auth:expired', expired);
    window.addEventListener('auth:changed', changed);
    await apiClient('/equipment').catch(() => undefined);
    window.removeEventListener('auth:expired', expired);
    window.removeEventListener('auth:changed', changed);
    expect(expired).not.toHaveBeenCalled();
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('report downloads renew an expired access token like any other call', async () => {
    const createUrl = vi.fn(() => 'blob:x');
    Object.assign(window.URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (isRefresh(input)) return json(200, { access_token: 'new-access', refresh_token: TAB_B_R });
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      return auth === 'Bearer new-access'
        ? new Response('pdf', { status: 200, headers: { 'Content-Type': 'application/pdf' } })
        : json(401, { detail: 'expired' });
    });
    const { reportsApi } = await import('../lib/api/services');
    await reportsApi.download(7);
    expect(createUrl).toHaveBeenCalledTimes(1);
  });

  it('changing the password stores the fresh pair returned for this device', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(200, { message: 'Password updated successfully', access_token: 'pw-access', refresh_token: TAB_B_R, token_type: 'bearer' }),
    );
    const { usersApi } = await import('../lib/api/services');
    await usersApi.changePassword({ current_password: 'a', new_password: 'b' });
    expect(tokenStorage.getAccessToken()).toBe('pw-access');
    expect(tokenStorage.getRefreshToken()).toBe(TAB_B_R);
  });
});

describe('C-04 fifth review', () => {
  beforeEach(() => tokenStorage.setTokens('old-access', OLD_R));
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
  });

  it('tokens of the same user stored during the renewal (e.g. password change) are used, not a silent failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (isRefresh(input)) {
        tokenStorage.setTokens('pw-access', TAB_B_R); // changePassword stored its pair meanwhile
        return json(200, { access_token: 'late-access', refresh_token: fakeJwt(1, 1, 'late') });
      }
      if (String(input).endsWith('/auth/logout')) return json(200, { message: 'ok' });
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      return auth === 'Bearer pw-access' ? json(200, { ok: true }) : json(401, { detail: 'expired' });
    });
    await expect(apiClient('/equipment')).resolves.toEqual({ ok: true });
    expect(tokenStorage.getAccessToken()).toBe('pw-access');
  });

  it('a 401 after another tab logged out ends this tab too', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      tokenStorage.clearTokens(); // the other tab logged out
      return json(401, { detail: 'Invalid or expired token' });
    });
    const expired = vi.fn();
    window.addEventListener('auth:expired', expired);
    const { isSessionEnded } = await import('../lib/api/apiErrors');
    const error = await apiClient('/equipment').catch((e: unknown) => e);
    window.removeEventListener('auth:expired', expired);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(isSessionEnded(error)).toBe(true);
  });
});

describe('C-04 sixth review', () => {
  beforeEach(() => tokenStorage.setTokens('old-access', OLD_R));
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
  });

  it('requests that get 401 while the password is being changed wait for the new pair', async () => {
    let releasePassword: () => void = () => undefined;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/users/me/password')) {
        await new Promise<void>((r) => (releasePassword = r));
        return json(200, { message: 'ok', access_token: 'pw-access', refresh_token: TAB_B_R, token_type: 'bearer' });
      }
      if (isRefresh(input)) return json(401, { detail: 'Invalid or expired refresh token' }); // cut off
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      return auth === 'Bearer pw-access' ? json(200, { ok: true }) : json(401, { detail: 'Invalid or expired token' });
    });
    const expired = vi.fn();
    window.addEventListener('auth:expired', expired);
    const { usersApi } = await import('../lib/api/services');
    const change = usersApi.changePassword({ current_password: 'a', new_password: 'b' });
    await new Promise((r) => setTimeout(r, 10));
    const parallel = apiClient('/work-orders');
    await new Promise((r) => setTimeout(r, 10));
    releasePassword();
    await change;
    await expect(parallel).resolves.toEqual({ ok: true });
    window.removeEventListener('auth:expired', expired);
    expect(expired).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls.filter(([input]) => isRefresh(input))).toHaveLength(0);
  });
});

describe('C-04 seventh review', () => {
  beforeEach(() => tokenStorage.setTokens('old-access', OLD_R));
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
  });

  it('changing the password with an expired access token renews and completes (no self-wait)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (isRefresh(input)) return json(200, { access_token: 'new-access', refresh_token: TAB_B_R });
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      if (auth !== 'Bearer new-access') return json(401, { detail: 'expired' });
      return json(200, { message: 'ok', access_token: 'pw-access', refresh_token: fakeJwt(1, 1, 'pw'), token_type: 'bearer' });
    });
    const { usersApi } = await import('../lib/api/services');
    const done = usersApi.changePassword({ current_password: 'a', new_password: 'b' });
    const outcome = await Promise.race([done.then(() => 'done'), new Promise((r) => setTimeout(() => r('hung'), 1000))]);
    expect(outcome).toBe('done');
    expect(tokenStorage.getAccessToken()).toBe('pw-access');
  });

  it('a late pair of the same user is dropped without calling /auth/logout', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (isRefresh(input)) {
        tokenStorage.setTokens('winner-access', TAB_B_R); // the other tab won
        return json(200, { access_token: 'grace-access', refresh_token: fakeJwt(1, 1, 'grace') });
      }
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      return auth === 'Bearer winner-access' ? json(200, { ok: true }) : json(401, { detail: 'expired' });
    });
    await expect(apiClient('/equipment')).resolves.toEqual({ ok: true });
    // The dropped pair is revoked alone (only_this_token), never the whole family.
    const logoutCall = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/auth/logout'));
    expect(JSON.parse(String(logoutCall?.[1]?.body))).toEqual({
      refresh_token: fakeJwt(1, 1, 'grace'),
      only_this_token: true,
    });
  });

  it('setTokens without a refresh token removes the previous one (no stale session identity)', () => {
    tokenStorage.setTokens('a', OLD_R);
    tokenStorage.setTokens('b');
    expect(tokenStorage.getRefreshToken()).toBeNull();
  });
});

describe('C-04 eighth review', () => {
  beforeEach(() => tokenStorage.setTokens('old-access', OLD_R));
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
  });

  it('never retries with a stored token of another user (shortcut path)', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      if (auth === 'Bearer old-access') {
        tokenStorage.setTokens('user2-access', OTHER_USER_R); // another tab signed in as user 2
        return json(401, { detail: 'expired' });
      }
      return json(200, { ok: true });
    });
    const changed = vi.fn();
    window.addEventListener('auth:changed', changed);
    await expect(apiClient('/work-orders', { method: 'POST' })).rejects.toMatchObject({ status: 401 });
    window.removeEventListener('auth:changed', changed);
    const asUser2 = fetchMock.mock.calls.filter(
      ([, init]) => (init?.headers as Record<string, string>)?.Authorization === 'Bearer user2-access',
    );
    expect(asUser2).toHaveLength(0);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('a password change answered after logout does not sign the user back in', async () => {
    let release: () => void = () => undefined;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).endsWith('/users/me/password')) {
        await new Promise<void>((r) => (release = r));
        return json(200, { message: 'ok', access_token: 'pw-access', refresh_token: fakeJwt(1, 1, 'pw'), token_type: 'bearer' });
      }
      return json(200, { message: 'ok' });
    });
    const { usersApi } = await import('../lib/api/services');
    const change = usersApi.changePassword({ current_password: 'a', new_password: 'b' });
    await new Promise((r) => setTimeout(r, 10));
    tokenStorage.clearTokens(); // the user logged out meanwhile
    release();
    await change.catch(() => undefined);
    expect(tokenStorage.getAccessToken()).toBeNull();
    // The orphan pair (its own new family) is revoked.
    const logoutCall = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/auth/logout'));
    expect(JSON.parse(String(logoutCall?.[1]?.body))).toEqual({ refresh_token: fakeJwt(1, 1, 'pw') });
  });

  it('a pair renewed after storage was emptied is revoked, even from a pre-C-04 token (C-23)', async () => {
    // A token issued before C-04 has no session family: the other tab's logout could not
    // end it, so the pair this renewal produced would stay valid for its lifetime.
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (isRefresh(input)) {
        tokenStorage.clearTokens(); // logged out meanwhile
        return json(200, { access_token: 'late', refresh_token: fakeJwt(1, 1, 'late') });
      }
      if (String(input).endsWith('/auth/logout')) return json(200, { message: 'ok' });
      return json(401, { detail: 'expired' });
    });
    await apiClient('/equipment').catch(() => undefined);
    const logoutCall = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/auth/logout'));
    // Revoked on its own (only_this_token): no family is ended from here.
    expect(JSON.parse(String(logoutCall?.[1]?.body))).toEqual({ refresh_token: fakeJwt(1, 1, 'late'), only_this_token: true });
    expect(tokenStorage.getRefreshToken()).toBeNull();
  });

  it('another tab signing out during a renewal ends this tab too', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (isRefresh(input)) {
        tokenStorage.clearTokens();
        return json(200, { access_token: 'late', refresh_token: fakeJwt(1, 1, 'late') });
      }
      return json(401, { detail: 'expired' });
    });
    const expired = vi.fn();
    window.addEventListener('auth:expired', expired);
    await apiClient('/equipment').catch(() => undefined);
    window.removeEventListener('auth:expired', expired);
    expect(expired).toHaveBeenCalledTimes(1);
  });
});

describe('C-04 ninth review', () => {
  beforeEach(() => tokenStorage.setTokens('old-access', OLD_R));
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
  });

  it('a 401 sent without any token after another tab logged out ends this tab', async () => {
    tokenStorage.clearTokens();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(401, { detail: 'Not authenticated' }));
    const expired = vi.fn();
    window.addEventListener('auth:expired', expired);
    const { isSessionEnded } = await import('../lib/api/apiErrors');
    const error = await apiClient('/work-orders', { method: 'POST' }).catch((e: unknown) => e);
    window.removeEventListener('auth:expired', expired);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(isSessionEnded(error)).toBe(true);
  });

  it('a rejected renewal while the same user stored a new pair retries instead of dropping the request', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (isRefresh(input)) {
        tokenStorage.setTokens('pw-access', TAB_B_R); // the same user's password change in another tab
        return json(401, { detail: 'Invalid or expired refresh token' });
      }
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      return auth === 'Bearer pw-access' ? json(200, { saved: true }) : json(401, { detail: 'expired' });
    });
    await expect(apiClient('/work-orders', { method: 'POST' })).resolves.toEqual({ saved: true });
  });

  it('two overlapping session changes: requests wait until the last one finishes', async () => {
    const { runSessionChange, settlePendingSessionChange } = await import('../lib/api/client');
    let releaseFirst: () => void = () => undefined;
    let releaseSecond: () => void = () => undefined;
    const first = runSessionChange(() => new Promise<void>((r) => (releaseFirst = r)));
    await new Promise((r) => setTimeout(r, 5));
    const second = runSessionChange(() => new Promise<void>((r) => (releaseSecond = r)));
    await new Promise((r) => setTimeout(r, 5));
    releaseFirst();
    await first;
    let settled = false;
    const waiting = settlePendingSessionChange().then(() => (settled = true));
    await new Promise((r) => setTimeout(r, 20));
    expect(settled).toBe(false);
    releaseSecond();
    await second;
    await waiting;
    expect(settled).toBe(true);
  });
});

describe('C-04 ninth review: AuthProvider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
  });

  it('auth:changed during login does not make the login fail', async () => {
    const pending: Array<() => void> = [];
    const releaseMe = () => pending.splice(0).forEach((resolve) => resolve());
    vi.spyOn(authApi, 'getMe').mockImplementation(
      () => new Promise((r) => pending.push(() => r({ id: 1, email: 'x@example.com', roles: [], permissions: {} } as never))),
    );
    vi.spyOn(companyApi, 'getMe').mockResolvedValue({ id: 1 } as never);
    let ctx: ReturnType<typeof useAuth> | null = null;
    const Grab = () => {
      ctx = useAuth();
      return null;
    };
    render(
      <AuthProvider>
        <Grab />
      </AuthProvider>,
    );
    await new Promise((r) => setTimeout(r, 10));
    const loggingIn = ctx!.login({ access_token: 'a', refresh_token: OLD_R });
    await new Promise((r) => setTimeout(r, 5));
    window.dispatchEvent(new Event('auth:changed')); // a background 401 elsewhere
    releaseMe();
    await new Promise((r) => setTimeout(r, 5));
    releaseMe();
    await expect(loggingIn).resolves.toBeUndefined();
  });

  it('auth:expired while signed out does not show the session-expired notice', async () => {
    vi.spyOn(authApi, 'getMe').mockResolvedValue({ id: 1 } as never);
    const Probe = () => <div data-testid="flag">{String(useAuth().sessionExpired)}</div>;
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await screen.findByText('false');
    window.dispatchEvent(new Event('auth:expired'));
    await new Promise((r) => setTimeout(r, 10));
    expect(screen.getByTestId('flag').textContent).toBe('false');
  });
});

describe('C-04 eleventh review', () => {
  beforeEach(() => tokenStorage.setTokens('old-access', OLD_R));
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
  });

  it('a 401 on the retry with an already-renewed token falls back to a renewal', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (isRefresh(input)) return json(401, { detail: 'Invalid or expired refresh token' });
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      if (auth === 'Bearer old-access') tokenStorage.setTokens('renewed-access', TAB_B_R);
      return json(401, { detail: 'Invalid or expired token' });
    });
    const { isSessionEnded } = await import('../lib/api/apiErrors');
    const error = await apiClient('/work-orders').catch((e: unknown) => e);
    expect(fetchMock.mock.calls.some(([input]) => isRefresh(input))).toBe(true);
    expect(isSessionEnded(error)).toBe(true);
  });

  it('a 401 after a deliberate logout in another tab is flagged as a logout, not an expiry', async () => {
    tokenStorage.clearTokens({ loggedOut: true });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(401, { detail: 'Not authenticated' }));
    const reasons: string[] = [];
    const listener = (e: Event) => reasons.push((e as CustomEvent<{ reason: string }>).detail?.reason);
    window.addEventListener('auth:expired', listener);
    await apiClient('/work-orders').catch(() => undefined);
    window.removeEventListener('auth:expired', listener);
    expect(reasons).toEqual(['logout']);
  });

  it('renewing with no refresh token left ends the session explicitly', async () => {
    const { runSessionChange } = await import('../lib/api/client');
    void runSessionChange; // module loaded
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      localStorage.removeItem('sm_refresh_token'); // removed between the check and the renewal
      return json(401, { detail: 'expired' });
    });
    const expired = vi.fn();
    window.addEventListener('auth:expired', expired);
    await apiClient('/work-orders').catch(() => undefined);
    window.removeEventListener('auth:expired', expired);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(tokenStorage.getAccessToken()).toBeNull();
  });
});

describe('C-04 eleventh review: AuthProvider and login page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
  });

  it('a rejected check after a renewal of the same session clears the renewed tokens', async () => {
    tokenStorage.setTokens('expired-access', OLD_R);
    vi.spyOn(authApi, 'getMe').mockImplementation(async () => {
      tokenStorage.setTokens('renewed-access', TAB_B_R); // renewed, then the retry was rejected
      throw new ApiError(401, 'Inactive or invalid user');
    });
    render(
      <AuthProvider>
        <div />
      </AuthProvider>,
    );
    await waitFor(() => expect(tokenStorage.getAccessToken()).toBeNull());
  });

  it('a logout notice from another tab does not show "session expired"', async () => {
    tokenStorage.setTokens('a', OLD_R);
    vi.spyOn(authApi, 'getMe').mockResolvedValue({ id: 1, email: 'x@example.com', roles: [], permissions: {} } as never);
    vi.spyOn(companyApi, 'getMe').mockResolvedValue({ id: 1 } as never);
    const Probe = () => {
      const { isAuthenticated, sessionExpired } = useAuth();
      return <div data-testid="p">{`${isAuthenticated}-${sessionExpired}`}</div>;
    };
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await screen.findByText('true-false');
    window.dispatchEvent(new CustomEvent('auth:expired', { detail: { reason: 'logout' } }));
    expect(await screen.findByText('false-false')).toBeInTheDocument();
  });

  it('showing the notice clears sessionExpired, so a later redirect does not repeat it (C-23)', async () => {
    tokenStorage.setTokens('a', OLD_R);
    vi.spyOn(authApi, 'getMe').mockResolvedValue({ id: 1, email: 'x@example.com', roles: [], permissions: {} } as never);
    vi.spyOn(companyApi, 'getMe').mockResolvedValue({ id: 1 } as never);
    const { LoginPage } = await import('../features/auth/AuthPages');
    const Probe = () => <div data-testid="flag">{String(useAuth().sessionExpired)}</div>;
    const Gate = () => {
      const { isAuthenticated, sessionExpired } = useAuth();
      if (isAuthenticated) return <div>inside</div>;
      return <LoginPageWithNotice notice={sessionExpired ? 'sessionExpired' : undefined} />;
    };
    const LoginPageWithNotice = ({ notice }: { notice?: string }) => (
      <MemoryRouter initialEntries={[{ pathname: '/login', state: notice ? { notice } : null }]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </MemoryRouter>
    );
    render(
      <AuthProvider>
        <Probe />
        <Gate />
      </AuthProvider>,
    );
    await screen.findByText('inside');
    await act(async () => {}); // flush the effect that syncs userRef before expiring
    window.dispatchEvent(new Event('auth:expired'));
    expect(await screen.findByText(i18n.t('auth.login.sessionExpired'))).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('flag').textContent).toBe('false'));
  });

  it('the login page clears the notice from history after showing it', async () => {
    const { LoginPage } = await import('../features/auth/AuthPages');
    const { useLocation } = await import('react-router-dom');
    let state: unknown = 'unset';
    const Spy = () => {
      state = useLocation().state;
      return null;
    };
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={[{ pathname: '/login', state: { notice: 'sessionExpired' } }]}>
          <Routes>
            <Route path="/login" element={<><LoginPage /><Spy /></>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    expect(await screen.findByText(i18n.t('auth.login.sessionExpired'))).toBeInTheDocument();
    await waitFor(() => expect(state).toBeNull());
    expect(screen.getByText(i18n.t('auth.login.sessionExpired'))).toBeInTheDocument();
  });
});

describe('C-04 twelfth review', () => {
  beforeEach(() => tokenStorage.setTokens('old-access', OLD_R));
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
    localStorage.removeItem('sm_session_change');
  });

  it('a cut-off rejection while another tab changes the password waits for its new pair', async () => {
    localStorage.setItem('sm_session_change', String(Date.now())); // tab A is changing the password
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (isRefresh(input)) {
        setTimeout(() => {
          tokenStorage.setTokens('pw-access', TAB_B_R); // tab A stores its fresh pair a bit later
          localStorage.removeItem('sm_session_change');
        }, 100);
        return json(401, { detail: 'Invalid or expired refresh token' });
      }
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      return auth === 'Bearer pw-access' ? json(200, { ok: true }) : json(401, { detail: 'Invalid or expired token' });
    });
    await expect(apiClient('/work-orders')).resolves.toEqual({ ok: true });
    expect(tokenStorage.getRefreshToken()).toBe(TAB_B_R);
  });

  it('a request that waited for a session change that left no session ends this tab', async () => {
    const { runSessionChange } = await import('../lib/api/client');
    let release: () => void = () => undefined;
    const change = runSessionChange(async () => {
      await new Promise<void>((r) => (release = r));
      tokenStorage.clearTokens(); // e.g. logged out elsewhere meanwhile
    });
    await new Promise((r) => setTimeout(r, 5));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(401, { detail: 'Invalid or expired token' }));
    const expired = vi.fn();
    window.addEventListener('auth:expired', expired);
    const pending = apiClient('/work-orders').catch((e: unknown) => e);
    await new Promise((r) => setTimeout(r, 5));
    release();
    await change;
    const error = await pending;
    window.removeEventListener('auth:expired', expired);
    const { isSessionEnded } = await import('../lib/api/apiErrors');
    expect(isSessionEnded(error)).toBe(true);
    expect(expired).toHaveBeenCalledTimes(1);
  });
});

describe('C-04 twelfth review: login and login page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
  });

  it('a login whose session cannot be loaded revokes the pair it was given', async () => {
    vi.spyOn(authApi, 'getMe').mockRejectedValue(new ApiError(503, 'down'));
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, { message: 'ok' }));
    let ctx: ReturnType<typeof useAuth> | null = null;
    const Grab = () => {
      ctx = useAuth();
      return null;
    };
    render(
      <AuthProvider>
        <Grab />
      </AuthProvider>,
    );
    await new Promise((r) => setTimeout(r, 10));
    await ctx!.login({ access_token: 'a', refresh_token: OLD_R }).catch(() => undefined);
    const logoutCall = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/auth/logout'));
    expect(JSON.parse(String(logoutCall?.[1]?.body))).toEqual({ refresh_token: OLD_R });
  });

  it('clearing the notice keeps the query string', async () => {
    const { LoginPage } = await import('../features/auth/AuthPages');
    const { useLocation } = await import('react-router-dom');
    let search = '';
    const Spy = () => {
      search = useLocation().search;
      return null;
    };
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={[{ pathname: '/login', search: '?lang=en', state: { notice: 'sessionExpired' } }]}>
          <Routes>
            <Route path="/login" element={<><LoginPage /><Spy /></>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    await screen.findByText(i18n.t('auth.login.sessionExpired'));
    await new Promise((r) => setTimeout(r, 20));
    expect(search).toBe('?lang=en');
  });
});

describe('C-04 thirteenth review', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
    localStorage.removeItem('sm_session_change');
  });

  it("this tab's own password change does not make it wait for itself", async () => {
    tokenStorage.setTokens('old-access', OLD_R);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      isRefresh(input) ? json(401, { detail: 'Invalid or expired refresh token' }) : json(401, { detail: 'expired' }),
    );
    const { usersApi } = await import('../lib/api/services');
    const started = Date.now();
    await usersApi.changePassword({ current_password: 'a', new_password: 'b' }).catch(() => undefined);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('C-04: AuthProvider reloads the session when another tab switched users', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
  });

  it('auth:changed reloads the current user from storage', async () => {
    tokenStorage.setTokens('a', OLD_R);
    const getMe = vi.spyOn(authApi, 'getMe')
      .mockResolvedValueOnce({ id: 1, email: 'x@example.com', roles: [], permissions: {} } as never)
      .mockResolvedValueOnce({ id: 2, email: 'y@example.com', roles: [], permissions: {} } as never);
    vi.spyOn(companyApi, 'getMe').mockResolvedValue({ id: 1 } as never);
    const Who = () => <div data-testid="who">{useAuth().user?.email ?? 'none'}</div>;
    render(
      <AuthProvider>
        <Who />
      </AuthProvider>,
    );
    await screen.findByText('x@example.com');
    window.dispatchEvent(new Event('auth:changed'));
    expect(await screen.findByText('y@example.com')).toBeInTheDocument();
    expect(getMe).toHaveBeenCalledTimes(2);
  });
});

describe('C-04: AuthProvider ends the session when renewal fails', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
  });

  const Probe = () => {
    const { isAuthenticated, sessionExpired } = useAuth();
    return <div data-testid="probe">{`${isAuthenticated}-${sessionExpired}`}</div>;
  };

  it('auth:expired logs the user out and flags the expiry', async () => {
    tokenStorage.setTokens('a', 'r');
    vi.spyOn(authApi, 'getMe').mockResolvedValue({ id: 1, email: 'x@example.com', roles: [], permissions: {} } as never);
    vi.spyOn(companyApi, 'getMe').mockResolvedValue({ id: 1 } as never);
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    expect(await screen.findByText('true-false', undefined, { timeout: 5000 })).toBeInTheDocument();
    // userRef (read by the expiry handler) is synced in an effect: flush it before expiring.
    await act(async () => {});
    act(() => {
      window.dispatchEvent(new Event('auth:expired'));
    });
    expect(await screen.findByText('false-true', undefined, { timeout: 5000 })).toBeInTheDocument();
  });

  it('logout sends the refresh token so the server revokes it', async () => {
    tokenStorage.setTokens('a', 'r-to-revoke');
    vi.spyOn(authApi, 'getMe').mockResolvedValue({ id: 1, email: 'x@example.com', roles: [], permissions: {} } as never);
    vi.spyOn(companyApi, 'getMe').mockResolvedValue({ id: 1 } as never);
    const logoutSpy = vi.spyOn(authApi, 'logout').mockResolvedValue({ message: 'ok' });
    const LogoutProbe = () => {
      const { logout, isAuthenticated } = useAuth();
      return <button onClick={() => logout()}>{String(isAuthenticated)}</button>;
    };
    render(
      <AuthProvider>
        <LogoutProbe />
      </AuthProvider>,
    );
    (await screen.findByText('true')).click();
    await screen.findByText('false');
    expect(logoutSpy).toHaveBeenCalledWith('r-to-revoke');
  });

  it('a renewal during the page-load session check keeps the user signed in', async () => {
    tokenStorage.setTokens('expired-access', OLD_R);
    vi.spyOn(authApi, 'getMe').mockImplementation(async () => {
      // apiClient renewed the token inside this call (401 -> refresh -> retry).
      tokenStorage.setTokens('renewed-access', TAB_B_R);
      return { id: 1, email: 'x@example.com', roles: [], permissions: {} } as never;
    });
    vi.spyOn(companyApi, 'getMe').mockResolvedValue({ id: 1 } as never);
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    expect(await screen.findByText('true-false')).toBeInTheDocument();
  });

  it('a request ended by a failed renewal is marked so screens can skip their error toast', async () => {
    tokenStorage.setTokens('a', 'r');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      isRefresh(input) ? json(401, { detail: 'spent' }) : json(401, { detail: 'expired' }),
    );
    const { isSessionEnded } = await import('../lib/api/apiErrors');
    const error = await apiClient('/equipment').catch((e: unknown) => e);
    expect(isSessionEnded(error)).toBe(true);
    expect(isSessionEnded(new ApiError(401, 'Invalid email or password'))).toBe(false);
  });

  it('the login page explains that the session expired', async () => {
    const { LoginPage } = await import('../features/auth/AuthPages');
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={[{ pathname: '/login', state: { notice: 'sessionExpired' } }]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    expect(await screen.findByText(i18n.t('auth.login.sessionExpired'))).toBeInTheDocument();
  });

  it('the session-expired notice is translated in es and en', () => {
    expect(es.auth.login).toHaveProperty('sessionExpired');
    expect(en.auth.login).toHaveProperty('sessionExpired');
  });
});
