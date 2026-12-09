import React, { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils/formatters';
import { useDialog } from '../../lib/ui/useDialog';
import { Button } from './Button';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  children: React.ReactNode;
  footer?: React.ReactNode;
  dataTestId?: string;
  /** The form inside has unsaved changes: closing asks before discarding them (C-23). */
  dirty?: boolean;
}

const sizeClasses = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  full: 'max-w-[95vw]',
};

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  description,
  size = 'md',
  children,
  footer,
  dataTestId,
  dirty = false,
}) => {
  const { t } = useTranslation();
  const titleId = useId();
  const descriptionId = useId();
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!isOpen) setConfirming(false);
  }, [isOpen]);

  const requestClose = () => (dirty ? setConfirming(true) : onClose());
  const ref = useDialog<HTMLDivElement>(isOpen, () => (confirming ? setConfirming(false) : requestClose()));

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity animate-in fade-in" onClick={requestClose} />

      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descriptionId : undefined}
        data-testid={dataTestId}
        className={cn(
          'relative w-full bg-white dark:bg-slate-850 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700/80 overflow-hidden transform transition-all animate-in zoom-in-95 duration-150',
          sizeClasses[size]
        )}
      >
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-700/70 flex items-center justify-between">
          <div>
            {title && (
              <h3 id={titleId} className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {title}
              </h3>
            )}
            {description && (
              <p id={descriptionId} className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label={t('common.close')}
            title={t('common.close')}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 max-h-[75vh] overflow-y-auto">{children}</div>

        {footer && (
          <div className="px-6 py-4 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-700/70 flex items-center justify-end gap-3">
            {footer}
          </div>
        )}

        {confirming && (
          <div
            data-testid="modal-discard-confirm"
            role="alertdialog"
            aria-labelledby={`${titleId}-discard`}
            className="absolute inset-0 z-10 flex items-center justify-center bg-white/95 dark:bg-slate-900/95 p-6"
          >
            <div className="max-w-sm text-center space-y-3">
              <p id={`${titleId}-discard`} className="text-sm font-bold text-slate-900 dark:text-white">
                {t('common.unsaved.title')}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('common.unsaved.body')}</p>
              <div className="flex justify-center gap-2 pt-1">
                <Button type="button" variant="outline" size="sm" onClick={() => setConfirming(false)} autoFocus>
                  {t('common.unsaved.keep')}
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setConfirming(false);
                    onClose();
                  }}
                >
                  {t('common.unsaved.discard')}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
