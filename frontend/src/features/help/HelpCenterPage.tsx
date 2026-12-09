import React, { useState, useMemo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import {
  Search,
  HelpCircle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Sparkles,
  LifeBuoy,
  MessageSquare,
  ArrowRight,
  ShieldCheck,
  Zap,
  CheckCircle2,
  FileText,
  SlidersHorizontal,
  X
} from 'lucide-react';
import {
  faqsData,
  helpCategories,
  HelpCategory,
  HelpArticle,
  FAQItem
} from './data/helpData';
import { ArticleModal } from './components/ArticleModal';
import { ContactSupportModal } from './components/ContactSupportModal';

export const HelpCenterPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language.startsWith('en');
  const [searchParams, setSearchParams] = useSearchParams();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [expandedFaqId, setExpandedFaqId] = useState<number | null>(null);

  // Modals state
  const [activeArticle, setActiveArticle] = useState<HelpArticle | null>(null);
  const [activeCategoryTitle, setActiveCategoryTitle] = useState<string>('');
  const [isArticleModalOpen, setIsArticleModalOpen] = useState(false);
  const [isSupportModalOpen, setIsSupportModalOpen] = useState(false);

  // Sync category filter with query parameter if present
  useEffect(() => {
    const cat = searchParams.get('category');
    if (cat && (cat === 'all' || helpCategories.some((c) => c.id === cat))) {
      setSelectedCategoryFilter(cat);
      // Smooth scroll to articles/faq
      const el = document.getElementById('articles-section');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
  }, [searchParams]);

  // Filtered FAQs based on search and category filter
  const filteredFaqs = useMemo(() => {
    return faqsData.filter((faq) => {
      const matchesCat =
        selectedCategoryFilter === 'all' || faq.category_id === selectedCategoryFilter;
      if (!matchesCat) return false;

      if (!searchTerm.trim()) return true;
      const term = searchTerm.toLowerCase();
      return (
        faq.question_es.toLowerCase().includes(term) ||
        faq.question_en.toLowerCase().includes(term) ||
        faq.answer_es.toLowerCase().includes(term) ||
        faq.answer_en.toLowerCase().includes(term) ||
        faq.tags.some((tag) => tag.toLowerCase().includes(term))
      );
    });
  }, [selectedCategoryFilter, searchTerm]);

  // Filtered Articles based on search and category filter
  const filteredCategories = useMemo(() => {
    if (selectedCategoryFilter !== 'all') {
      return helpCategories.filter((c) => c.id === selectedCategoryFilter);
    }
    return helpCategories;
  }, [selectedCategoryFilter]);

  const handleOpenArticle = (article: HelpArticle, categoryTitle: string) => {
    setActiveArticle(article);
    setActiveCategoryTitle(categoryTitle);
    setIsArticleModalOpen(true);
  };

  const handleSelectFaqFromArticle = (faqId: number) => {
    setExpandedFaqId(faqId);
    const el = document.getElementById(`faq-item-${faqId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <div className="space-y-12 pb-16">
      {/* 1. Hero Search Section */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 p-8 sm:p-12 text-bone shadow-2xl border border-white/10">
        <div className="absolute -right-16 -top-16 w-80 h-80 bg-blue-500/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -left-16 -bottom-16 w-80 h-80 bg-indigo-500/20 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 max-w-3xl mx-auto text-center space-y-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-xs font-semibold text-blue-200">
            <Sparkles className="w-4 h-4 text-blue-400" />
            <span>{isEn ? 'SmartMaintenance Knowledge Hub' : 'Base de Conocimiento SmartMaintenance'}</span>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-bone leading-tight">
            {isEn ? 'How can we help you today?' : '¿Cómo podemos ayudarte?'}
          </h1>

          <p className="text-sm sm:text-base text-slate-300 max-w-xl mx-auto leading-relaxed">
            {isEn
              ? 'Find answers, master equipment management, configure permissions, and explore technical guides.'
              : 'Encuentra respuestas inmediatas, aprende a gestionar tus equipos, configurar roles y optimizar tu planta.'}
          </p>

          {/* Search Box */}
          <div className="relative max-w-2xl mx-auto pt-2">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
            <input
              type="text"
              data-testid="help-search-input"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                isEn
                  ? 'Search questions, topics (e.g. work orders, permissions, reports)...'
                  : '🔍 Buscar en el Centro de ayuda (ej. órdenes de trabajo, permisos, reportes)...'
              }
              className="w-full pl-12 pr-10 py-4 text-sm rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md text-slate-900 dark:text-bone placeholder:text-slate-400 shadow-xl focus:outline-none focus:ring-4 focus:ring-blue-500/40 border border-white/20 transition"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-bone"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 2. Categorías (11 Categorías) */}
      <section className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-bone flex items-center gap-2">
              <span>{isEn ? 'Explore Categories' : 'Categorías'}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-bone-400 mt-1">
              {isEn
                ? 'Select a category to browse detailed articles and guides'
                : 'Selecciona una categoría para explorar artículos y guías temáticas'}
            </p>
          </div>

          {selectedCategoryFilter !== 'all' && (
            <button
              onClick={() => {
                setSelectedCategoryFilter('all');
                setSearchParams({});
              }}
              className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              {isEn ? 'Show All Categories' : 'Ver Todas las Categorías'}
            </button>
          )}
        </div>

        <div
          data-testid="help-categories-grid"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4"
        >
          {helpCategories.map((cat) => {
            const isSelected = selectedCategoryFilter === cat.id;
            return (
              <div
                key={cat.id}
                data-testid={`category-card-${cat.id}`}
                onClick={() => {
                  const next = isSelected ? 'all' : cat.id;
                  setSelectedCategoryFilter(next);
                  setSearchParams(next === 'all' ? {} : { category: next });
                }}
                className={`group p-5 rounded-2xl border transition-all duration-200 cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? 'bg-blue-50/90 dark:bg-blue-950/40 border-blue-500 shadow-md ring-2 ring-blue-500/20'
                    : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-700 hover:shadow-lg hover:-translate-y-0.5'
                }`}
              >
                <div>
                  <div className="text-3xl mb-3">{cat.icon}</div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-bone group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                    {isEn ? cat.title_en : cat.title_es}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-bone-400 line-clamp-2 mt-1">
                    {isEn ? cat.description_en : cat.description_es}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-bold text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                  <span>{cat.articles.length} {isEn ? 'articles' : 'artículos'}</span>
                  <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Featured & Detailed Articles */}
      <section id="articles-section" className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-bone flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-blue-500" />
              <span>{isEn ? 'Guides & Articles' : 'Guías y Artículos'}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-bone-400 mt-1">
              {selectedCategoryFilter === 'all'
                ? isEn ? 'Comprehensive documentation across all modules' : 'Documentación completa de todos los módulos'
                : isEn ? 'Showing articles for selected category' : 'Artículos correspondientes a la categoría seleccionada'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredCategories.flatMap((cat) =>
            cat.articles.map((article) => (
              <div
                key={article.id}
                onClick={() => handleOpenArticle(article, isEn ? cat.title_en : cat.title_es)}
                className="group p-5 rounded-2xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-700 shadow-xs hover:shadow-xl transition-all duration-200 cursor-pointer flex flex-col justify-between"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">{cat.icon}</span>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded-md">
                      {isEn ? cat.title_en : cat.title_es}
                    </span>
                  </div>
                  <h4 className="font-bold text-sm text-slate-900 dark:text-bone group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors leading-snug">
                    {isEn ? article.title_en : article.title_es}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-bone-400 line-clamp-3 leading-relaxed">
                    {isEn ? article.summary_en : article.summary_es}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-bold text-blue-600 dark:text-blue-400">
                  <span>{isEn ? 'Read Guide' : 'Ver Guía Completa'}</span>
                  <ArrowRight className="w-4 h-4 transform group-hover:translate-x-1 transition-transform" />
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* 4. Preguntas Frecuentes (FAQ - 25 Questions) */}
      <section className="space-y-6 pt-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-bone flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-indigo-500" />
              <span>{isEn ? 'Frequently Asked Questions (FAQ)' : 'Preguntas Frecuentes'}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-bone-400 mt-1">
              {isEn
                ? 'Answers to the most common questions regarding permissions, work orders, photos, and compliance'
                : 'Respuestas a las 25 consultas más habituales sobre permisos, órdenes de trabajo, evidencias y auditoría'}
            </p>
          </div>

          {/* Category Filter Pills for FAQ */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-2 sm:pb-0 max-w-full">
            <button
              onClick={() => setSelectedCategoryFilter('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                selectedCategoryFilter === 'all'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-bone-300 hover:bg-slate-200'
              }`}
            >
              {isEn ? 'All' : 'Todas'} ({faqsData.length})
            </button>
            {helpCategories.slice(0, 5).map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedCategoryFilter(c.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer flex items-center gap-1 ${
                  selectedCategoryFilter === c.id
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-bone-300 hover:bg-slate-200'
                }`}
              >
                <span>{c.icon}</span>
                <span>{isEn ? c.title_en : c.title_es}</span>
              </button>
            ))}
          </div>
        </div>

        {/* FAQ Accordion List */}
        <div className="space-y-3">
          {filteredFaqs.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-2">
              <HelpCircle className="w-8 h-8 text-slate-400 mx-auto" />
              <h4 className="text-sm font-bold text-slate-700 dark:text-bone-200">
                {isEn ? 'No questions match your search' : 'No se encontraron preguntas coincidentes'}
              </h4>
              <p className="text-xs text-slate-500 dark:text-bone-400">
                {isEn ? 'Try different keywords or browse categories above.' : 'Prueba con otros términos o navega por las categorías superiores.'}
              </p>
            </div>
          ) : (
            filteredFaqs.map((faq) => {
              const isExpanded = expandedFaqId === faq.id;
              const question = isEn ? faq.question_en : faq.question_es;
              const answer = isEn ? faq.answer_en : faq.answer_es;

              return (
                <div
                  key={faq.id}
                  id={`faq-item-${faq.id}`}
                  data-testid={`faq-item-${faq.id}`}
                  className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
                    isExpanded
                      ? 'bg-white dark:bg-slate-900 border-blue-500 shadow-md'
                      : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <button
                    data-testid={`faq-toggle-${faq.id}`}
                    onClick={() => setExpandedFaqId(isExpanded ? null : faq.id)}
                    className="w-full p-5 text-left flex items-start justify-between gap-4 cursor-pointer"
                  >
                    <div className="flex items-start gap-3">
                      <span className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                        {faq.id}
                      </span>
                      <span className="text-sm font-bold text-slate-900 dark:text-bone leading-snug">
                        {question}
                      </span>
                    </div>

                    <div className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-bone shrink-0 mt-0.5">
                      {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                    </div>
                  </button>

                  {isExpanded && (
                    <div
                      data-testid={`faq-answer-${faq.id}`}
                      className="px-6 pb-5 pt-2 text-xs sm:text-sm text-slate-600 dark:text-bone-300 border-t border-slate-100 dark:border-slate-800/80 leading-relaxed whitespace-pre-line bg-slate-50/50 dark:bg-slate-800/20"
                    >
                      {answer}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 5. Support / Contact Banner */}
      <section className="p-8 sm:p-10 rounded-3xl bg-gradient-to-r from-blue-600 via-indigo-600 to-indigo-800 text-bone shadow-xl flex flex-col sm:flex-row items-center justify-between gap-6">
        <div className="space-y-2 text-center sm:text-left">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md text-xs font-bold text-blue-100">
            <LifeBuoy className="w-4 h-4" />
            <span>{isEn ? 'Support Desk' : '¿Necesitas más ayuda?'}</span>
          </div>
          <h3 className="text-2xl font-black">
            {isEn ? "Didn't find what you were looking for?" : '¿No encontraste lo que buscabas?'}
          </h3>
          <p className="text-xs sm:text-sm text-blue-100 max-w-lg">
            {isEn
              ? 'Our engineering and technical operations team is available to assist you with system setup and troubleshooting.'
              : 'Nuestro equipo de soporte técnico está disponible para ayudarte a configurar tus procesos o resolver incidencias.'}
          </p>
        </div>

        <button
          data-testid="contact-support-btn"
          onClick={() => setIsSupportModalOpen(true)}
          className="px-6 py-3.5 bg-white text-blue-700 hover:bg-blue-50 font-bold text-xs rounded-2xl shadow-xl hover:scale-105 transition-all flex items-center gap-2 shrink-0 cursor-pointer"
        >
          <MessageSquare className="w-4 h-4 text-blue-600" />
          <span>{isEn ? 'Contact Support' : 'Contactar soporte'}</span>
        </button>
      </section>

      {/* Article Detail Modal */}
      <ArticleModal
        article={activeArticle}
        categoryTitle={activeCategoryTitle}
        isOpen={isArticleModalOpen}
        onClose={() => setIsArticleModalOpen(false)}
        onSelectFaq={handleSelectFaqFromArticle}
      />

      {/* Contact Support Modal */}
      <ContactSupportModal
        isOpen={isSupportModalOpen}
        onClose={() => setIsSupportModalOpen(false)}
      />
    </div>
  );
};
