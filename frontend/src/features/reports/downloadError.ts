import { ApiError } from '../../lib/api/client';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorKey, isSessionEnded, type ApiErrorKey } from '../../lib/api/apiErrors';
import { useToast } from '../../app/providers/ToastProvider';

type DownloadErrorKey = 'reports.fileGone' | 'reports.downloadError' | ApiErrorKey;

/**
 * i18n key for a failed report download.
 * 410 means the stored file is gone (C-02): the user must generate the report again.
 * Permission, session and network failures keep their specific message (C-05);
 * anything else gets the generic download error.
 */
export function reportDownloadErrorKey(error: unknown): DownloadErrorKey {
  if (!(error instanceof ApiError)) return 'reports.downloadError';
  if (error.status === 410) return 'reports.fileGone';
  if (error.status === 0 || error.status === 401 || error.status === 403) return apiErrorKey(error);
  return 'reports.downloadError';
}

/**
 * Hook: show a failed report download as a titled error toast. An ended session
 * shows nothing, like useApiErrorToast: the login page already explains it.
 */
export function useReportDownloadErrorToast(): (error: unknown) => void {
  const { t } = useTranslation();
  const { error: showError } = useToast();
  return useCallback(
    (error: unknown) => {
      console.error(error);
      if (isSessionEnded(error)) return;
      showError(t(reportDownloadErrorKey(error)), t('common.error'));
    },
    [t, showError],
  );
}
