import { ApiError } from '../../lib/api/client';

/**
 * i18n key for a failed report download.
 * 410 means the stored file is gone (C-02): the user must generate the report again.
 */
export function reportDownloadErrorKey(error: unknown): 'reports.fileGone' | 'reports.downloadError' {
  return error instanceof ApiError && error.status === 410 ? 'reports.fileGone' : 'reports.downloadError';
}
