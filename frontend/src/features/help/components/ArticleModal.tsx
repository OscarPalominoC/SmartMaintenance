import React, { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { X, BookOpen, CheckCircle2, ArrowRight } from 'lucide-react';
import { HelpArticle, faqsData } from '../data/helpData';
import { useDialog } from '../../../lib/ui/useDialog';

interface ArticleModalProps {
  article: HelpArticle | null;
  categoryTitle?: string;
  isOpen: boolean;
  onClose: () => void;
  onSelectFaq?: (faqId: number) => void;
}

export const ArticleModal: React.FC<ArticleModalProps> = ({
  article,
  categoryTitle,
  isOpen,
  onClose,
  onSelectFaq,
}) => {
  const { i18n } = useTranslation();
  const isEn = i18n.language.startsWith('en');

  // Escape, focus trap and focus return shared with every dialog (C-23).
  const dialogTitleId = useId();
  const dialogRef = useDialog<HTMLDivElement>(isOpen && !!article, onClose);

  if (!isOpen || !article) return null;

  const title = isEn ? article.title_en : article.title_es;
  const summary = isEn ? article.summary_en : article.summary_es;
  const content = isEn ? article.content_en : article.content_es;

  const relatedFaqs = article.relatedFaqIds
    ? faqsData.filter((faq) => article.relatedFaqIds?.includes(faq.id))
    : [];

  return (
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={dialogTitleId}
      data-testid="article-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-6 py-5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-100 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 rounded-xl">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              {categoryTitle && (
                <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
                  {categoryTitle}
                </span>
              )}
              <h3 id={dialogTitleId} className="font-bold text-base text-slate-800 dark:text-white leading-tight">
                {title}
              </h3>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {/* Summary Callout */}
          <div className="p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 text-blue-900 dark:text-blue-200 font-medium">
            {summary}
          </div>

          {/* Step-by-step content points */}
          <div className="space-y-3">
            <h4 className="font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              {isEn ? 'Step-by-step instructions' : 'Instrucciones paso a paso'}
            </h4>
            <div className="space-y-2.5 pl-2">
              {content.map((point, index) => (
                <div key={index} className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5">
                    {index + 1}
                  </span>
                  <div
                    className="flex-1"
                    dangerouslySetInnerHTML={{
                      __html: point.replace(
                        /\*\*(.*?)\*\*/g,
                        '<strong class="text-slate-900 dark:text-white font-semibold">$1</strong>'
                      ),
                    }}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Related FAQs */}
          {relatedFaqs.length > 0 && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <h4 className="font-bold text-xs text-slate-800 dark:text-slate-200 mb-2">
                {isEn ? 'Related Questions:' : 'Preguntas relacionadas:'}
              </h4>
              <div className="space-y-1.5">
                {relatedFaqs.map((faq) => (
                  <button
                    key={faq.id}
                    onClick={() => {
                      if (onSelectFaq) onSelectFaq(faq.id);
                      onClose();
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 hover:bg-blue-50 dark:hover:bg-blue-950/30 text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 font-medium transition flex items-center justify-between group"
                  >
                    <span>{isEn ? faq.question_en : faq.question_es}</span>
                    <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800 flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition cursor-pointer"
          >
            {isEn ? 'Close' : 'Entendido'}
          </button>
        </div>
      </div>
    </div>
  );
};
