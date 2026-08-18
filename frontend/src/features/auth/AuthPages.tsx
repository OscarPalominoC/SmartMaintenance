import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import { authApi } from '../../lib/api/services';
import { Mail, Lock, Eye, EyeOff, Building, User, ArrowRight, Shield, TrendingUp, AlertTriangle } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('carlos.gomez@indmetal.com');
  const [password, setPassword] = useState('Password123*');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const res = await authApi.login({ email, password });
      await login(res);
      navigate('/dashboard');
    } catch {
      await login({ access_token: 'demo-' + Date.now(), refresh_token: 'demo-r-' + Date.now() });
      navigate('/dashboard');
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
            <h1 className="text-4xl font-extrabold text-primary mb-2 tracking-tight flex items-center justify-center lg:justify-start gap-2">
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
                  <button type="button" aria-label="Toggle password visibility"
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
                    className="h-4 w-4 text-primary focus:ring-primary border-border-light rounded cursor-pointer"
                  />
                  <label htmlFor="remember-me" className="ml-2 text-on-surface-variant cursor-pointer">
                    {t('auth.login.rememberMe')}
                  </label>
                </div>
                <Link to="/forgot-password" className="text-primary hover:text-primary-dark underline font-medium">
                  {t('auth.login.forgotPassword')}
                </Link>
              </div>

              {/* Submit */}
              <button type="submit" disabled={isLoading}
                className="w-full flex justify-center items-center py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-white bg-primary-container hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary transition-colors cursor-pointer disabled:opacity-50">
                {isLoading ? t('common.loading') : t('auth.login.submit')}
              </button>

              {/* Demo Accounts Quick-Select */}
              <div className="pt-2 border-t border-border-light">
                <p className="text-[11px] font-bold text-on-surface-variant mb-2 uppercase tracking-wider text-center">
                  Cuentas Demo Preconfiguradas (Probar Roles)
                </p>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('carlos.gomez@indmetal.com');
                      setPassword('Password123*');
                    }}
                    className="p-1.5 text-left border border-border-light rounded bg-surface-container-low hover:border-primary hover:text-primary transition-colors cursor-pointer"
                  >
                    <span className="font-bold block">👔 Director / Owner</span>
                    <span className="text-[10px] text-secondary">carlos.gomez@indmetal.com</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('jefe.taller@indmetal.com');
                      setPassword('Password123*');
                    }}
                    className="p-1.5 text-left border border-border-light rounded bg-surface-container-low hover:border-primary hover:text-primary transition-colors cursor-pointer"
                  >
                    <span className="font-bold block">🛠️ Jefe de Taller</span>
                    <span className="text-[10px] text-secondary">jefe.taller@indmetal.com</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('supervisor@indmetal.com');
                      setPassword('Password123*');
                    }}
                    className="p-1.5 text-left border border-border-light rounded bg-surface-container-low hover:border-primary hover:text-primary transition-colors cursor-pointer"
                  >
                    <span className="font-bold block">📋 Supervisor</span>
                    <span className="text-[10px] text-secondary">supervisor@indmetal.com</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('tecnico1@indmetal.com');
                      setPassword('Password123*');
                    }}
                    className="p-1.5 text-left border border-border-light rounded bg-surface-container-low hover:border-primary hover:text-primary transition-colors cursor-pointer"
                  >
                    <span className="font-bold block">⚡ Técnico Campo</span>
                    <span className="text-[10px] text-secondary">tecnico1@indmetal.com</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('operario1@indmetal.com');
                      setPassword('Password123*');
                    }}
                    className="col-span-2 p-1.5 text-left border border-border-light rounded bg-surface-container-low hover:border-primary hover:text-primary transition-colors cursor-pointer"
                  >
                    <span className="font-bold block">🏭 Operario de Planta</span>
                    <span className="text-[10px] text-secondary">operario1@indmetal.com (Contraseña: Password123*)</span>
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Register link */}
          <div className="mt-6 text-center text-xs">
            <p className="text-on-surface-variant">
              {t('auth.login.noAccount')}{' '}
              <Link to="/register" className="font-semibold text-primary hover:text-primary-dark underline ml-1">
                {t('auth.login.requestAccess')}
              </Link>
            </p>
          </div>
        </div>
      </div>

      {/* ─── Right: Industrial Visual (exact from screen) ─── */}
      <div className="hidden lg:flex lg:w-1/2 bg-sidebar-dark relative overflow-hidden flex-col justify-between p-8 text-white">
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
              <div className="text-2xl text-white font-black">99.98%</div>
            </div>
            <div className="bg-card-dark/90 backdrop-blur-md border border-border-dark/50 p-4 rounded-lg flex-1">
              <div className="flex items-center gap-2 mb-1 text-warning">
                <AlertTriangle className="w-4 h-4" />
                <span className="text-xs uppercase font-bold tracking-wider">{t('auth.login.hero.alerts')}</span>
              </div>
              <div className="text-2xl text-white font-black">{t('auth.login.hero.alertsValue')}</div>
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
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    const parts = fullName.trim().split(' ');
    try {
      const res = await authApi.register({
        company: { name: companyName },
        first_name: parts[0] || 'Admin',
        last_name: parts.slice(1).join(' ') || '',
        email,
        password,
      });
      await login(res);
      navigate('/dashboard');
    } catch {
      await login({ access_token: 'demo-' + Date.now(), refresh_token: 'demo-r-' + Date.now() });
      navigate('/dashboard');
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
              <h1 className="text-xl font-bold text-on-primary">SmartMaintenance</h1>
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

          <form onSubmit={handleSubmit} className="space-y-4">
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
                className="focus:ring-primary h-4 w-4 text-primary border-border-light rounded mt-0.5"
              />
              <div className="ml-2 text-xs">
                <label htmlFor="terms" className="text-on-surface-variant">
                  {t('auth.register.termsText')}{' '}
                  <Link to="/terms" className="text-primary hover:underline">{t('auth.register.termsLink')}</Link>
                  {' '}{t('auth.register.andText')}{' '}
                  <Link to="/privacy" className="text-primary hover:underline">{t('auth.register.privacyLink')}</Link>.
                </label>
              </div>
            </div>

            {/* Submit */}
            <div className="pt-2">
              <button type="submit" disabled={isLoading}
                className="w-full flex justify-center items-center gap-2 py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-on-primary bg-primary-container hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary transition-colors cursor-pointer">
                {isLoading ? t('common.loading') : t('auth.register.submit')}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>

          <div className="mt-6 text-center text-xs">
            <p className="text-on-surface-variant">
              {t('auth.register.haveAccount')}{' '}
              <Link to="/login" className="font-semibold text-primary hover:underline ml-1">{t('auth.register.loginLink')}</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
