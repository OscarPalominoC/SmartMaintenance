import { ApiError } from '../../lib/api/client';

/** Exact 409 details returned by the backend (pinned in backend/tests/test_auth_errors.py). */
export const EMAIL_TAKEN_DETAIL = 'Email already registered';
export const COMPANY_TAKEN_DETAIL = 'Company registration failed due to existing name or NIT';

export type LoginErrorKey = 'auth.login.errors.invalidCredentials' | 'auth.login.errors.generic';
export type RegisterErrorKey =
  | 'auth.register.errors.emailTaken'
  | 'auth.register.errors.companyTaken'
  | 'auth.register.errors.invalidData'
  | 'auth.register.errors.terms'
  | 'auth.register.errors.generic';

/** i18n key for a failed login (C-03: errors are shown, never turned into a session). */
export function loginErrorKey(error: unknown): LoginErrorKey {
  if (error instanceof ApiError && [400, 401, 403, 422].includes(error.status)) {
    return 'auth.login.errors.invalidCredentials';
  }
  return 'auth.login.errors.generic';
}

/** i18n key for a failed registration. */
export function registerErrorKey(error: unknown): RegisterErrorKey {
  if (error instanceof ApiError && error.status === 409) {
    // The backend uses 409 for both cases; map on the exact, test-pinned details.
    if (error.message === EMAIL_TAKEN_DETAIL) return 'auth.register.errors.emailTaken';
    if (error.message === COMPANY_TAKEN_DETAIL) return 'auth.register.errors.companyTaken';
    return 'auth.register.errors.generic';
  }
  if (error instanceof ApiError && error.status === 422) return 'auth.register.errors.invalidData';
  return 'auth.register.errors.generic';
}
