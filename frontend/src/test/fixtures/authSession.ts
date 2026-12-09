/**
 * Test-only authenticated session (C-03).
 *
 * The app no longer fabricates a user from a fake `demo-` token; tests that need
 * a logged-in owner must say so explicitly by mocking the auth endpoints.
 */
import { vi } from 'vitest';
import { authApi, companyApi } from '../../lib/api/services';
import { tokenStorage } from '../../lib/auth/tokenStorage';
import type { Company, User } from '../../types/domain';

export const TEST_OWNER: User = {
  id: 1,
  company_id: 1,
  first_name: 'Carlos',
  last_name: 'Gómez',
  email: 'owner@test.local',
  phone: '+573000000000',
  is_owner: true,
  active: true,
  last_login: '2026-08-01T10:00:00',
  created_at: '2026-08-01T10:00:00',
} as User;

export const TEST_COMPANY: Company = {
  id: 1,
  name: 'Empresa de Pruebas S.A.S.',
  nit: '900000000-1',
  address: 'Calle 1 # 2-3',
  phone: '+573000000000',
  email: 'contacto@test.local',
  active: true,
  created_at: '2026-08-01T10:00:00',
} as Company;

/** Store a token and make /auth/me and /companies/me return the test owner. */
export function mockOwnerSession(): void {
  tokenStorage.setTokens('test-access-token', 'test-refresh-token');
  vi.spyOn(authApi, 'getMe').mockResolvedValue(TEST_OWNER);
  vi.spyOn(companyApi, 'getMe').mockResolvedValue(TEST_COMPANY);
}

/** A signed-in user with the given role (active) and module permissions. */
export function mockRoleSession(
  id: number,
  roleCode: string,
  permissions: Record<string, Partial<Record<'read' | 'write' | 'delete' | 'approve', boolean>>>,
): User {
  const user = {
    ...TEST_OWNER,
    id,
    is_owner: false,
    email: `${roleCode.toLowerCase()}@test.local`,
    roles: [{ id: id + 100, company_id: 1, code: roleCode, name: roleCode, system: true, active: true }],
    permissions,
  } as unknown as User;
  tokenStorage.setTokens('test-access-token', 'test-refresh-token');
  vi.spyOn(authApi, 'getMe').mockResolvedValue(user);
  vi.spyOn(companyApi, 'getMe').mockResolvedValue(TEST_COMPANY);
  return user;
}
