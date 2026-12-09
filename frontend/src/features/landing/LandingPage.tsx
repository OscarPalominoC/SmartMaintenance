import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Wrench,
  ShieldCheck,
  Calendar,
  BarChart3,
  CheckCircle2,
  ArrowRight,
  Zap,
  Building2,
  Clock,
  Check,
  HelpCircle,
  FileText,
  Globe
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { APP_EDITION, APP_INITIALS, APP_NAME, APP_NAME_FULL } from '../../lib/brand';

export const LandingPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');

  const pricingPlans = [
    {
      name: t('landing.pricing.plans.starter.name'),
      price: billingCycle === 'monthly' ? '$49' : '$39',
      period: billingCycle === 'monthly' ? '/mo' : '/mo billed annually',
      description: t('landing.pricing.plans.starter.desc'),
      features: (t('landing.pricing.plans.starter.features', { returnObjects: true }) as string[]) || [],
      popular: false,
      cta: t('landing.pricing.cta.starter'),
    },
    {
      name: t('landing.pricing.plans.professional.name'),
      price: billingCycle === 'monthly' ? '$99' : '$79',
      period: billingCycle === 'monthly' ? '/mo' : '/mo billed annually',
      description: t('landing.pricing.plans.professional.desc'),
      features: (t('landing.pricing.plans.professional.features', { returnObjects: true }) as string[]) || [],
      popular: true,
      cta: t('landing.pricing.cta.professional'),
    },
    {
      name: t('landing.pricing.plans.enterprise.name'),
      price: billingCycle === 'monthly' ? '$249' : '$199',
      period: billingCycle === 'monthly' ? '/mo' : '/mo billed annually',
      description: t('landing.pricing.plans.enterprise.desc'),
      features: (t('landing.pricing.plans.enterprise.features', { returnObjects: true }) as string[]) || [],
      popular: false,
      cta: t('landing.pricing.cta.enterprise'),
    },
  ];

  return (
    <div className="min-h-screen bg-bg-light dark:bg-bg-dark text-on-surface dark:text-bone selection:bg-brand-500 selection:text-white font-sans">
      {/* ─── Navigation Bar ─── */}
      <header className="sticky top-0 z-50 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-border-light dark:border-border-dark">
        <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary-container flex items-center justify-center text-white font-black text-xl shadow-md">
              {APP_INITIALS}
            </div>
            <div>
              <span className="text-xl font-black tracking-tight text-on-surface dark:text-bone block">
                {APP_NAME}
              </span>
              <span className="text-[10px] text-primary dark:text-brand-300 font-bold uppercase tracking-widest block -mt-1">
                {APP_EDITION}
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-8 text-sm font-semibold text-secondary">
            <a href="#features" className="hover:text-primary dark:hover:text-brand-200 transition-colors">{t('landing.nav.features')}</a>
            <a href="#pricing" className="hover:text-primary dark:hover:text-brand-200 transition-colors">{t('landing.nav.pricing')}</a>
            <a href="#faq" className="hover:text-primary dark:hover:text-brand-200 transition-colors">{t('landing.nav.faq')}</a>
          </nav>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                const next = i18n.language === 'en' ? 'es' : 'en';
                i18n.changeLanguage(next);
                localStorage.setItem('sm-lang', next);
              }}
              className="flex items-center gap-1 text-xs font-bold text-secondary hover:text-primary dark:hover:text-brand-200 bg-surface-container-low px-2.5 py-1.5 rounded-lg border border-border-light transition-colors"
            >
              <Globe className="w-3.5 h-3.5" />
              {i18n.language === 'en' ? '🇺🇸 EN' : '🇪🇸 ES'}
            </button>
            <Link to="/login">
              <Button variant="ghost" size="sm" className="font-semibold text-secondary hover:text-on-surface">
                {t('landing.nav.login')}
              </Button>
            </Link>
            <Link to="/register">
              <Button variant="primary" size="sm" className="font-semibold shadow-md">
                {t('landing.nav.getStarted')}
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* ─── Hero Section ─── */}
      <section className="relative overflow-hidden pt-20 pb-28 border-b border-border-light dark:border-border-dark">
        <div className="max-w-7xl mx-auto px-6 text-center">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary/10 border border-primary/20 text-primary dark:text-brand-300 text-xs font-bold uppercase tracking-wider mb-8">
            <Zap className="w-3.5 h-3.5" />
            {t('landing.hero.badge')}
          </div>

          <h1 className="text-4xl sm:text-6xl lg:text-7xl font-black tracking-tight text-on-surface dark:text-bone max-w-4xl mx-auto leading-tight whitespace-pre-line">
            {t('landing.hero.title')}
          </h1>

          <p className="text-lg sm:text-xl text-secondary max-w-2xl mx-auto mt-6">
            {t('landing.hero.subtitle')}
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mt-10">
            <Link to="/register" className="w-full sm:w-auto">
              <Button variant="primary" size="lg" className="w-full font-bold px-8 shadow-xl shadow-brand-500/20 flex items-center justify-center gap-2">
                {t('landing.hero.ctaPrimary')}
                <ArrowRight className="w-5 h-5" />
              </Button>
            </Link>
            <Link to="/login" className="w-full sm:w-auto">
              <Button variant="outline" size="lg" className="w-full font-bold px-8">
                {t('landing.hero.ctaSecondary')}
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* ─── Features Section ─── */}
      <section id="features" className="py-24 max-w-7xl mx-auto px-6">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <h2 className="text-3xl font-black text-on-surface dark:text-bone tracking-tight">
            {t('landing.features.title')}
          </h2>
          <p className="text-base text-secondary mt-2">
            {t('landing.features.subtitle')}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="p-8 rounded-2xl bg-surface-container-lowest dark:bg-card-dark border border-border-light dark:border-border-dark shadow-soft">
            <div className="w-12 h-12 rounded-xl bg-primary-container text-white flex items-center justify-center mb-6">
              <Wrench className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-on-surface dark:text-bone mb-2">
              {t('landing.features.f1Title')}
            </h3>
            <p className="text-sm text-secondary leading-relaxed">
              {t('landing.features.f1Desc')}
            </p>
          </div>

          <div className="p-8 rounded-2xl bg-surface-container-lowest dark:bg-card-dark border border-border-light dark:border-border-dark shadow-soft">
            <div className="w-12 h-12 rounded-xl bg-primary-container text-white flex items-center justify-center mb-6">
              <Calendar className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-on-surface dark:text-bone mb-2">
              {t('landing.features.f2Title')}
            </h3>
            <p className="text-sm text-secondary leading-relaxed">
              {t('landing.features.f2Desc')}
            </p>
          </div>

          <div className="p-8 rounded-2xl bg-surface-container-lowest dark:bg-card-dark border border-border-light dark:border-border-dark shadow-soft">
            <div className="w-12 h-12 rounded-xl bg-primary-container text-white flex items-center justify-center mb-6">
              <FileText className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-on-surface dark:text-bone mb-2">
              {t('landing.features.f3Title')}
            </h3>
            <p className="text-sm text-secondary leading-relaxed">
              {t('landing.features.f3Desc')}
            </p>
          </div>
        </div>
      </section>

      {/* ─── Pricing Section ─── */}
      <section id="pricing" className="py-24 bg-surface-container-low dark:bg-slate-900 border-t border-border-light dark:border-border-dark">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <h2 className="text-3xl font-black text-on-surface dark:text-bone tracking-tight">
              {t('landing.pricing.title')}
            </h2>
            <p className="text-base text-secondary mt-2">
              {t('landing.pricing.subtitle')}
            </p>

            <div className="mt-8 inline-flex p-1 rounded-xl bg-surface-container-lowest dark:bg-slate-800 border border-border-light dark:border-border-dark">
              <button
                onClick={() => setBillingCycle('monthly')}
                className={`px-5 py-2 rounded-lg text-xs font-bold transition-all ${
                  billingCycle === 'monthly'
                    ? 'bg-primary text-white shadow-xs'
                    : 'text-secondary hover:text-on-surface'
                }`}
              >
                {t('landing.pricing.monthly')}
              </button>
              <button
                onClick={() => setBillingCycle('yearly')}
                className={`px-5 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  billingCycle === 'yearly'
                    ? 'bg-primary text-white shadow-xs'
                    : 'text-secondary hover:text-on-surface'
                }`}
              >
                {t('landing.pricing.yearly')}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-stretch">
            {pricingPlans.map((plan) => (
              <div
                key={plan.name}
                className={`relative flex flex-col p-8 rounded-2xl bg-surface-container-lowest dark:bg-card-dark border transition-all ${
                  plan.popular
                    ? 'border-primary ring-2 ring-primary shadow-xl scale-105 z-10'
                    : 'border-border-light dark:border-border-dark shadow-soft'
                }`}
              >
                {plan.popular && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-3 py-1 bg-primary text-white text-[11px] font-black uppercase tracking-wider rounded-full shadow-md">
                    {t('landing.pricing.popular')}
                  </div>
                )}
                <div className="mb-6">
                  <h3 className="text-xl font-bold text-on-surface dark:text-bone">{plan.name}</h3>
                  <p className="text-xs text-secondary mt-1">{plan.description}</p>
                </div>
                <div className="flex items-baseline gap-1 mb-6">
                  <span className="text-4xl font-black text-on-surface dark:text-bone">{plan.price}</span>
                  <span className="text-xs font-semibold text-secondary">{plan.period}</span>
                </div>
                <ul className="space-y-3 mb-8 flex-1">
                  {plan.features.map((feature, i) => (
                    <li key={i} className="flex items-center gap-2.5 text-xs text-secondary">
                      <Check className="w-4 h-4 text-success shrink-0" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
                <Link to="/register" className="w-full">
                  <Button
                    variant={plan.popular ? 'primary' : 'outline'}
                    className="w-full font-bold shadow-md"
                  >
                    {plan.cta}
                  </Button>
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── FAQ Section ─── */}
      <section id="faq" className="py-24 max-w-4xl mx-auto px-6">
        <div className="text-center mb-16">
          <h2 className="text-3xl font-black text-on-surface dark:text-bone tracking-tight">
            {t('landing.faq.title')}
          </h2>
          <p className="text-base text-secondary mt-2">
            {t('landing.faq.subtitle')}
          </p>
        </div>

        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-surface-container-lowest dark:bg-card-dark border border-border-light dark:border-border-dark">
            <h3 className="text-base font-bold text-on-surface dark:text-bone mb-2">
              {t('landing.faq.q1')}
            </h3>
            <p className="text-sm text-secondary leading-relaxed">
              {t('landing.faq.a1')}
            </p>
          </div>
          <div className="p-6 rounded-2xl bg-surface-container-lowest dark:bg-card-dark border border-border-light dark:border-border-dark">
            <h3 className="text-base font-bold text-on-surface dark:text-bone mb-2">
              {t('landing.faq.q2')}
            </h3>
            <p className="text-sm text-secondary leading-relaxed">
              {t('landing.faq.a2')}
            </p>
          </div>
        </div>
      </section>

      {/* ─── Footer ─── */}
      <footer className="border-t border-border-light dark:border-border-dark py-12 text-center text-xs text-secondary">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-primary-container text-white flex items-center justify-center font-bold text-xs">
              {APP_INITIALS}
            </div>
            <span className="font-bold text-on-surface dark:text-bone">{APP_NAME_FULL}</span>
          </div>
          <p>{t('landing.footer')}</p>
        </div>
      </footer>
    </div>
  );
};
