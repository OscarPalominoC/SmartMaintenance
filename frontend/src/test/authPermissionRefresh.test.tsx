import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import React from 'react';
import '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { usePermissions } from '../lib/auth/usePermissions';
import { authApi, companyApi } from '../lib/api/services';
import { tokenStorage } from '../lib/auth/tokenStorage';
import { TEST_COMPANY, TEST_OWNER } from './fixtures/authSession';
import type { User } from '../types/domain';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const operator = (write: boolean): User =>
  ({
    ...TEST_OWNER,
    id: 9,
    is_owner: false,
    roles: [{ id: 109, company_id: 1, code: 'OPERATOR', name: 'OPERATOR', system: true, active: true }],
    permissions: { EQUIPMENT: { read: true, write, delete: false, approve: false } },
  }) as unknown as User;

const Probe: React.FC = () => {
  const { canWrite } = usePermissions();
  return <span data-testid="can-write">{canWrite('EQUIPMENT') ? 'yes' : 'no'}</span>;
};

const mount = () => {
  tokenStorage.setTokens('test-access-token', 'test-refresh-token');
  vi.spyOn(companyApi, 'getMe').mockResolvedValue(TEST_COMPANY);
  const getMe = vi.spyOn(authApi, 'getMe').mockResolvedValueOnce(operator(false)).mockResolvedValue(operator(true));
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  return getMe;
};

// The owner edits a role's permissions: the signed-in user sees them without logging in again.
describe('permissions edited by the owner reach an open session', () => {
  it('when the window gets the focus back', async () => {
    mount();
    expect(await screen.findByText('no')).toBeInTheDocument();
    await act(async () => {}); // let the effects that follow the first render settle
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(await screen.findByText('yes')).toBeInTheDocument();
  });

  it('every minute while the page is open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const getMe = mount();
    expect(await screen.findByText('no')).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(await screen.findByText('yes')).toBeInTheDocument();
    expect(getMe).toHaveBeenCalledTimes(2);
  });
});
