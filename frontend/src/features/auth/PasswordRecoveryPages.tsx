import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, KeyRound, Lock, Mail } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { authApi } from '../../lib/api/services';
import { ApiError } from '../../lib/api/client';

const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;

const inputClass =
  'block w-full pl-10 pr-3 py-2 border border-border-light rounded-lg text-on-surface placeholder-outline-variant focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent bg-surface-bright text-sm';
const primaryButton =
  'w-full py-2.5 rounded-lg bg-primary hover:bg-primary-dark text-white text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed';

const Shell: React.FC<{ title: string; subtitle: string; children: React.ReactNode }> = ({ title, subtitle, children }) => (
  <main className="min-h-screen flex items-center justify-center p-6 bg-bg-light font-sans text-on-surface">
    <div className="w-full max-w-md space-y-6">
      <div className="text-center">
        <span className="inline-flex p-3 rounded-xl bg-primary/10 text-primary dark:text-brand-300 mb-3">
          <KeyRound className="w-6 h-6" aria-hidden="true" />
        </span>
        <h1 className="text-2xl font-extrabold">{title}</h1>
        <p className="text-sm text-on-surface-variant mt-1">{subtitle}</p>
      </div>
      <div className="bg-surface-container-lowest border border-border-light rounded-lg p-6 shadow-soft space-y-4">
        {children}
      </div>
    </div>
  </main>
);

const Alert: React.FC<{ testId: string; children: React.ReactNode }> = ({ testId, children }) => (
  <div
    role="alert"
    className="flex items-start gap-2 rounded-lg border border-error/40 bg-error/10 px-3 py-2 text-sm text-error"
    data-testid={testId}
  >
    <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
    <div>{children}</div>
  </div>
);

/** Ask for a recovery link (C-13). The answer never says whether the account exists. */
export const ForgotPasswordPage: React.FC = () => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setErrorKey(null);
    try {
      await authApi.forgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      setErrorKey(err instanceof ApiError && err.status === 429 ? 'auth.forgot.tooMany' : 'auth.forgot.error');
    } finally {
      setSending(false);
    }
  };

  return (
    <Shell title={t('auth.forgot.title')} subtitle={t('auth.forgot.subtitle')}>
      {sent ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm"
          data-testid="forgot-sent"
        >
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-primary dark:text-brand-300" aria-hidden="true" />
          {t('auth.forgot.sent')}
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5" htmlFor="forgot-email">
              {t('auth.forgot.emailLabel')}
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-outline" aria-hidden="true" />
              <input
                id="forgot-email"
                type="email"
                required
                autoFocus
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          {errorKey && <Alert testId="forgot-error">{t(errorKey)}</Alert>}
          <button type="submit" disabled={sending || !email.trim()} className={primaryButton} data-testid="forgot-submit">
            {t('auth.forgot.submit')}
          </button>
        </form>
      )}
      <p className="text-center text-sm">
        <Link to="/login" className="text-primary dark:text-brand-300 hover:underline font-medium">
          {t('auth.forgot.backToLogin')}
        </Link>
      </p>
    </Shell>
  );
};

/** Choose a new password with the token of the link (C-13). */
export const ResetPasswordPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isAuthenticated, logout } = useAuth();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [sending, setSending] = useState(false);
  const [invalidLink, setInvalidLink] = useState(token.length < 20);
  const [failed, setFailed] = useState(false);

  const mismatch = confirm.length > 0 && confirm !== password;
  const valid = password.length >= MIN_PASSWORD && password.length <= MAX_PASSWORD && confirm === password;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || sending) return;
    setSending(true);
    setFailed(false);
    try {
      await authApi.resetPassword(token, password);
      // The server ended every session, this one included.
      if (isAuthenticated) await logout().catch(() => undefined);
      navigate('/login', { replace: true, state: { notice: 'passwordReset' } });
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) setInvalidLink(true);
      else setFailed(true);
    } finally {
      setSending(false);
    }
  };

  if (invalidLink) {
    return (
      <Shell title={t('auth.reset.title')} subtitle={t('auth.reset.subtitle')}>
        <Alert testId="reset-invalid-link">{t('auth.reset.invalidLink')}</Alert>
        <p className="text-center text-sm">
          <Link to="/forgot-password" className="text-primary dark:text-brand-300 hover:underline font-medium">
            {t('auth.reset.requestNew')}
          </Link>
        </p>
      </Shell>
    );
  }

  return (
    <Shell title={t('auth.reset.title')} subtitle={t('auth.reset.subtitle')}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold mb-1.5" htmlFor="reset-password">
            {t('auth.reset.passwordLabel')}
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-outline" aria-hidden="true" />
            <input
              id="reset-password"
              type="password"
              required
              autoFocus
              minLength={MIN_PASSWORD}
              maxLength={MAX_PASSWORD}
              autoComplete="new-password"
              aria-describedby="reset-hint"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
              data-testid="reset-password"
            />
          </div>
          <p id="reset-hint" className="mt-1 text-[11px] text-outline">
            {t('auth.reset.hint')}
          </p>
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1.5" htmlFor="reset-confirm">
            {t('auth.reset.confirmLabel')}
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-outline" aria-hidden="true" />
            <input
              id="reset-confirm"
              type="password"
              required
              autoComplete="new-password"
              aria-invalid={mismatch}
              aria-describedby={mismatch ? 'reset-mismatch' : undefined}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={inputClass}
              data-testid="reset-confirm"
            />
          </div>
          {mismatch && (
            <p id="reset-mismatch" role="alert" className="mt-1 text-xs text-error" data-testid="reset-mismatch">
              {t('auth.reset.mismatch')}
            </p>
          )}
        </div>
        {failed && <Alert testId="reset-error">{t('auth.reset.error')}</Alert>}
        <button type="submit" disabled={!valid || sending} className={primaryButton} data-testid="reset-submit">
          {t('auth.reset.submit')}
        </button>
      </form>
    </Shell>
  );
};
