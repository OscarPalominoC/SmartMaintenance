import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../app/providers/ThemeProvider';
import { Sun, Moon, Monitor, Globe, Clock, Calendar, Save, X } from 'lucide-react';

export const SettingsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { theme, setTheme } = useTheme();
  const [language, setLanguage] = useState(i18n.language);
  const [timezone, setTimezone] = useState('UTC');
  const [dateFormat, setDateFormat] = useState('MM/DD/YYYY');

  const datePreview: Record<string, string> = {
    'MM/DD/YYYY': '10/24/2023',
    'DD/MM/YYYY': '24/10/2023',
    'YYYY-MM-DD': '2023-10-24',
  };

  const handleSave = () => {
    i18n.changeLanguage(language);
    localStorage.setItem('sm-lang', language);
  };

  return (
    <div className="max-w-3xl mx-auto w-full font-sans space-y-6">
      {/* ─── Header (from settings_preferences screen) ─── */}
      <div className="mb-2">
        <h1 className="text-3xl font-bold text-on-surface dark:text-white">System Preferences</h1>
        <p className="text-sm text-secondary mt-1">Configure your localized settings and visual appearance.</p>
      </div>

      {/* ─── Settings Card ─── */}
      <div className="bg-surface-container-lowest dark:bg-card-dark border border-border-light dark:border-border-dark rounded-xl shadow-soft overflow-hidden">

        {/* Section: Regionalization */}
        <div className="px-6 py-4 border-b border-border-light bg-surface-bright dark:bg-slate-900">
          <h2 className="text-lg font-semibold text-on-surface dark:text-white">Regionalization</h2>
        </div>

        <div className="p-6 space-y-6">
          {/* Language (from screen line 201-218) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            <div className="md:col-span-1">
              <label className="text-xs font-bold text-on-surface block mb-1">{t('settings.selectLanguage')}</label>
              <p className="text-[11px] text-secondary">Select the primary language for the application UI.</p>
            </div>
            <div className="md:col-span-2">
              <div className="relative">
                <Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-outline" />
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg pl-10 pr-4 py-2.5 text-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all appearance-none cursor-pointer"
                >
                  <option value="en">English (United States)</option>
                  <option value="es">Español</option>
                </select>
              </div>
            </div>
          </div>

          <hr className="border-border-light" />

          {/* Timezone (from screen line 222-237) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            <div className="md:col-span-1">
              <label className="text-xs font-bold text-on-surface block mb-1">Timezone</label>
              <p className="text-[11px] text-secondary">Affects maintenance schedules and reporting data.</p>
            </div>
            <div className="md:col-span-2">
              <div className="relative">
                <Clock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-outline" />
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg pl-10 pr-4 py-2.5 text-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all appearance-none cursor-pointer"
                >
                  <option value="UTC">UTC (Coordinated Universal Time)</option>
                  <option value="America/New_York">Eastern Time (US & Canada)</option>
                  <option value="America/Chicago">Central Time (US & Canada)</option>
                  <option value="America/Denver">Mountain Time (US & Canada)</option>
                  <option value="America/Los_Angeles">Pacific Time (US & Canada)</option>
                  <option value="Europe/London">London</option>
                </select>
              </div>
            </div>
          </div>

          <hr className="border-border-light" />

          {/* Date Format (from screen line 240-256) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            <div className="md:col-span-1">
              <label className="text-xs font-bold text-on-surface block mb-1">Date Format</label>
              <p className="text-[11px] text-secondary">How dates are displayed across the system.</p>
            </div>
            <div className="md:col-span-2">
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-outline" />
                <select
                  value={dateFormat}
                  onChange={(e) => setDateFormat(e.target.value)}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg pl-10 pr-4 py-2.5 text-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all appearance-none cursor-pointer mb-3"
                >
                  <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                  <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                </select>
              </div>
              <div className="bg-surface-container-low dark:bg-slate-800 rounded p-3 border border-border-light/50 flex items-center gap-2 text-xs text-secondary">
                <Calendar className="w-4 h-4" />
                Preview: <strong className="text-on-surface dark:text-white">{datePreview[dateFormat]}</strong>
              </div>
            </div>
          </div>
        </div>

        {/* Section: Appearance (from screen line 259-291) */}
        <div className="px-6 py-4 border-t border-border-light bg-surface-bright dark:bg-slate-900">
          <h2 className="text-lg font-semibold text-on-surface dark:text-white">Appearance</h2>
        </div>

        <div className="p-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            <div className="md:col-span-1">
              <label className="text-xs font-bold text-on-surface block mb-1">UI Theme</label>
              <p className="text-[11px] text-secondary">Select your preferred color scheme.</p>
            </div>
            <div className="md:col-span-2 flex gap-3">
              {/* Light */}
              <label className="flex-1 cursor-pointer">
                <input type="radio" name="theme" value="light" checked={theme === 'light'} onChange={() => setTheme('light')} className="peer sr-only" />
                <div className="h-24 rounded-lg border-2 border-border-light peer-checked:border-primary peer-checked:bg-primary/5 flex flex-col items-center justify-center gap-2 transition-all">
                  <Sun className="w-6 h-6 text-on-surface" />
                  <span className="text-[11px] font-semibold">Light</span>
                </div>
              </label>
              {/* Dark */}
              <label className="flex-1 cursor-pointer">
                <input type="radio" name="theme" value="dark" checked={theme === 'dark'} onChange={() => setTheme('dark')} className="peer sr-only" />
                <div className="h-24 rounded-lg border-2 border-border-light peer-checked:border-primary peer-checked:bg-primary/5 bg-slate-900 flex flex-col items-center justify-center gap-2 transition-all">
                  <Moon className="w-6 h-6 text-white" />
                  <span className="text-[11px] font-semibold text-white">Dark</span>
                </div>
              </label>
              {/* System */}
              <label className="flex-1 cursor-pointer">
                <input type="radio" name="theme" value="system" onChange={() => setTheme('light')} className="peer sr-only" />
                <div className="h-24 rounded-lg border-2 border-border-light peer-checked:border-primary peer-checked:bg-primary/5 bg-gradient-to-br from-white to-slate-900 flex flex-col items-center justify-center gap-2 transition-all">
                  <Monitor className="w-6 h-6 text-slate-500 bg-white/80 rounded-full p-1" />
                  <span className="text-[11px] font-semibold text-white mix-blend-difference">System</span>
                </div>
              </label>
            </div>
          </div>
        </div>

        {/* Footer Actions (from screen line 293-296) */}
        <div className="px-6 py-4 border-t border-border-light bg-surface dark:bg-card-dark flex justify-end gap-3">
          <button className="px-4 py-2 rounded-lg border border-border-light text-on-surface text-xs font-semibold hover:bg-surface-container-low transition-colors cursor-pointer flex items-center gap-2">
            <X className="w-3 h-3" />
            {t('settings.cancel')}
          </button>
          <button
            onClick={handleSave}
            className="px-6 py-2 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-dark transition-colors shadow-sm cursor-pointer flex items-center gap-2"
          >
            <Save className="w-3 h-3" />
            Save Preferences
          </button>
        </div>
      </div>
    </div>
  );
};
