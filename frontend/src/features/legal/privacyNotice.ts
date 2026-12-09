/**
 * Date of the privacy notice shown at /privacy. The server records the same version
 * (PRIVACY_NOTICE_VERSION in backend/app/services/work_orders.py) when a reviewer accepts
 * the selfie processing: change both together with the notice text.
 */
export const PRIVACY_NOTICE_VERSION = '2026-12-09';

/** Sections of the notice, in order; each one has a title and a body in the catalogs. */
export const PRIVACY_SECTIONS = ['responsible', 'data', 'selfie', 'purposes', 'rights'] as const;
