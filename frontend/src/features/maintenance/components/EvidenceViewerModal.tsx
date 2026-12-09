import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, ImageOff, X } from 'lucide-react';

export interface ViewerItem {
  id: number;
  /** Blob URL of the photo, or null while it loads or when it failed. */
  src: string | null;
  label: string;
}

interface EvidenceViewerModalProps {
  items: ViewerItem[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

const FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/** Full-size evidence viewer: arrows to move, Escape to close, focus kept inside (C-15). */
export const EvidenceViewerModal: React.FC<EvidenceViewerModalProps> = ({ items, index, onIndexChange, onClose }) => {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const item = items[index];
  const total = items.length;

  // Focus moves into the dialog and returns to the opener when it closes.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
      opener?.focus?.();
    };
  }, []);

  const go = (step: number) => onIndexChange((index + step + total) % total);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
    } else if (event.key === 'ArrowRight' && total > 1) {
      event.preventDefault();
      go(1);
    } else if (event.key === 'ArrowLeft' && total > 1) {
      event.preventDefault();
      go(-1);
    } else if (event.key === 'Tab' && dialogRef.current) {
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  if (!item) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-950/85" onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('evidences.viewer.title')}
        onKeyDown={handleKeyDown}
        className="relative w-full max-w-4xl flex flex-col items-center gap-3"
        data-testid="evidence-viewer"
      >
        <div className="w-full flex items-center justify-between text-white text-sm">
          <span className="font-semibold truncate">{item.label}</span>
          <div className="flex items-center gap-3">
            <span className="tabular-nums" data-testid="evidence-viewer-position" aria-live="polite">
              {t('evidences.viewer.position', { current: index + 1, total })}
            </span>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              aria-label={t('evidences.viewer.close')}
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="relative w-full flex items-center justify-center min-h-[40vh]">
          {item.src ? (
            <img src={item.src} alt={item.label} className="max-h-[75vh] max-w-full rounded-lg object-contain" />
          ) : (
            <span className="text-white/70 flex flex-col items-center gap-2 text-sm">
              <ImageOff className="w-8 h-8" aria-hidden="true" />
              {t('evidences.loadError')}
            </span>
          )}
          {total > 1 && (
            <>
              <button
                type="button"
                onClick={() => go(-1)}
                className="absolute left-0 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                aria-label={t('evidences.viewer.previous')}
              >
                <ChevronLeft className="w-6 h-6" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                className="absolute right-0 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                aria-label={t('evidences.viewer.next')}
              >
                <ChevronRight className="w-6 h-6" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
