import React from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationProps {
  /** Current page, from 1. */
  page: number;
  /** Number of pages (at least 1). */
  pages: number;
  onChange: (page: number) => void;
  className?: string;
}

/**
 * Accessible paginator (C-24): a labelled navigation with previous/next buttons and a
 * polite live status ("Page 2 of 5"). Hidden when everything fits in one page.
 */
export const Pagination: React.FC<PaginationProps> = ({ page, pages, onChange, className = '' }) => {
  const { t } = useTranslation();
  if (pages <= 1) return null;
  const button =
    'inline-flex items-center justify-center w-8 h-8 rounded-lg border border-border-light dark:border-border-dark text-on-surface dark:text-white hover:bg-surface-container-low disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-primary';
  return (
    <nav aria-label={t('common.pagination.label')} className={`flex items-center justify-end gap-2 px-4 py-3 text-xs ${className}`}>
      <button
        type="button"
        className={button}
        onClick={() => onChange(page - 1)}
        disabled={page <= 1}
        aria-label={t('common.pagination.previous')}
      >
        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
      </button>
      <span className="text-secondary tabular-nums" aria-live="polite">
        {t('common.pagination.status', { page, pages })}
      </span>
      <button
        type="button"
        className={button}
        onClick={() => onChange(page + 1)}
        disabled={page >= pages}
        aria-label={t('common.pagination.next')}
      >
        <ChevronRight className="w-4 h-4" aria-hidden="true" />
      </button>
    </nav>
  );
};
