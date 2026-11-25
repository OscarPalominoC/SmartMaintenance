import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { searchApi } from '../../lib/api/services';
import { apiErrorMessage } from '../../lib/api/apiErrors';
import { GlobalSearchResult } from '../../types/domain';
import { Search, Wrench, ClipboardList, AlertTriangle, Users, X, ArrowRight, CornerDownLeft } from 'lucide-react';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchError, setSearchError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GlobalSearchResult>({
    equipments: [],
    work_orders: [],
    incidents: [],
    users: [],
  });
  const [isLoading, setIsLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 100);
    } else {
      setQuery('');
      setResults({ equipments: [], work_orders: [], incidents: [], users: [] });
      setSearchError(null);
      setIsLoading(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!query.trim()) {
      setResults({ equipments: [], work_orders: [], incidents: [], users: [] });
      setSearchError(null);
      setIsLoading(false); // a request superseded by clearing must not leave the spinner on
      return;
    }

    // A response for an older query (or after closing) must not overwrite the current one.
    let stale = false;
    const timer = setTimeout(async () => {
      setIsLoading(true);
      setSearchError(null);
      try {
        const res = await searchApi.search(query);
        if (!stale) setResults(res as GlobalSearchResult); // service type is loose until C-09
      } catch (err) {
        if (stale) return;
        // No dummy results (C-05): empty results + an inline error (typing would stack toasts).
        setResults({ equipments: [], work_orders: [], incidents: [], users: [] });
        setSearchError(apiErrorMessage(err, t));
      } finally {
        if (!stale) setIsLoading(false);
      }
    }, 250);

    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query]);

  if (!isOpen) return null;

  const handleSelect = (url: string) => {
    navigate(url);
    onClose();
  };

  const hasResults =
    results.equipments.length > 0 ||
    results.work_orders.length > 0 ||
    results.incidents.length > 0 ||
    results.users.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 p-4 bg-slate-900/60 backdrop-blur-sm" data-testid="global-search-modal">
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="flex items-center px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 gap-3">
          <Search className="w-5 h-5 text-slate-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Buscar equipos, órdenes de trabajo, incidencias, técnicos..."
            className="flex-1 bg-transparent border-none text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-0"
            data-testid="global-search-input"
          />
          {query && (
            <button onClick={() => setQuery('')} className="p-1 rounded-lg text-slate-400 hover:text-slate-600">
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={onClose}
            className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-500 hover:bg-slate-200"
          >
            ESC
          </button>
        </div>

        {/* Results Body */}
        <div className="max-h-96 overflow-y-auto p-4 space-y-4">
          {isLoading && (
            <p className="text-xs text-center text-slate-400 py-6">{t('common.loading')}</p>
          )}

          {!isLoading && searchError && query && (
            <p role="alert" data-testid="global-search-error" className="text-xs text-center text-rose-600 dark:text-rose-400 py-6">
              {searchError}
            </p>
          )}

          {!isLoading && !searchError && !hasResults && query && (
            <p className="text-xs text-center text-slate-400 py-6">
              {t('common.searchNoResults', { query })}
            </p>
          )}

          {!isLoading && !query && (
            <div className="text-center py-6">
              <p className="text-xs text-slate-400">
                Escribe para buscar instantáneamente en toda la plataforma
              </p>
              <div className="flex justify-center gap-2 mt-3">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Haas VF-2SS
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  OT #1
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Falla banda
                </span>
              </div>
            </div>
          )}

          {/* Equipments */}
          {results.equipments.length > 0 && (
            <div>
              <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-blue-500" /> {t('nav.equipment')}
              </h4>
              <div className="space-y-1">
                {results.equipments.map(e => (
                  <div
                    key={e.id}
                    onClick={() => handleSelect(e.url)}
                    className="p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/80 cursor-pointer flex items-center justify-between transition group"
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">{e.title}</p>
                      {e.subtitle && <p className="text-[11px] text-slate-500">{e.subtitle}</p>}
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 opacity-0 group-hover:opacity-100 transition" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Work Orders */}
          {results.work_orders.length > 0 && (
            <div>
              <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <ClipboardList className="w-3.5 h-3.5 text-emerald-500" /> {t('nav.workOrders')}
              </h4>
              <div className="space-y-1">
                {results.work_orders.map(w => (
                  <div
                    key={w.id}
                    onClick={() => handleSelect(w.url)}
                    className="p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/80 cursor-pointer flex items-center justify-between transition group"
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">{w.title}</p>
                      {w.subtitle && <p className="text-[11px] text-slate-500">{w.subtitle}</p>}
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 opacity-0 group-hover:opacity-100 transition" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Incidents */}
          {results.incidents.length > 0 && (
            <div>
              <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> Incidencias
              </h4>
              <div className="space-y-1">
                {results.incidents.map(i => (
                  <div
                    key={i.id}
                    onClick={() => handleSelect(i.url)}
                    className="p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/80 cursor-pointer flex items-center justify-between transition group"
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">{i.title}</p>
                      {i.subtitle && <p className="text-[11px] text-slate-500">{i.subtitle}</p>}
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 opacity-0 group-hover:opacity-100 transition" />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1"><CornerDownLeft className="w-3 h-3" /> para seleccionar</span>
            <span>ESC para cerrar</span>
          </div>
          <span>SmartMaintenance Global Search</span>
        </div>
      </div>
    </div>
  );
};
