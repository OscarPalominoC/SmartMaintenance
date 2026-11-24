/**
 * Deployment base-path helpers (C-20).
 *
 * The SPA can be served from the domain root ("/") or from a reverse-proxy
 * sub-path such as "/smartmaintenance/". Vite exposes it as `import.meta.env.BASE_URL`
 * (set at build time through `PUBLIC_BASE_PATH`).
 */

interface BaseEnv {
  BASE_URL: string;
  VITE_API_URL?: string;
}

/** API prefix: explicit `VITE_API_URL`, otherwise `<base>/api/v1`. */
export function resolveApiBaseUrl(env: BaseEnv): string {
  if (env.VITE_API_URL) return env.VITE_API_URL;
  return `${env.BASE_URL.replace(/\/+$/, '')}/api/v1`;
}

/** react-router basename: the base path without its trailing slash ("/" at the root). */
export function resolveRouterBasename(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '') || '/';
}

export const API_BASE_URL = resolveApiBaseUrl(import.meta.env);
export const ROUTER_BASENAME = resolveRouterBasename(import.meta.env.BASE_URL);
