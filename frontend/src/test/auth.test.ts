import { describe, it, expect } from 'vitest';
import { tokenStorage } from '../lib/auth/tokenStorage';

describe('Token Storage Service', () => {
  it('stores and retrieves access and refresh tokens correctly', () => {
    tokenStorage.setTokens('test-access-token', 'test-refresh-token');
    expect(tokenStorage.getAccessToken()).toBe('test-access-token');
    expect(tokenStorage.getRefreshToken()).toBe('test-refresh-token');

    tokenStorage.clearTokens();
    expect(tokenStorage.getAccessToken()).toBeNull();
    expect(tokenStorage.getRefreshToken()).toBeNull();
  });
});
