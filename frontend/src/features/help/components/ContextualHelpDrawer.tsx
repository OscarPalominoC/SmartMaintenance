import React, { useId, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  X,
  HelpCircle,
  Sparkles,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Search,
  CheckCircle,
  BookOpen,
  MessageSquare
} from 'lucide-react';
import { contextualRoutesMap, faqsData, helpCategories } from '../data/helpData';
import { ContactSupportModal } from './ContactSupportModal';
import { useDialog } from '../../../lib/ui/useDialog';

interface ContextualHelpDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ContextualHelpDrawer: React.FC<ContextualHelpDrawerProps> = ({ isOpen, onClose }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isEn = i18n.language.startsWith('en');

  const [expandedFaqId, setExpandedFaqId] = useState<number | null>(null);
  const [drawerSearch, setDrawerSearch] = useState('');
  const [supportModalOpen, setSupportModalOpen] = useState(false);

  // Escape, focus trap and focus return shared with every dialog (C-23).
  const drawerTitleId = useId();
  const drawerRef = useDialog<HTMLDivElement>(isOpen, onClose);

  if (!isOpen) return null;

  // Find contextual mapping
  const currentPath = location.pathname;
  const mapping =
    contextualRoutesMap[currentPath] ||
    Object.values(contextualRoutesMap).find((m) => currentPath.startsWith(m.routePattern)) ||
    contextualRoutesMap['/dashboard'];

  const topicTitle = isEn ? mapping.topic_en : mapping.topic_es;
  const topicDesc = isEn ? mapping.description_en : mapping.description_es;
  const quickTips = isEn ? mapping.quickTips_en : mapping.quickTips_es;

  // Suggested FAQs for current view
  const contextualFaqs = faqsData.filter((f) => mapping.suggestedFaqIds.includes(f.id));

  // Search filtering inside drawer
  const searchResults = drawerSearch.trim()
    ? faqsData.filter(
        (f) =>
          f.question_es.toLowerCase().includes(drawerSearch.toLowerCase()) ||
          f.question_en.toLowerCase().includes(drawerSearch.toLowerCase()) ||
          f.answer_es.toLowerCase().includes(drawerSearch.toLowerCase()) ||
          f.answer_en.toLowerCase().includes(drawerSearch.toLowerCase())
      )
    : [];

  const handleOpenFullHelp = () => {
    onClose();
    navigate(`/help?category=${mapping.primaryCategoryId}`);
  };

  return (
    <>
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={drawerTitleId}
        data-testid="contextual-help-drawer"
        className="fixed inset-0 z-50 overflow-hidden"
      >
        {/* Backdrop */}
        <div
          className="absolute inset-0 bg-black/50 backdrop-blur-xs transition-opacity animate-in fade-in"
          onClick={onClose}
        />

        <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
          <div className="w-screen max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col animate-in slide-in-from-right duration-300">
            {/* Drawer Header */}
            <div className="px-6 py-5 bg-gradient-to-r from-blue-600 to-indigo-700 text-bone flex items-center justify-between shrink-0 shadow-md">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white/10 rounded-xl backdrop-blur-md">
                  <HelpCircle className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-white/20 text-[10px] font-bold uppercase tracking-wider">
                      {isEn ? 'Contextual Guide' : 'Guía Contextual'}
                    </span>
                  </div>
                  <h3 id={drawerTitleId} className="font-bold text-base text-bone leading-tight mt-0.5">
                    {isEn ? 'Smart Assistant' : 'Asistente de Ayuda'}
                  </h3>
                </div>
              </div>
              <button
                onClick={onClose}
                className="p-1.5 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors"
                title={t('common.close')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Search inside Drawer */}
            <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder={isEn ? 'Search help or questions...' : 'Buscar ayuda o preguntas...'}
                  value={drawerSearch}
                  onChange={(e) => setDrawerSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-bone placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
                />
                {drawerSearch && (
                  <button
                    onClick={() => setDrawerSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-bone-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {drawerSearch.trim() ? (
                /* Search Results View */
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-500 dark:text-bone-400 uppercase tracking-wider">
                      {isEn ? `Results for "${drawerSearch}"` : `Resultados para "${drawerSearch}"`}
                    </h4>
                    <span className="text-xs text-blue-600 dark:text-blue-400 font-bold">
                      {searchResults.length} {isEn ? 'found' : 'encontrados'}
                    </span>
                  </div>

                  {searchResults.length === 0 ? (
                    <div className="text-center py-8 text-xs text-slate-400">
                      {isEn
                        ? 'No direct matches found. Try exploring the full Help Center.'
                        : 'No se encontraron coincidencias directas. Explora el Centro de Ayuda completo.'}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {searchResults.map((faq) => {
                        const isExpanded = expandedFaqId === faq.id;
                        return (
                          <div
                            key={faq.id}
                            data-testid={`faq-item-${faq.id}`}
                            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 overflow-hidden"
                          >
                            <button
                              onClick={() => setExpandedFaqId(isExpanded ? null : faq.id)}
                              className="w-full px-4 py-3 text-left flex items-start justify-between gap-2 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition"
                            >
                              <span className="text-xs font-bold text-slate-800 dark:text-bone">
                                {isEn ? faq.question_en : faq.question_es}
                              </span>
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                              )}
                            </button>
                            {isExpanded && (
                              <div className="px-4 pb-3 pt-1 text-xs text-slate-600 dark:text-bone-300 border-t border-slate-100 dark:border-slate-800 leading-relaxed whitespace-pre-line">
                                {isEn ? faq.answer_en : faq.answer_es}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                /* Contextual View */
                <>
                  {/* Context Card */}
                  <div className="p-5 rounded-2xl bg-gradient-to-br from-blue-50/80 to-indigo-50/40 dark:from-blue-950/30 dark:to-indigo-950/20 border border-blue-100 dark:border-blue-900/50 space-y-3">
                    <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-bold text-xs">
                      <Sparkles className="w-4 h-4" />
                      <span>{isEn ? 'Active Screen Guide' : 'Guía de la Pantalla Actual'}</span>
                    </div>
                    <h4
                      data-testid="contextual-topic-title"
                      className="text-base font-bold text-slate-900 dark:text-bone leading-tight"
                    >
                      {topicTitle}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-bone-300 leading-relaxed">
                      {topicDesc}
                    </p>
                  </div>

                  {/* Quick Tips */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold text-slate-500 dark:text-bone-400 uppercase tracking-wider flex items-center gap-1.5">
                      <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />
                      {isEn ? 'Recommended Actions' : 'Consejos y Acciones Clave'}
                    </h4>
                    <div className="space-y-2">
                      {quickTips.map((tip, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-bone-300"
                        >
                          <span className="w-4 h-4 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <span className="leading-snug">{tip}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Related Contextual FAQs */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold text-slate-500 dark:text-bone-400 uppercase tracking-wider">
                      {isEn ? 'Frequently Asked on this screen' : 'Preguntas Frecuentes de esta pantalla'}
                    </h4>
                    <div className="space-y-2">
                      {contextualFaqs.map((faq) => {
                        const isExpanded = expandedFaqId === faq.id;
                        return (
                          <div
                            key={faq.id}
                            data-testid={`faq-item-${faq.id}`}
                            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/30 overflow-hidden shadow-xs"
                          >
                            <button
                              data-testid={`faq-toggle-${faq.id}`}
                              onClick={() => setExpandedFaqId(isExpanded ? null : faq.id)}
                              className="w-full px-4 py-3 text-left flex items-start justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
                            >
                              <span className="text-xs font-bold text-slate-800 dark:text-bone">
                                {isEn ? faq.question_en : faq.question_es}
                              </span>
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                              )}
                            </button>
                            {isExpanded && (
                              <div
                                data-testid={`faq-answer-${faq.id}`}
                                className="px-4 pb-3 pt-1 text-xs text-slate-600 dark:text-bone-300 border-t border-slate-100 dark:border-slate-800 leading-relaxed whitespace-pre-line bg-slate-50/50 dark:bg-slate-800/20"
                              >
                                {isEn ? faq.answer_en : faq.answer_es}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Drawer Footer Actions */}
            <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 shrink-0 space-y-2">
              <button
                onClick={handleOpenFullHelp}
                className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-blue-500/20 transition cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
                <span>{isEn ? 'Open Full Help Center' : 'Abrir Centro de Ayuda Completo'}</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-80" />
              </button>

              <button
                onClick={() => setSupportModalOpen(true)}
                className="w-full py-2 px-4 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-bone-300 border border-slate-200 dark:border-slate-700 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5 text-blue-500" />
                <span>{isEn ? 'Need help? Contact support' : '¿Dudas? Contactar soporte'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <ContactSupportModal
        isOpen={supportModalOpen}
        onClose={() => setSupportModalOpen(false)}
      />
    </>
  );
};
