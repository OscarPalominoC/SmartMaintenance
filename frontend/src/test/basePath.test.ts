import { describe, expect, it } from 'vitest';
import { resolveApiBaseUrl, resolveRouterBasename } from '../lib/api/basePath';

describe('resolveApiBaseUrl', () => {
  it('uses /api/v1 when the app is served from the root', () => {
    expect(resolveApiBaseUrl({ BASE_URL: '/' })).toBe('/api/v1');
  });

  it('prefixes the API with the deployment sub-path', () => {
    expect(resolveApiBaseUrl({ BASE_URL: '/smartmaintenance/' })).toBe('/smartmaintenance/api/v1');
  });

  it('lets VITE_API_URL override the derived value', () => {
    expect(resolveApiBaseUrl({ BASE_URL: '/smartmaintenance/', VITE_API_URL: 'https://api.example.com/v1' })).toBe(
      'https://api.example.com/v1',
    );
  });

  it('ignores an empty VITE_API_URL', () => {
    expect(resolveApiBaseUrl({ BASE_URL: '/', VITE_API_URL: '' })).toBe('/api/v1');
  });
});

describe('resolveRouterBasename', () => {
  it('returns / at the root', () => {
    expect(resolveRouterBasename('/')).toBe('/');
  });

  it('strips the trailing slash of a sub-path', () => {
    expect(resolveRouterBasename('/smartmaintenance/')).toBe('/smartmaintenance');
  });
});
