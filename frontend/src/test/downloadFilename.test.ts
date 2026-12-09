import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reportDownloadFilename } from '../lib/api/downloadFilename';
import { ApiError } from '../lib/api/client';
import { tokenStorage } from '../lib/auth/tokenStorage';

describe('C-06: reportDownloadFilename (pure)', () => {
  it('uses the server name from a quoted Content-Disposition', () => {
    expect(reportDownloadFilename(7, 'attachment; filename="report_7_maintenance.pdf"', 'application/pdf')).toBe(
      'report_7_maintenance.pdf',
    );
  });

  it('uses an unquoted filename', () => {
    expect(reportDownloadFilename(7, 'attachment; filename=report_7.csv', 'text/csv')).toBe('report_7.csv');
  });

  it("prefers the RFC 5987 filename* (UTF-8'') form", () => {
    expect(
      reportDownloadFilename(7, "attachment; filename=\"fallback.pdf\"; filename*=UTF-8''informe%20%C3%B1.pdf", 'application/pdf'),
    ).toBe('informe ñ.pdf');
  });

  it('falls back to filename= when filename* is unusable', () => {
    expect(
      reportDownloadFilename(7, "attachment; filename=\"report_7_x.pdf\"; filename*=UTF-8''..%2F", 'application/pdf'),
    ).toBe('report_7_x.pdf');
  });

  it('reads escaped quotes inside a quoted filename (then made safe for Windows, C-23)', () => {
    expect(reportDownloadFilename(7, 'attachment; filename="a\\"b.pdf"', 'application/pdf')).toBe('a_b.pdf');
  });

  it('does not read the name from another parameter that ends in "filename"', () => {
    expect(reportDownloadFilename(7, 'attachment; xfilename="evil.exe"', 'text/csv')).toBe('report_7.csv');
  });

  it('never keeps path separators from the header', () => {
    expect(reportDownloadFilename(7, 'attachment; filename="../../etc/passwd"', 'text/csv')).toBe('passwd');
  });

  it('does not read filename* from inside a quoted filename value', () => {
    expect(
      reportDownloadFilename(7, "attachment; filename=\"a; filename*=UTF-8''evil.exe\"", 'application/pdf'),
    ).toBe("a; filename_=UTF-8''evil.exe");
  });

  it('does not read filename= from inside another quoted parameter', () => {
    expect(reportDownloadFilename(7, 'attachment; note="x; filename=evil.exe"; filename="ok.pdf"', 'application/pdf')).toBe(
      'ok.pdf',
    );
  });

  it('decodes filename* only in UTF-8 or ISO-8859-1; another charset uses filename=', () => {
    expect(
      reportDownloadFilename(7, "attachment; filename=\"plain.pdf\"; filename*=KOI8-R''other.pdf", 'application/pdf'),
    ).toBe('plain.pdf');
  });

  it('reads a parameter even when the header has no disposition type', () => {
    expect(reportDownloadFilename(7, 'filename="ok.pdf"', 'application/pdf')).toBe('ok.pdf');
  });

  it('drops a quoted value that is never closed', () => {
    expect(reportDownloadFilename(7, 'attachment; filename="report.pdf; size=10', 'text/csv')).toBe('report_7.csv');
  });

  it('accepts the UTF-8 charset in any case', () => {
    expect(reportDownloadFilename(7, "attachment; filename*=utf-8''r%C3%A9port.pdf", 'application/pdf')).toBe('réport.pdf');
  });

  it.each([
    ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'report_7.xlsx'],
    ['text/csv; charset=utf-8', 'report_7.csv'],
    ['application/pdf', 'report_7.pdf'],
    ['', 'report_7.pdf'],
  ])('without a usable header, derives the extension from %s', (contentType, expected) => {
    expect(reportDownloadFilename(7, null, contentType)).toBe(expected);
  });
});

describe('C-06: reportsApi.download through the common client', () => {
  const originalCreate = window.URL.createObjectURL;
  const originalRevoke = window.URL.revokeObjectURL;
  beforeEach(() => {
    // The download revokes its blob URL from a 1 s timer: fake it so none outlives a test.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
    Object.assign(window.URL, { createObjectURL: originalCreate, revokeObjectURL: originalRevoke });
  });

  it('revokes the blob URL only after the click had time to start the download', async () => {
    tokenStorage.setTokens('a', 'h.e30.s');
    const revoke = vi.fn();
    Object.assign(window.URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: revoke });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('pdf', { status: 200, headers: { 'Content-Type': 'application/pdf' } }),
    );
    const { reportsApi } = await import('../lib/api/services');
    await reportsApi.download(7);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(revoke).toHaveBeenCalledWith('blob:x');
  });

  it('a 403 rejects with an ApiError carrying the server message', async () => {
    tokenStorage.setTokens('a', 'h.e30.s');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ detail: 'Insufficient permissions for REPORTS:read' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const { reportsApi } = await import('../lib/api/services');
    const error = await reportsApi.download(7).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(403);
    expect((error as ApiError).message).toContain('REPORTS');
  });

  it('saves the file under the name chosen by the server', async () => {
    tokenStorage.setTokens('a', 'h.e30.s');
    Object.assign(window.URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() });
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('pdf', {
        status: 200,
        headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="report_7_x.pdf"' },
      }),
    );
    const { reportsApi } = await import('../lib/api/services');
    await reportsApi.download(7);
    expect(names).toEqual(['report_7_x.pdf']);
  });
});

describe('C-06: download toasts are translated', () => {
  it('has the download and generated keys in es and en', async () => {
    const es = (await import('../lib/i18n/locales/es.json')).default as unknown as Record<string, Record<string, string>>;
    const en = (await import('../lib/i18n/locales/en.json')).default as unknown as Record<string, Record<string, string>>;
    for (const key of ['downloading', 'downloadTitle', 'generatedOk', 'generatedTitle']) {
      expect(es.reports).toHaveProperty(key);
      expect(en.reports).toHaveProperty(key);
    }
  });
});

describe('C-23: download names are always safe to save', () => {
  const name = (disposition: string) => reportDownloadFilename(7, disposition, 'application/pdf');

  it('decodes an ISO-8859-1 filename* instead of ignoring it', () => {
    expect(name("attachment; filename=\"fallback.pdf\"; filename*=ISO-8859-1''Informe%20a%F1o.pdf")).toBe('Informe año.pdf');
  });

  it('drops control characters, characters Windows forbids and leading dots', () => {
    expect(name('attachment; filename="..\u0007hidden:report?.pdf"')).toBe('hidden_report_.pdf');
    expect(name("attachment; filename*=UTF-8''%2E%2Eenv%0D%0A.pdf")).toBe('env.pdf');
  });

  it('falls back to the generated name when nothing usable is left', () => {
    expect(name('attachment; filename="...."')).toBe('report_7.pdf');
    expect(name("attachment; filename*=UTF-8''%00%01")).toBe('report_7.pdf');
  });

  it('keeps names short enough for every file system', () => {
    const long = `${'a'.repeat(300)}.pdf`;
    const result = name(`attachment; filename="${long}"`);
    expect(result.length).toBeLessThanOrEqual(180);
    expect(result.endsWith('.pdf')).toBe(true);
  });
});
