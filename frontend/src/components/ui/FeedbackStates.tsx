import { useTranslation } from 'react-i18next';
import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils/formatters';

interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const Spinner: React.FC<SpinnerProps> = ({ size = 'md', className }) => {
  const sizes = {
    sm: 'w-4 h-4',
    md: 'w-6 h-6',
    lg: 'w-10 h-10',
  };

  return <Loader2 className={cn('animate-spin text-brand-500', sizes[size], className)} />;
};

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  emoji?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  emoji = '📦',
}) => {
  return (
    <div className="flex flex-col items-center justify-center p-10 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30">
      {icon ? (
        <div className="p-3 mb-3 bg-slate-100 dark:bg-slate-800 rounded-full text-slate-500 dark:text-slate-400">
          {icon}
        </div>
      ) : (
        <div className="text-4xl mb-3">{emoji}</div>
      )}
      <h4 className="text-base font-bold text-slate-800 dark:text-slate-200">{title}</h4>
      {description && <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-1">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
};

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({ title, message, onRetry }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center p-8 text-center rounded-2xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20">
      <div className="text-3xl mb-2" aria-hidden="true">❌</div>
      <h4 className="text-sm font-bold text-rose-900 dark:text-rose-200">{title ?? t('common.errors.loadFailed')}</h4>
      <p className="text-xs text-rose-700 dark:text-rose-300 max-w-md mt-1">{message ?? t('common.errors.loadFailedDetail')}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-3 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-200 bg-rose-100 dark:bg-rose-900/60 hover:bg-rose-200 rounded-lg transition-colors cursor-pointer"
        >
          {t('common.errors.retry')}
        </button>
      )}
    </div>
  );
};
