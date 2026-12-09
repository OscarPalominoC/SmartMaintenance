import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { formatDate } from '../../lib/utils/formatters';
import { PRIVACY_NOTICE_VERSION, PRIVACY_SECTIONS } from './privacyNotice';

/** Public privacy notice (Ley 1581 de 2012), readable with or without a session. */
export const PrivacyPage: React.FC = () => {
  const { t } = useTranslation();
  return (
    <main className="min-h-screen bg-bg-light font-sans text-on-surface p-6">
      <article className="mx-auto w-full max-w-2xl space-y-6">
        <header className="space-y-2">
          <span className="inline-flex p-3 rounded-xl bg-primary/10 text-primary dark:text-brand-300">
            <ShieldCheck className="w-6 h-6" aria-hidden="true" />
          </span>
          <h1 className="text-2xl font-extrabold">{t('privacy.title')}</h1>
          <p className="text-xs text-on-surface-variant">
            {t('privacy.version', { date: formatDate(PRIVACY_NOTICE_VERSION) })}
          </p>
          <p className="text-sm text-on-surface-variant">{t('privacy.intro')}</p>
        </header>
        {PRIVACY_SECTIONS.map((section) => (
          <section
            key={section}
            className="bg-surface-container-lowest border border-border-light rounded-lg p-5 shadow-soft space-y-2"
          >
            <h2 className="text-base font-bold">{t(`privacy.${section}.title`)}</h2>
            <p className="text-sm leading-relaxed text-on-surface-variant">{t(`privacy.${section}.body`)}</p>
          </section>
        ))}
        <Link to="/" className="inline-block text-sm font-semibold text-primary dark:text-brand-300 hover:underline">
          {t('privacy.back')}
        </Link>
      </article>
    </main>
  );
};
