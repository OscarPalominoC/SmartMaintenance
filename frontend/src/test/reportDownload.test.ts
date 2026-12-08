import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api/client';
import { reportsApi } from '../lib/api/services';
import { reportDownloadErrorKey } from '../features/reports/downloadError';
import es from '../lib/i18n/locales/es.json';
import en from '../lib/i18n/locales/en.json';

describe('reportsApi.download errors (C-02: 410 when the file is gone)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('rejects with an ApiError carrying the status and the server detail', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ detail: 'The report file is no longer available. Generate the report again.' }), {
        status: 410,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const error = await reportsApi.download(7).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(410);
    expect((error as ApiError).message).toContain('Generate the report again');
  });

  it('still rejects with an ApiError when the body is not JSON', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('oops', { status: 500 }));
    const error = await reportsApi.download(7).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(500);
  });
});

describe('reportDownloadErrorKey', () => {
  it('asks the user to regenerate when the file is gone (410)', () => {
    expect(reportDownloadErrorKey(new ApiError(410, 'gone'))).toBe('reports.fileGone');
  });

  it('uses the generic message for any other failure', () => {
    expect(reportDownloadErrorKey(new ApiError(500, 'boom'))).toBe('reports.downloadError');
    expect(reportDownloadErrorKey(new Error('network'))).toBe('reports.downloadError');
  });

  it('keeps the specific message for permission, session and network failures', () => {
    expect(reportDownloadErrorKey(new ApiError(403, 'no'))).toBe('common.errors.forbidden');
    expect(reportDownloadErrorKey(new ApiError(401, 'no'))).toBe('common.errors.unauthorized');
    expect(reportDownloadErrorKey(new ApiError(0, 'offline'))).toBe('common.errors.network');
  });

  it('has both messages translated in es and en', () => {
    for (const locale of [es, en]) {
      expect(locale.reports.fileGone).toBeTruthy();
      expect(locale.reports.downloadError).toBeTruthy();
    }
  });
});

describe('reportsApi.download with validation errors', () => {
  afterEach(() => vi.restoreAllMocks());

  it('never turns a list detail (422) into "[object Object]"', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ detail: [{ loc: ['path', 'report_id'], msg: 'bad' }] }), {
        status: 422,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const error = (await reportsApi.download(7).catch((e: unknown) => e)) as ApiError;
    expect(error.status).toBe(422);
    expect(error.message).toBe('HTTP Error 422');
  });
});
