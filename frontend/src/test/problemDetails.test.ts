/**
 * C-10: ApiError carries the RFC 7807 request id, and server errors show it as a
 * reference code the user can quote.
 */
import { describe, expect, it } from 'vitest';
import i18n from '../lib/i18n';
import { ApiError, throwIfNotOk } from '../lib/api/client';
import { apiErrorMessage } from '../lib/api/apiErrors';
import es from '../lib/i18n/locales/es.json';
import en from '../lib/i18n/locales/en.json';

const problem = (status: number, body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/problem+json', ...headers },
  });

const rejectionOf = async (response: Response) => (await throwIfNotOk(response).catch((e: unknown) => e)) as ApiError;

describe('C-10: ApiError from a problem detail', () => {
  it('exposes the request id, the title and keeps detail as the message', async () => {
    const error = await rejectionOf(
      problem(404, { type: 'about:blank', title: 'Not Found', status: 404, detail: 'Equipment not found', request_id: 'req-1' }),
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error.requestId).toBe('req-1');
    expect(error.title).toBe('Not Found');
    expect(error.message).toBe('Equipment not found');
  });

  it('falls back to the X-Request-ID header when the body has no request id', async () => {
    const error = await rejectionOf(problem(502, { detail: 'Bad gateway' }, { 'X-Request-ID': 'hdr-7' }));
    expect(error.requestId).toBe('hdr-7');
  });

  it('an empty detail falls back to message', async () => {
    const error = await rejectionOf(problem(400, { detail: '', message: 'Readable reason' }));
    expect(error.message).toBe('Readable reason');
  });

  it('a non-JSON error still has the header request id', async () => {
    const error = await rejectionOf(new Response('<html>', { status: 503, headers: { 'X-Request-ID': 'hdr-9' } }));
    expect(error.requestId).toBe('hdr-9');
    expect(error.problem).toBeUndefined();
  });

  it('C-11: exposes the typed problem detail, with the fields of a 422', async () => {
    const issues = [{ loc: ['body', 'name'], msg: 'Field required', type: 'missing' }];
    const error = await rejectionOf(
      problem(422, { type: 'about:blank', title: 'Validation error', status: 422, detail: issues, errors: issues, instance: '/api/v1/x', request_id: 'r-2' }),
    );
    expect(error.problem?.status).toBe(422);
    expect(error.problem?.errors?.[0].loc).toEqual(['body', 'name']);
    expect(error.message).toBe('HTTP Error 422');
  });

  it('C-11: a body that is not a problem detail leaves problem empty', async () => {
    const error = await rejectionOf(problem(400, { message: 'Readable reason' }));
    expect(error.problem).toBeUndefined();
  });
});

describe('C-10: reference code in server error messages', () => {
  const t = i18n.t.bind(i18n);

  it('a 5xx message includes the reference code', () => {
    const message = apiErrorMessage(new ApiError(500, 'boom', undefined, 'ref-42'), t);
    expect(message).toContain(t('common.errors.server'));
    expect(message).toContain('ref-42');
  });

  it('a client error does not add a reference code', () => {
    expect(apiErrorMessage(new ApiError(404, 'missing', undefined, 'ref-1'), t)).not.toContain('ref-1');
  });

  it('the reference text is translated in es and en', () => {
    for (const locale of [es, en] as unknown as Array<{ common: { errors: Record<string, string> } }>) {
      expect(locale.common.errors.reference).toContain('{{id}}');
    }
  });
});
