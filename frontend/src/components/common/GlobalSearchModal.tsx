import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { AlertTriangle, ArrowRight, ClipboardList, Search, Users, Wrench, X } from 'lucide-react';
import { searchApi } from '../../lib/api/services';
import { apiErrorMessage } from '../../lib/api/apiErrors';
import type { GlobalSearchItem, GlobalSearchResult } from '../../types/domain';
import { KEY_ESCAPE } from '../../lib/brand';
import { enumLabel } from '../../lib/utils/formatters';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const DEBOUNCE_MS = 250;
const MAX_QUERY = 100;
const EMPTY: GlobalSearchResult = { equipments: [], work_orders: [], incidents: [], users: [] };

const GROUPS: { key: keyof GlobalSearchResult; labelKey: string; icon: React.ReactNode }[] = [
  { key: 'equipments', labelKey: 'nav.equipment', icon: <Wrench className="w-3.5 h-3.5 text-blue-500" aria-hidden="true" /> },
  { key: 'work_orders', labelKey: 'nav.workOrders', icon: <ClipboardList className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" /> },
  { key: 'incidents', labelKey: 'common.searchModal.incidents', icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" /> },
  { key: 'users', labelKey: 'common.searchModal.users', icon: <Users className="w-3.5 h-3.5 text-violet-500" aria-hidden="true" /> },
];

/** The second line of a result, composed from its fields in the active language (C-46). */
export function searchSubtitle(item: GlobalSearchItem, t: TFunction): string | null {
  const parts: string[] = [];
  if (item.status) parts.push(enumLabel(item.status));
  if (item.priority) parts.push(t('common.searchModal.priority', { value: enumLabel(item.priority) }));
  if (item.urgency) parts.push(t('common.searchModal.urgency', { value: enumLabel(item.urgency) }));
  if (item.location) parts.push(t('common.searchModal.location', { value: item.location }));
  // Users carry no structured fields: their line is the e-mail the server sends.
  return parts.length > 0 ? parts.join(' · ') : (item.subtitle ?? null);
}

const optionId = (item: GlobalSearchItem) => `global-search-option-${item.type}-${item.id}`;

/**
 * Global search (C-16, RF-11): an accessible combobox. Results come from the server
 * already filtered by company and read permissions; arrows move, Enter opens, Esc closes.
 */
export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GlobalSearchResult>(EMPTY);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const trimmed = query.trim();
  const flat = useMemo(() => GROUPS.flatMap((g) => results[g.key]), [results]);

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => inputRef.current?.focus(), 50);
      return () => clearTimeout(timer);
    }
    setQuery('');
    setResults(EMPTY);
    setSearchError(null);
    setIsLoading(false);
    return undefined;
  }, [isOpen]);

  useEffect(() => {
    if (!trimmed) {
      setResults(EMPTY);
      setSearchError(null);
      setIsLoading(false); // a request superseded by clearing must not leave the spinner on
      return undefined;
    }
    // A response for an older query (or after closing) must not overwrite the current one.
    let stale = false;
    const timer = setTimeout(async () => {
      setIsLoading(true);
      setSearchError(null);
      try {
        const res = await searchApi.search(trimmed);
        if (!stale) {
          setResults(res);
          setActive(0);
        }
      } catch (err) {
        if (stale) return;
        // No dummy results (C-05): empty results + an inline error (typing would stack toasts).
        setResults(EMPTY);
        setSearchError(apiErrorMessage(err, t));
      } finally {
        if (!stale) setIsLoading(false);
      }
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [trimmed, t]);

  if (!isOpen) return null;

  const open = (item: GlobalSearchItem) => {
    navigate(item.url);
    onClose();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown' && flat.length > 0) {
      e.preventDefault();
      setActive((i) => (i + 1) % flat.length);
    } else if (e.key === 'ArrowUp' && flat.length > 0) {
      e.preventDefault();
      setActive((i) => (i - 1 + flat.length) % flat.length);
    } else if (e.key === 'Enter' && flat[active]) {
      e.preventDefault();
      open(flat[active]);
    }
  };

  const activeItem = flat[active];
  const showList = !isLoading && !searchError && flat.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 p-4 bg-slate-900/60 backdrop-blur-sm"
      data-testid="global-search-modal"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('common.searchModal.label')}
        className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 gap-3">
          <Search className="w-5 h-5 text-slate-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={showList}
            aria-controls="global-search-results"
            aria-autocomplete="list"
            aria-activedescendant={showList && activeItem ? optionId(activeItem) : undefined}
            aria-label={t('common.searchModal.label')}
            aria-describedby="global-search-hint"
            maxLength={MAX_QUERY}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t('common.searchModal.placeholder')}
            className="flex-1 bg-transparent border-none text-sm text-slate-900 dark:text-bone placeholder-slate-400 focus:outline-none focus:ring-0"
            data-testid="global-search-input"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label={t('common.searchModal.clear')}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-bone-200"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.searchModal.close')}
            className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-500 dark:text-bone-400 hover:bg-slate-200"
          >
            {KEY_ESCAPE}
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-4 space-y-4" aria-live="polite">
          {isLoading && <p className="text-xs text-center text-slate-400 py-6">{t('common.loading')}</p>}

          {!isLoading && searchError && trimmed && (
            <p role="alert" data-testid="global-search-error" className="text-xs text-center text-rose-600 dark:text-rose-400 py-6">
              {searchError}
            </p>
          )}

          {!isLoading && !searchError && trimmed && flat.length === 0 && (
            <p className="text-xs text-center text-slate-400 py-6">{t('common.searchNoResults', { query: trimmed })}</p>
          )}

          {!trimmed && (
            <p id="global-search-hint" className="text-xs text-center text-slate-400 py-6">
              {t('common.searchModal.hint')}
            </p>
          )}

          {showList && (
            <div id="global-search-results" role="listbox" aria-label={t('common.searchModal.label')} className="space-y-4">
              {GROUPS.filter((g) => results[g.key].length > 0).map((group) => (
                <div key={group.key} role="group" aria-label={t(group.labelKey)}>
                  <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    {group.icon} {t(group.labelKey)}
                  </h4>
                  <div className="space-y-1">
                    {results[group.key].map((item) => {
                      const index = flat.indexOf(item);
                      const selected = index === active;
                      const subtitle = searchSubtitle(item, t);
                      return (
                        <div
                          key={`${item.type}-${item.id}`}
                          id={optionId(item)}
                          role="option"
                          aria-selected={selected}
                          onClick={() => open(item)}
                          onMouseEnter={() => setActive(index)}
                          className={`p-2.5 rounded-xl cursor-pointer flex items-center justify-between transition group ${
                            selected ? 'bg-slate-100 dark:bg-slate-800/80' : 'hover:bg-slate-100 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <div>
                            <p className="text-xs font-semibold text-slate-900 dark:text-bone">{item.title}</p>
                            {subtitle && <p className="text-[11px] text-slate-500 dark:text-bone-400">{subtitle}</p>}
                          </div>
                          <ArrowRight
                            className={`w-4 h-4 text-slate-400 transition ${selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
                            aria-hidden="true"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-3 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex items-center gap-3 text-[11px] text-slate-400">
          <span>{t('common.searchModal.navigate')}</span>
          <span>{t('common.searchModal.select')}</span>
          <span>{t('common.searchModal.escape')}</span>
        </div>
      </div>
    </div>
  );
};
