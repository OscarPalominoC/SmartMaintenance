import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import { authApi } from '../../lib/api/services';
import { loginErrorKey, registerErrorKey, LoginErrorKey, RegisterErrorKey } from './authErrors';
import { Mail, Lock, Eye, EyeOff, Building, User, ArrowRight, Shield, TrendingUp, AlertTriangle } from 'lucide-react';
import { APP_NAME } from '../../lib/brand';
import type { DemoAccounts } from '../../types/domain';

export const LoginPage: React.FC = () => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorKey, setErrorKey] = useState<LoginErrorKey | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  // Read the notice once, then drop it from history so a reload does not show it again.
  const [notice] = useState((location.state as { notice?: string } | null)?.notice);
  useEffect(() => {
    if ((location.state as { notice?: string } | null)?.notice) {
      navigate(
        { pathname: location.pathname, search: location.search, hash: location.hash },
        { replace: true, state: null },
      );
    }
  }, [location.pathname, location.search, location.hash, location.state, navigate]);
  const accountCreated = notice === 'accountCreated';
  const sessionExpired = notice === 'sessionExpired';
  const passwordReset = notice === 'passwordReset';
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const { login, acknowledgeSessionExpired } = useAuth();
  // Public demo logins: shown only when the server publishes them.
  const [demo, setDemo] = useState<DemoAccounts | null>(null);
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await authApi.getDemoAccounts();
        if (active && data.password && data.accounts.length > 0) setDemo(data);
      } catch {
        // Optional panel: the form works without it.
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  // Shown once: a later redirect to the login page does not repeat it (C-23).
  useEffect(() => {
    if (sessionExpired) acknowledgeSessionExpired();
  }, [sessionExpired, acknowledgeSessionExpired]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorKey(null);
    try {
      const res = await authApi.login({ email, password });
      await login(res);
      navigate('/dashboard');
    } catch (err) {
      // Never open a session on failure (C-03): show the reason and stay here.
      setErrorKey(loginErrorKey(err));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="w-full max-w-[1440px] mx-auto flex min-h-screen font-sans bg-bg-light text-on-surface">
      {/* ─── Left: Form ─── */}
      <div className="w-full lg:w-1/2 flex flex-col justify-center items-center p-6 md:p-8 bg-surface-container-lowest relative z-10">
        <div className="w-full max-w-md">
          {/* Brand */}
          <div className="mb-6 text-center lg:text-left">
            <h1 className="text-4xl font-extrabold text-primary dark:text-brand-300 mb-2 tracking-tight flex items-center justify-center lg:justify-start gap-2">
              <span className="p-1 rounded-lg bg-primary-container text-white text-2xl font-black">SM</span>
              {t('auth.login.title')}
            </h1>
            <p className="text-base text-on-surface-variant">{t('auth.login.subtitle')}</p>
          </div>

          {/* Form Card */}
          <div className="bg-surface-container-lowest border border-border-light rounded-lg p-6 shadow-soft w-full">
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Email */}
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5" htmlFor="email">
                  {t('auth.login.emailLabel')}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-outline">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    id="email" name="email" type="email" required
                    value={email} onChange={(e) => setEmail(e.target.value)}
                    placeholder={t('auth.login.emailPlaceholder')}
                    className="block w-full pl-10 pr-3 py-2 border border-border-light rounded-lg text-on-surface placeholder-outline-variant focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-shadow bg-surface-bright text-sm"
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5" htmlFor="password">
                  {t('auth.login.passwordLabel')}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-outline">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    id="password" name="password" type={showPassword ? 'text' : 'password'} required
                    value={password} onChange={(e) => setPassword(e.target.value)}
                    placeholder={t('auth.login.passwordPlaceholder')}
                    className="block w-full pl-10 pr-10 py-2 border border-border-light rounded-lg text-on-surface placeholder-outline-variant focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-shadow bg-surface-bright text-sm"
                  />
                  <button type="button" aria-label={t('auth.login.togglePassword')}
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-outline hover:text-on-surface transition-colors cursor-pointer">
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Remember me + Forgot */}
              <div className="flex items-center justify-between mt-2 mb-4 text-xs">
                <div className="flex items-center">
                  <input id="remember-me" name="remember-me" type="checkbox"
                    checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 text-primary dark:text-brand-300 focus:ring-primary border-border-light rounded cursor-pointer"
                  />
                  <label htmlFor="remember-me" className="ml-2 text-on-surface-variant cursor-pointer">
                    {t('auth.login.rememberMe')}
                  </label>
                </div>
                <Link to="/forgot-password" className="text-primary dark:text-brand-300 hover:text-primary-dark underline font-medium">
                  {t('auth.login.forgotPassword')}
                </Link>
              </div>

              {accountCreated && !errorKey && (
                <div role="status" className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-on-surface">
                  {t('auth.login.accountCreated')}
                </div>
              )}

              {passwordReset && !errorKey && (
                <div role="status" className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-on-surface">
                  {t('auth.login.passwordReset')}
                </div>
              )}

              {sessionExpired && !errorKey && (
                <div role="status" className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-on-surface">
                  {t('auth.login.sessionExpired')}
                </div>
              )}

              {errorKey && (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-error/40 bg-error/10 px-3 py-2 text-sm text-error">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{t(errorKey)}</span>
                </div>
              )}

              {/* Submit */}
              <button type="submit" disabled={isLoading} aria-busy={isLoading}
                className="w-full flex justify-center items-center py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-white bg-primary-container hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary transition-colors cursor-pointer disabled:opacity-50">
                {isLoading ? t('common.loading') : t('auth.login.submit')}
              </button>

            </form>
          </div>

          {demo?.password && (
            <section
              aria-labelledby="demo-accounts-title"
              className="mt-6 bg-surface-container-lowest border border-border-light rounded-lg p-4 shadow-soft w-full"
            >
              <h2 id="demo-accounts-title" className="text-sm font-semibold text-on-surface">
                {t('auth.login.demo.title')}
              </h2>
              <p className="mt-1 text-xs text-on-surface-variant">{t('auth.login.demo.intro')}</p>
              <p className="mt-2 text-xs text-on-surface">
                {t('auth.login.demo.password')}{' '}
                <code className="font-mono font-semibold">{demo.password}</code>
              </p>
              <ul className="mt-3 space-y-2">
                {demo.accounts.map((account) => {
                  const role = t(`auth.login.demo.roles.${account.role}`, { defaultValue: account.role });
                  return (
                    <li key={account.email}>
                      <button
                        type="button"
                        aria-label={t('auth.login.demo.use', { role })}
                        onClick={() => {
                          setEmail(account.email);
                          setPassword(demo.password ?? '');
                          setErrorKey(null);
                        }}
                        className="w-full flex items-center justify-between gap-3 rounded-lg border border-border-light px-3 py-2 text-left text-xs hover:border-primary hover:bg-primary/5 focus:outline-none focus:ring-2 focus:ring-primary transition-colors cursor-pointer"
                      >
                        <span className="font-semibold text-on-surface">{role}</span>
                        <span className="truncate text-on-surface-variant">{account.email}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* Register link */}
          <div className="mt-6 text-center text-xs">
            <p className="text-on-surface-variant">
              {t('auth.login.noAccount')}{' '}
              <Link to="/register" className="font-semibold text-primary dark:text-brand-300 hover:text-primary-dark underline ml-1">
                {t('auth.login.requestAccess')}
              </Link>
            </p>
          </div>
        </div>
      </div>

      {/* ─── Right: Industrial Visual (exact from screen) ─── */}
      <div className="hidden lg:flex lg:w-1/2 bg-sidebar-dark relative overflow-hidden flex-col justify-between p-8 text-bone">
        <div className="absolute inset-0 opacity-20 pointer-events-none bg-[radial-gradient(circle_at_right_top,#2563eb,transparent_50%)]" />

        <div className="relative z-10 mt-12 max-w-lg">
          <h2 className="text-3xl font-bold mb-4 leading-tight whitespace-pre-line">
            {t('auth.login.hero.title')}
          </h2>
          <p className="text-base opacity-80">{t('auth.login.hero.subtitle')}</p>
        </div>

        {/* Stats overlay */}
        <div className="relative z-10 w-full flex-grow mt-6 rounded-xl overflow-hidden border border-border-dark/50 shadow-2xl bg-slate-800/50 p-6 flex flex-col justify-end min-h-[200px]">
          <div className="absolute inset-0 bg-gradient-to-t from-sidebar-dark via-transparent to-transparent opacity-60" />
          <div className="relative z-10 flex gap-4">
            <div className="bg-card-dark/90 backdrop-blur-md border border-border-dark/50 p-4 rounded-lg flex-1">
              <div className="flex items-center gap-2 mb-1 text-success">
                <TrendingUp className="w-4 h-4" />
                <span className="text-xs uppercase font-bold tracking-wider">{t('auth.login.hero.uptime')}</span>
              </div>
              <div className="text-2xl text-bone font-black">99.98%</div>
            </div>
            <div className="bg-card-dark/90 backdrop-blur-md border border-border-dark/50 p-4 rounded-lg flex-1">
              <div className="flex items-center gap-2 mb-1 text-warning">
                <AlertTriangle className="w-4 h-4" />
                <span className="text-xs uppercase font-bold tracking-wider">{t('auth.login.hero.alerts')}</span>
              </div>
              <div className="text-2xl text-bone font-black">{t('auth.login.hero.alertsValue')}</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 mt-6 flex items-center justify-between text-xs opacity-60">
          <span>{t('auth.login.hero.footer')}</span>
          <div className="flex gap-4">
            <Link to="/privacy" className="hover:opacity-100 transition-opacity">{t('auth.login.hero.privacy')}</Link>
            <Link to="/help" className="hover:opacity-100 transition-opacity">{t('auth.login.hero.support')}</Link>
          </div>
        </div>
      </div>
    </main>
  );
};

export const RegisterPage: React.FC = () => {
  const { t } = useTranslation();
  const [companyName, setCompanyName] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorKey, setErrorKey] = useState<RegisterErrorKey | null>(null);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreeTerms) {
      setErrorKey('auth.register.errors.terms');
      return;
    }
    setIsLoading(true);
    setErrorKey(null);
    const parts = fullName.trim().split(' ');
    let tokens: Awaited<ReturnType<typeof authApi.register>>;
    try {
      tokens = await authApi.register({
        company: { name: companyName },
        first_name: parts[0],
        last_name: parts.slice(1).join(' ') || '',
        email,
        password,
      });
    } catch (err) {
      // Never open a session on failure (C-03).
      setErrorKey(registerErrorKey(err));
      setIsLoading(false);
      return;
    }
    try {
      await login(tokens);
      navigate('/dashboard');
    } catch {
      // The account exists but the session could not be loaded: ask the user to sign in
      // instead of claiming the registration failed (a retry would only get a 409).
      navigate('/login', { state: { notice: 'accountCreated' } });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="bg-bg-light text-on-surface min-h-screen flex items-center justify-center p-6 md:p-8 font-sans">
      <div className="w-full max-w-4xl bg-surface-container-lowest rounded-xl border border-border-light shadow-soft overflow-hidden flex flex-col md:flex-row">

        {/* ─── Left: Branding (exact from register screen) ─── */}
        <div className="w-full md:w-5/12 bg-sidebar-dark text-on-primary p-8 flex flex-col justify-between relative overflow-hidden">
          <div className="absolute top-0 right-0 -mr-20 -mt-20 w-64 h-64 bg-primary rounded-full opacity-20 blur-3xl pointer-events-none" />
          <div className="relative z-10">
            <div className="flex items-center gap-2 mb-6">
              <span className="p-1.5 rounded bg-primary-container text-white font-black text-sm">SM</span>
              <h1 className="text-xl font-bold text-on-primary">{APP_NAME}</h1>
            </div>
            <h2 className="text-2xl font-bold mt-4 mb-3 leading-tight">{t('auth.register.hero.title')}</h2>
            <p className="text-sm opacity-80">{t('auth.register.hero.subtitle')}</p>
          </div>
          <div className="mt-8 pt-6 border-t border-border-dark relative z-10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-primary-container flex items-center justify-center text-white">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-primary-fixed uppercase tracking-wider">{t('auth.register.hero.badge')}</p>
                <p className="text-xs opacity-70">{t('auth.register.hero.badgeSub')}</p>
              </div>
            </div>
          </div>
        </div>

        {/* ─── Right: Form (exact from register screen) ─── */}
        <div className="w-full md:w-7/12 p-8 md:p-12">
          <div className="mb-6">
            <h2 className="text-2xl font-bold text-on-surface mb-1">{t('auth.register.title')}</h2>
            <p className="text-xs text-on-surface-variant">{t('auth.register.subtitle')}</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" data-testid="register-form">
            {/* Company + Full Name grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1" htmlFor="company-name">
                  {t('auth.register.companyLabel')}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-outline">
                    <Building className="w-4 h-4" />
                  </div>
                  <input id="company-name" name="company-name" type="text" required
                    value={companyName} onChange={(e) => setCompanyName(e.target.value)}
                    placeholder={t('auth.register.companyPlaceholder')}
                    className="block w-full pl-10 pr-3 py-2 border border-border-light rounded-lg text-sm text-on-surface bg-surface-container-lowest focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-shadow"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1" htmlFor="full-name">
                  {t('auth.register.fullNameLabel')}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-outline">
                    <User className="w-4 h-4" />
                  </div>
                  <input id="full-name" name="full-name" type="text" required
                    value={fullName} onChange={(e) => setFullName(e.target.value)}
                    placeholder={t('auth.register.fullNamePlaceholder')}
                    className="block w-full pl-10 pr-3 py-2 border border-border-light rounded-lg text-sm text-on-surface bg-surface-container-lowest focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-shadow"
                  />
                </div>
              </div>
            </div>

            {/* Work Email */}
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1" htmlFor="email">
                {t('auth.register.emailLabel')}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-outline">
                  <Mail className="w-4 h-4" />
                </div>
                <input id="email" name="email" type="email" required
                  value={email} onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('auth.register.emailPlaceholder')}
                  className="block w-full pl-10 pr-3 py-2 border border-border-light rounded-lg text-sm text-on-surface bg-surface-container-lowest focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-shadow"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1" htmlFor="password">
                {t('auth.register.passwordLabel')}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-outline">
                  <Lock className="w-4 h-4" />
                </div>
                <input id="password" name="password" type="password" required minLength={8}
                  value={password} onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('auth.register.passwordPlaceholder')}
                  className="block w-full pl-10 pr-3 py-2 border border-border-light rounded-lg text-sm text-on-surface bg-surface-container-lowest focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-shadow"
                />
              </div>
              <p className="mt-1 text-[11px] text-outline">{t('auth.register.passwordHint')}</p>
            </div>

            {/* Terms */}
            <div className="flex items-start mt-3">
              <input id="terms" name="terms" type="checkbox" required
                checked={agreeTerms} onChange={(e) => setAgreeTerms(e.target.checked)}
                className="focus:ring-primary h-4 w-4 text-primary dark:text-brand-300 border-border-light rounded mt-0.5"
              />
              <div className="ml-2 text-xs">
                <label htmlFor="terms" className="text-on-surface-variant">
                  {t('auth.register.consentText')}{' '}
                  <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="text-primary dark:text-brand-300 hover:underline">{t('privacy.linkText')}</Link>.
                </label>
              </div>
            </div>

            {errorKey && (
              <div role="alert" className="flex items-start gap-2 rounded-lg border border-error/40 bg-error/10 px-3 py-2 text-sm text-error">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{t(errorKey)}</span>
              </div>
            )}

            {/* Submit */}
            <div className="pt-2">
              <button type="submit" disabled={isLoading} aria-busy={isLoading}
                className="w-full flex justify-center items-center gap-2 py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-on-primary bg-primary-container hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary transition-colors cursor-pointer">
                {isLoading ? t('common.loading') : t('auth.register.submit')}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>

          <div className="mt-6 text-center text-xs">
            <p className="text-on-surface-variant">
              {t('auth.register.haveAccount')}{' '}
              <Link to="/login" className="font-semibold text-primary dark:text-brand-300 hover:underline ml-1">{t('auth.register.loginLink')}</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
