import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../app/providers/AuthProvider';
import { useTheme } from '../../app/providers/ThemeProvider';
import { usersApi } from '../../lib/api/services';
import { User, Mail, Phone, Lock, Globe, Moon, Sun, Shield, Save, CheckCircle2 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { AlertEmailPreferences } from './components/AlertEmailPreferences';
import { LANGUAGE_SHORT_NAMES } from '../../lib/brand';

export const ProfilePage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [firstName, setFirstName] = useState(user?.first_name || '');
  const [lastName, setLastName] = useState(user?.last_name || '');
  const [phone, setPhone] = useState(user?.phone || '');

  // Password fields
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [isSavingPass, setIsSavingPass] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setIsSaving(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await usersApi.update(user.id, {
        first_name: firstName,
        last_name: lastName,
        phone,
      });
      setIsSaving(false);
      setSuccessMsg('Perfil actualizado correctamente');
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch {
      setIsSaving(false);
      setErrorMsg('Error al actualizar el perfil');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setErrorMsg('Las contraseñas nuevas no coinciden');
      return;
    }
    setIsSavingPass(true);
    setErrorMsg('');
    try {
      await usersApi.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setIsSavingPass(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg('Contraseña cambiada exitosamente');
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch {
      setIsSavingPass(false);
      setErrorMsg('Contraseña actual incorrecta o error en el servidor');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto" data-testid="profile-page">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-bone">{t('profile.title')}</h1>
        <p className="text-sm text-slate-500 dark:text-bone-400 mt-1">
          {t('profile.subtitle')}
        </p>
      </div>

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {successMsg}
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-300 text-xs font-semibold">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* User Card */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm flex flex-col items-center text-center">
          <div className="w-20 h-20 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 text-bone flex items-center justify-center text-2xl font-bold mb-4 shadow-md">
            {user?.first_name?.[0] || 'U'}
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-bone">
            {user?.first_name} {user?.last_name}
          </h3>
          <p className="text-xs text-slate-500 dark:text-bone-400 mt-0.5">{user?.email}</p>
          <span className="mt-3 px-3 py-1 rounded-full bg-blue-100 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300 text-xs font-semibold">
            {user?.is_owner ? t('personnel.owner') : t('personnel.member')}
          </span>
        </div>

        {/* Profile Details Form */}
        <div className="md:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
          <h3 className="text-base font-bold text-slate-900 dark:text-bone mb-4 flex items-center gap-2">
            <User className="w-4 h-4 text-blue-600 dark:text-blue-300" /> {t('profile.personalInfo')}
          </h3>

          <form onSubmit={handleUpdateProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-bone-300 block mb-1">{t('profile.firstName')}</label>
                <input
                  type="text"
                  value={firstName}
                  onChange={e => setFirstName(e.target.value)}
                  className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-bone-300 block mb-1">{t('profile.lastName')}</label>
                <input
                  type="text"
                  value={lastName}
                  onChange={e => setLastName(e.target.value)}
                  className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-bone-300 block mb-1">{t('profile.phone')}</label>
              <input
                type="text"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="+57 300 123 4567"
                className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
              />
            </div>

            <Button type="submit" variant="primary" isLoading={isSaving}>
              <Save className="w-4 h-4 mr-2" /> Guardar Cambios
            </Button>
          </form>
        </div>
      </div>

      {/* Security & Preferences */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Change Password */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
          <h3 className="text-base font-bold text-slate-900 dark:text-bone mb-4 flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-600 dark:text-amber-300" /> Seguridad y Contraseña
          </h3>

          <form onSubmit={handleChangePassword} className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-bone-300 block mb-1">{t('profile.currentPassword')}</label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={e => setCurrentPassword(e.target.value)}
                className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-bone-300 block mb-1">{t('profile.newPassword')}</label>
              <input
                type="password"
                required
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-bone-300 block mb-1">{t('profile.confirmPassword')}</label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
              />
            </div>

            <Button type="submit" variant="secondary" isLoading={isSavingPass}>
              {t('profile.updatePassword')}
            </Button>
          </form>
        </div>

        {/* Language & Theme Preferences */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-bone flex items-center gap-2">
            <Globe className="w-4 h-4 text-blue-600 dark:text-blue-300" /> Preferencias de Visualización
          </h3>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-bone">{t('settings.regional.languageLabel')}</p>
              <p className="text-[11px] text-slate-500 dark:text-bone-400">Español / English (Multilenguaje)</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => i18n.changeLanguage('es')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  i18n.language.startsWith('es')
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700'
                }`}
              >
                {LANGUAGE_SHORT_NAMES.es}
              </button>
              <button
                type="button"
                onClick={() => i18n.changeLanguage('en')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  i18n.language.startsWith('en')
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700'
                }`}
              >
                {LANGUAGE_SHORT_NAMES.en}
              </button>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-bone">{t('settings.regional.themeLabel')}</p>
              <p className="text-[11px] text-slate-500 dark:text-bone-400">{theme === 'dark' ? t('settings.regional.themes.dark') : t('settings.regional.themes.light')}</p>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center gap-2 text-xs font-medium"
            >
              {theme === 'dark' ? <Moon className="w-4 h-4 text-blue-400" /> : <Sun className="w-4 h-4 text-amber-500" />}
              {theme === 'dark' ? t('settings.regional.themes.dark') : t('settings.regional.themes.light')}
            </button>
          </div>
        </div>

        <AlertEmailPreferences />
      </div>
    </div>
  );
};
