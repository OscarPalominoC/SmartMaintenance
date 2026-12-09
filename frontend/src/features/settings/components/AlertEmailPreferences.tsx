import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mail } from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { authApi } from '../../../lib/api/services';
import { useApiErrorToast } from '../../../lib/api/apiErrors';
import type { UserPreferencesPayload } from '../../../types/domain';

/** Daily alert email on/off and its language (C-14, HU-008). */
export const AlertEmailPreferences: React.FC = () => {
  const { t } = useTranslation();
  const { user, replaceUser } = useAuth();
  const { success } = useToast();
  const showApiError = useApiErrorToast();
  const [enabled, setEnabled] = useState(user?.email_alerts ?? true);
  const [language, setLanguage] = useState<'es' | 'en'>(user?.language ?? 'es');
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    setEnabled(user?.email_alerts ?? true);
    setLanguage(user?.language ?? 'es');
  }, [user?.email_alerts, user?.language]);

  const save = async (change: UserPreferencesPayload, undo: () => void) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      const fresh = await authApi.updatePreferences(change);
      replaceUser(fresh);
      setEnabled(fresh.email_alerts ?? true);
      setLanguage(fresh.language ?? 'es');
      success(t('settings.alertEmails.saved'));
    } catch (err) {
      undo();
      showApiError(err);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const toggle = () => {
    const previous = enabled;
    setEnabled(!previous);
    void save({ email_alerts: !previous }, () => setEnabled(previous));
  };

  const changeLanguage = (next: 'es' | 'en') => {
    const previous = language;
    setLanguage(next);
    void save({ language: next }, () => setLanguage(previous));
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
      <h3 className="text-base font-bold text-slate-900 dark:text-bone flex items-center gap-2">
        <Mail className="w-4 h-4 text-blue-600 dark:text-blue-300" aria-hidden="true" /> {t('settings.alertEmails.title')}
      </h3>
      <p className="text-xs text-slate-500 dark:text-bone-400">{t('settings.alertEmails.description')}</p>

      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between gap-4">
        <span id="alert-email-toggle-label" className="text-xs font-semibold text-slate-900 dark:text-bone">
          {t('settings.alertEmails.toggle')}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-labelledby="alert-email-toggle-label"
          onClick={toggle}
          disabled={saving}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60 ${
            enabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-600'
          }`}
          data-testid="profile-email-alerts"
        >
          <span className="sr-only">{enabled ? t('settings.alertEmails.on') : t('settings.alertEmails.off')}</span>
          <span
            aria-hidden="true"
            className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
              enabled ? 'translate-x-5' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>

      <label className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between gap-4">
        <span className="text-xs font-semibold text-slate-900 dark:text-bone">{t('settings.alertEmails.language')}</span>
        <select
          value={language}
          onChange={(e) => changeLanguage(e.target.value as 'es' | 'en')}
          disabled={saving}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
          data-testid="profile-email-language"
        >
          <option value="es">{t('settings.alertEmails.languageEs')}</option>
          <option value="en">{t('settings.alertEmails.languageEn')}</option>
        </select>
      </label>
    </div>
  );
};
