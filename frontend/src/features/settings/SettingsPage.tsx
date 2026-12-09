import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../app/providers/ThemeProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { usePermissions } from '../../lib/auth/usePermissions';
import { companiesApi, usersApi } from '../../lib/api/services';
import { useApiErrorToast } from '../../lib/api/apiErrors';
import { ErrorState } from '../../components/ui/FeedbackStates';
import { Sun, Moon, Monitor, Globe, Clock, Calendar, Save, X, Search, Building2, Key, User, Image, Phone, Mail, MapPin } from 'lucide-react';
import { ISO_DATE_FORMAT, LANGUAGE_NAMES } from '../../lib/brand';

// ─── Complete IANA Timezone List ────────────────────────────────────────────
const IANA_TIMEZONES: { value: string; label: string }[] = [
  // UTC / GMT
  { value: 'UTC', label: 'UTC (Coordinated Universal Time)' },
  { value: 'GMT', label: 'GMT (Greenwich Mean Time)' },
  // Americas — North
  { value: 'America/New_York', label: 'Eastern Time — New York (ET)' },
  { value: 'America/Detroit', label: 'Eastern Time — Detroit' },
  { value: 'America/Kentucky/Louisville', label: 'Eastern Time — Louisville' },
  { value: 'America/Indiana/Indianapolis', label: 'Eastern Time — Indianapolis' },
  { value: 'America/Chicago', label: 'Central Time — Chicago (CT)' },
  { value: 'America/Winnipeg', label: 'Central Time — Winnipeg' },
  { value: 'America/Denver', label: 'Mountain Time — Denver (MT)' },
  { value: 'America/Phoenix', label: 'Mountain Time — Phoenix (no DST)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time — Los Angeles (PT)' },
  { value: 'America/Anchorage', label: 'Alaska Time — Anchorage' },
  { value: 'America/Juneau', label: 'Alaska Time — Juneau' },
  { value: 'Pacific/Honolulu', label: 'Hawaii Time — Honolulu' },
  // Canada
  { value: 'America/Toronto', label: 'Eastern Time — Toronto' },
  { value: 'America/Vancouver', label: 'Pacific Time — Vancouver' },
  { value: 'America/Edmonton', label: 'Mountain Time — Edmonton' },
  { value: 'America/Halifax', label: 'Atlantic Time — Halifax' },
  { value: 'America/St_Johns', label: 'Newfoundland Time — St. Johns' },
  // Mexico
  { value: 'America/Mexico_City', label: 'Central Time — Mexico City' },
  { value: 'America/Monterrey', label: 'Central Time — Monterrey' },
  { value: 'America/Tijuana', label: 'Pacific Time — Tijuana' },
  { value: 'America/Cancun', label: 'Eastern Time — Cancun (no DST)' },
  // Central America
  { value: 'America/Guatemala', label: 'Central Time — Guatemala' },
  { value: 'America/Belize', label: 'Central Time — Belize' },
  { value: 'America/Tegucigalpa', label: 'Central Time — Tegucigalpa' },
  { value: 'America/Managua', label: 'Central Time — Managua' },
  { value: 'America/San_Jose', label: 'Central Time — San José' },
  { value: 'America/El_Salvador', label: 'Central Time — El Salvador' },
  // Caribbean
  { value: 'America/Havana', label: 'Cuba Time — Havana' },
  { value: 'America/Puerto_Rico', label: 'Atlantic Standard — Puerto Rico' },
  { value: 'America/Jamaica', label: 'Eastern Standard — Jamaica' },
  { value: 'America/Santo_Domingo', label: 'Atlantic Standard — Santo Domingo' },
  // South America
  { value: 'America/Bogota', label: 'Colombia Time — Bogotá' },
  { value: 'America/Lima', label: 'Peru Time — Lima' },
  { value: 'America/Guayaquil', label: 'Ecuador Time — Guayaquil' },
  { value: 'America/Caracas', label: 'Venezuela Time — Caracas' },
  { value: 'America/La_Paz', label: 'Bolivia Time — La Paz' },
  { value: 'America/Santiago', label: 'Chile Time — Santiago' },
  { value: 'America/Buenos_Aires', label: 'Argentina Time — Buenos Aires' },
  { value: 'America/Cordoba', label: 'Argentina Time — Córdoba' },
  { value: 'America/Sao_Paulo', label: 'Brasilia Time — São Paulo' },
  { value: 'America/Manaus', label: 'Amazon Time — Manaus' },
  { value: 'America/Fortaleza', label: 'Brasilia Time — Fortaleza' },
  { value: 'America/Recife', label: 'Brasilia Time — Recife' },
  { value: 'America/Montevideo', label: 'Uruguay Time — Montevideo' },
  { value: 'America/Asuncion', label: 'Paraguay Time — Asunción' },
  { value: 'America/Cayenne', label: 'French Guiana — Cayenne' },
  { value: 'America/Guyana', label: 'Guyana Time — Georgetown' },
  { value: 'America/Paramaribo', label: 'Suriname Time — Paramaribo' },
  // Europe — Western
  { value: 'Europe/London', label: 'Western European — London (GMT/BST)' },
  { value: 'Europe/Dublin', label: 'Irish Standard — Dublin' },
  { value: 'Europe/Lisbon', label: 'Western European — Lisbon' },
  { value: 'Atlantic/Reykjavik', label: 'UTC+0 — Reykjavik' },
  { value: 'Europe/Paris', label: 'Central European — Paris (CET)' },
  { value: 'Europe/Berlin', label: 'Central European — Berlin (CET)' },
  { value: 'Europe/Amsterdam', label: 'Central European — Amsterdam' },
  { value: 'Europe/Brussels', label: 'Central European — Brussels' },
  { value: 'Europe/Rome', label: 'Central European — Rome' },
  { value: 'Europe/Madrid', label: 'Central European — Madrid' },
  { value: 'Europe/Vienna', label: 'Central European — Vienna' },
  { value: 'Europe/Zurich', label: 'Central European — Zürich' },
  { value: 'Europe/Prague', label: 'Central European — Prague' },
  { value: 'Europe/Warsaw', label: 'Central European — Warsaw' },
  { value: 'Europe/Stockholm', label: 'Central European — Stockholm' },
  { value: 'Europe/Oslo', label: 'Central European — Oslo' },
  { value: 'Europe/Copenhagen', label: 'Central European — Copenhagen' },
  { value: 'Europe/Budapest', label: 'Central European — Budapest' },
  { value: 'Europe/Bratislava', label: 'Central European — Bratislava' },
  { value: 'Europe/Zagreb', label: 'Central European — Zagreb' },
  { value: 'Europe/Ljubljana', label: 'Central European — Ljubljana' },
  { value: 'Europe/Sarajevo', label: 'Central European — Sarajevo' },
  { value: 'Europe/Skopje', label: 'Central European — Skopje' },
  { value: 'Europe/Belgrade', label: 'Central European — Belgrade' },
  // Europe — Eastern
  { value: 'Europe/Athens', label: 'Eastern European — Athens (EET)' },
  { value: 'Europe/Bucharest', label: 'Eastern European — Bucharest' },
  { value: 'Europe/Sofia', label: 'Eastern European — Sofia' },
  { value: 'Europe/Helsinki', label: 'Eastern European — Helsinki' },
  { value: 'Europe/Tallinn', label: 'Eastern European — Tallinn' },
  { value: 'Europe/Riga', label: 'Eastern European — Riga' },
  { value: 'Europe/Vilnius', label: 'Eastern European — Vilnius' },
  { value: 'Europe/Kiev', label: 'Eastern European — Kyiv' },
  { value: 'Europe/Chisinau', label: 'Eastern European — Chișinău' },
  { value: 'Europe/Istanbul', label: 'Turkey Time — Istanbul' },
  { value: 'Europe/Moscow', label: 'Moscow Standard — Moscow (MSK)' },
  { value: 'Europe/Kaliningrad', label: 'Eastern European — Kaliningrad' },
  { value: 'Europe/Samara', label: 'Samara Time' },
  // Asia — West
  { value: 'Asia/Nicosia', label: 'Eastern European — Nicosia' },
  { value: 'Asia/Beirut', label: 'Eastern European — Beirut' },
  { value: 'Asia/Amman', label: 'Eastern European — Amman' },
  { value: 'Asia/Damascus', label: 'Eastern European — Damascus' },
  { value: 'Asia/Jerusalem', label: 'Israel Standard — Jerusalem' },
  { value: 'Asia/Riyadh', label: 'Arabia Standard — Riyadh' },
  { value: 'Asia/Baghdad', label: 'Arabia Standard — Baghdad' },
  { value: 'Asia/Kuwait', label: 'Arabia Standard — Kuwait' },
  { value: 'Asia/Qatar', label: 'Arabia Standard — Doha' },
  { value: 'Asia/Bahrain', label: 'Arabia Standard — Bahrain' },
  { value: 'Asia/Dubai', label: 'Gulf Standard — Dubai' },
  { value: 'Asia/Muscat', label: 'Gulf Standard — Muscat' },
  { value: 'Asia/Tehran', label: 'Iran Standard — Tehran' },
  { value: 'Asia/Kabul', label: 'Afghanistan Time — Kabul' },
  // Asia — Central & South
  { value: 'Asia/Yekaterinburg', label: 'Yekaterinburg Time' },
  { value: 'Asia/Karachi', label: 'Pakistan Standard — Karachi' },
  { value: 'Asia/Tashkent', label: 'Uzbekistan Time — Tashkent' },
  { value: 'Asia/Kolkata', label: 'India Standard — Kolkata / Mumbai (IST)' },
  { value: 'Asia/Colombo', label: 'Sri Lanka — Colombo' },
  { value: 'Asia/Kathmandu', label: 'Nepal Time — Kathmandu' },
  { value: 'Asia/Dhaka', label: 'Bangladesh — Dhaka' },
  { value: 'Asia/Almaty', label: 'Kazakhstan — Almaty' },
  { value: 'Asia/Novosibirsk', label: 'Novosibirsk Time' },
  { value: 'Asia/Rangoon', label: 'Myanmar Time — Rangoon' },
  { value: 'Asia/Bangkok', label: 'Indochina Time — Bangkok' },
  { value: 'Asia/Jakarta', label: 'Western Indonesia — Jakarta' },
  { value: 'Asia/Ho_Chi_Minh', label: 'Indochina Time — Ho Chi Minh' },
  { value: 'Asia/Phnom_Penh', label: 'Indochina Time — Phnom Penh' },
  { value: 'Asia/Vientiane', label: 'Indochina Time — Vientiane' },
  { value: 'Asia/Kuala_Lumpur', label: 'Malaysia Time — Kuala Lumpur' },
  { value: 'Asia/Singapore', label: 'Singapore Time — Singapore' },
  { value: 'Asia/Manila', label: 'Philippines Time — Manila' },
  { value: 'Asia/Hong_Kong', label: 'Hong Kong Time — Hong Kong' },
  { value: 'Asia/Macau', label: 'China Standard — Macau' },
  { value: 'Asia/Shanghai', label: 'China Standard — Shanghai (CST)' },
  { value: 'Asia/Beijing', label: 'China Standard — Beijing' },
  { value: 'Asia/Taipei', label: 'China Standard — Taipei' },
  { value: 'Asia/Ulaanbaatar', label: 'Ulaanbaatar Time' },
  { value: 'Asia/Seoul', label: 'Korea Standard — Seoul' },
  { value: 'Asia/Tokyo', label: 'Japan Standard — Tokyo (JST)' },
  { value: 'Asia/Vladivostok', label: 'Vladivostok Time' },
  { value: 'Asia/Magadan', label: 'Magadan Time' },
  { value: 'Asia/Kamchatka', label: 'Kamchatka Time' },
  // Africa
  { value: 'Africa/Abidjan', label: 'Greenwich Mean — Abidjan' },
  { value: 'Africa/Accra', label: 'Greenwich Mean — Accra' },
  { value: 'Africa/Dakar', label: 'Greenwich Mean — Dakar' },
  { value: 'Africa/Monrovia', label: 'Greenwich Mean — Monrovia' },
  { value: 'Africa/Lagos', label: 'West Africa — Lagos (WAT)' },
  { value: 'Africa/Bangui', label: 'West Africa — Bangui' },
  { value: 'Africa/Douala', label: 'West Africa — Douala' },
  { value: 'Africa/Kinshasa', label: 'West Africa — Kinshasa' },
  { value: 'Africa/Cairo', label: 'Eastern European — Cairo' },
  { value: 'Africa/Tripoli', label: 'Eastern European — Tripoli' },
  { value: 'Africa/Tunis', label: 'Central European — Tunis' },
  { value: 'Africa/Algiers', label: 'Central European — Algiers' },
  { value: 'Africa/Casablanca', label: 'Western European — Casablanca' },
  { value: 'Africa/Nairobi', label: 'East Africa — Nairobi (EAT)' },
  { value: 'Africa/Addis_Ababa', label: 'East Africa — Addis Ababa' },
  { value: 'Africa/Dar_es_Salaam', label: 'East Africa — Dar es Salaam' },
  { value: 'Africa/Kampala', label: 'East Africa — Kampala' },
  { value: 'Africa/Johannesburg', label: 'South Africa — Johannesburg (SAST)' },
  { value: 'Africa/Harare', label: 'Central Africa — Harare' },
  { value: 'Africa/Lusaka', label: 'Central Africa — Lusaka' },
  // Pacific & Australia
  { value: 'Australia/Perth', label: 'Australian Western — Perth' },
  { value: 'Australia/Darwin', label: 'Australian Central — Darwin' },
  { value: 'Australia/Brisbane', label: 'Australian Eastern — Brisbane (no DST)' },
  { value: 'Australia/Adelaide', label: 'Australian Central — Adelaide' },
  { value: 'Australia/Sydney', label: 'Australian Eastern — Sydney (AEST)' },
  { value: 'Australia/Melbourne', label: 'Australian Eastern — Melbourne' },
  { value: 'Australia/Hobart', label: 'Australian Eastern — Hobart' },
  { value: 'Pacific/Auckland', label: 'New Zealand Standard — Auckland (NZST)' },
  { value: 'Pacific/Fiji', label: 'Fiji Time — Suva' },
  { value: 'Pacific/Guam', label: 'Chamorro Standard — Guam' },
  { value: 'Pacific/Port_Moresby', label: 'Papua New Guinea — Port Moresby' },
  { value: 'Pacific/Noumea', label: 'New Caledonia — Nouméa' },
  { value: 'Pacific/Tahiti', label: 'Tahiti Time — Papeete' },
  { value: 'Pacific/Midway', label: 'Samoa Standard — Midway' },
];

export const SettingsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { success, error } = useToast();
  const showApiError = useApiErrorToast();
  const { isOwner } = usePermissions();
  const [activeTab, setActiveTab] = useState<'regional' | 'company' | 'security'>('regional');

  // If user is not owner and somehow has activeTab set to company, reset to regional
  useEffect(() => {
    if (!isOwner && activeTab === 'company') {
      setActiveTab('regional');
    }
  }, [isOwner, activeTab]);

  // Regional settings
  const [language, setLanguage] = useState(i18n.language);
  const [timezone, setTimezone] = useState('UTC');
  const [dateFormat, setDateFormat] = useState('MM/DD/YYYY');
  const [tzSearch, setTzSearch] = useState('');

  // Company Profile settings
  const [companyForm, setCompanyForm] = useState({
    name: '',
    nit: '',
    address: '',
    phone: '',
    email: '',
    logo: '',
  });
  const [isCompanyLoading, setIsCompanyLoading] = useState(false);
  // Saving is blocked until the real company loaded: an empty/placeholder form must never overwrite it (C-05).
  const [companyLoadFailed, setCompanyLoadFailed] = useState(false);
  const [isSavingCompany, setIsSavingCompany] = useState(false);

  // Security / Password settings
  const [passwordForm, setPasswordForm] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });

  const datePreview: Record<string, string> = {
    'MM/DD/YYYY': '10/24/2023',
    'DD/MM/YYYY': '24/10/2023',
    'YYYY-MM-DD': '2023-10-24',
  };

  const loadCompany = useCallback(async () => {
    if (!isOwner) return;
    {
      setIsCompanyLoading(true);
      setCompanyLoadFailed(false);
      try {
        const comp = await companiesApi.getMyCompany();
        setCompanyForm({
          name: comp.name || '',
          nit: comp.nit || '',
          address: comp.address || '',
          phone: comp.phone || '',
          email: comp.email || '',
          logo: comp.logo || '',
        });
      } catch (err) {
        setCompanyLoadFailed(true);
        showApiError(err);
      } finally {
        setIsCompanyLoading(false);
      }
    }
  }, [isOwner, showApiError]);

  useEffect(() => {
    loadCompany();
  }, [loadCompany]);

  // Filter timezone list based on search term
  const filteredTimezones = useMemo(() => {
    if (!tzSearch.trim()) return IANA_TIMEZONES;
    const lower = tzSearch.toLowerCase();
    return IANA_TIMEZONES.filter(
      (tz) =>
        tz.label.toLowerCase().includes(lower) ||
        tz.value.toLowerCase().includes(lower)
    );
  }, [tzSearch]);

  const handleSaveRegional = () => {
    i18n.changeLanguage(language);
    localStorage.setItem('sm-lang', language);
    localStorage.setItem('sm-timezone', timezone);
    localStorage.setItem('sm-dateFormat', dateFormat);
    success(t('settings.regional.saveSuccess'));
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    // Never overwrite the real company with an empty/placeholder form (C-05).
    if (companyLoadFailed || isCompanyLoading) return;
    setIsSavingCompany(true);
    try {
      // An empty email means "no email": the API validates it as an address (C-09).
      await companiesApi.updateMyCompany({ ...companyForm, email: companyForm.email.trim() || null });
      success(t('settings.company.saveSuccess'), '🏢 Empresa');
    } catch (err) {
      showApiError(err);
    } finally {
      setIsSavingCompany(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordForm.new_password !== passwordForm.confirm_password) {
      error(t('settings.security.mismatchError'));
      return;
    }
    try {
      await usersApi.changePassword({
        current_password: passwordForm.current_password,
        new_password: passwordForm.new_password,
      });
      setPasswordForm({ current_password: '', new_password: '', confirm_password: '' });
      success(t('settings.security.success'), '🔒 Seguridad');
    } catch {
      error(t('settings.security.updateError'));
    }
  };

  return (
    <div className="max-w-4xl mx-auto w-full font-sans space-y-6">
      {/* ─── Header ─── */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-on-surface dark:text-bone">{t('settings.title')}</h1>
          <p className="text-sm text-secondary mt-1">{t('settings.subtitle')}</p>
        </div>
      </div>

      {/* ─── Navigation Tabs ─── */}
      <div className="flex border-b border-border-light gap-4">
        <button
          onClick={() => setActiveTab('regional')}
          className={`pb-3 text-xs font-bold transition-all border-b-2 flex items-center gap-2 cursor-pointer ${
            activeTab === 'regional'
              ? 'border-primary text-primary dark:text-brand-300'
              : 'border-transparent text-secondary hover:text-on-surface'
          }`}
        >
          <Globe className="w-4 h-4" />
          {t('settings.tabs.regional')}
        </button>
        {isOwner && (
          <button
            onClick={() => setActiveTab('company')}
            data-testid="tab-company-profile"
            className={`pb-3 text-xs font-bold transition-all border-b-2 flex items-center gap-2 cursor-pointer ${
              activeTab === 'company'
                ? 'border-primary text-primary dark:text-brand-300'
                : 'border-transparent text-secondary hover:text-on-surface'
            }`}
          >
            <Building2 className="w-4 h-4" />
            {t('settings.tabs.company')}
          </button>
        )}
        <button
          onClick={() => setActiveTab('security')}
          className={`pb-3 text-xs font-bold transition-all border-b-2 flex items-center gap-2 cursor-pointer ${
            activeTab === 'security'
              ? 'border-primary text-primary dark:text-brand-300'
              : 'border-transparent text-secondary hover:text-on-surface'
          }`}
        >
          <Key className="w-4 h-4" />
          {t('settings.tabs.security')}
        </button>
      </div>

      {/* ─── Tab: Regional / Appearance ─── */}
      {activeTab === 'regional' && (
        <div className="bg-surface-container-lowest dark:bg-card-dark border border-border-light dark:border-border-dark rounded-xl shadow-soft overflow-hidden">
          <div className="px-6 py-4 border-b border-border-light bg-surface-bright dark:bg-slate-900">
            <h2 className="text-lg font-semibold text-on-surface dark:text-bone">{t('settings.regional.title')}</h2>
          </div>

          <div className="p-6 space-y-6">
            {/* Language */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
              <div className="md:col-span-1">
                <label className="text-xs font-bold text-on-surface block mb-1">{t('settings.regional.languageLabel')}</label>
                <p className="text-[11px] text-secondary">{t('settings.regional.languageDesc')}</p>
              </div>
              <div className="md:col-span-2">
                <div className="relative">
                  <Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-outline" />
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg pl-10 pr-4 py-2.5 text-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all appearance-none cursor-pointer"
                  >
                    <option value="en">{LANGUAGE_NAMES.en}</option>
                    <option value="es">{LANGUAGE_NAMES.es}</option>
                  </select>
                </div>
              </div>
            </div>

            <hr className="border-border-light" />

            {/* Timezone */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
              <div className="md:col-span-1">
                <label className="text-xs font-bold text-on-surface block mb-1">{t('settings.regional.timezoneLabel')}</label>
                <p className="text-[11px] text-secondary">{t('settings.regional.timezoneDesc')}</p>
              </div>
              <div className="md:col-span-2 space-y-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-outline" />
                  <input
                    type="text"
                    placeholder={t('settings.regional.timezoneSearch')}
                    value={tzSearch}
                    onChange={(e) => setTzSearch(e.target.value)}
                    className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg pl-10 pr-4 py-2 text-sm text-on-surface placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all"
                  />
                </div>
                <div className="relative">
                  <Clock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-outline pointer-events-none" />
                  <select
                    data-testid="timezone-select"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg pl-10 pr-4 py-2.5 text-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all appearance-none cursor-pointer"
                  >
                    {filteredTimezones.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <hr className="border-border-light" />

            {/* Date Format */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
              <div className="md:col-span-1">
                <label className="text-xs font-bold text-on-surface block mb-1">{t('settings.regional.dateFormatLabel')}</label>
                <p className="text-[11px] text-secondary">{t('settings.regional.dateFormatDesc')}</p>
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
                    <option value={ISO_DATE_FORMAT}>{ISO_DATE_FORMAT}</option>
                  </select>
                </div>
                <div className="bg-surface-container-low dark:bg-slate-800 rounded p-3 border border-border-light/50 flex items-center gap-2 text-xs text-secondary">
                  <Calendar className="w-4 h-4" />
                  {t('settings.regional.preview')}: <strong className="text-on-surface dark:text-bone">{datePreview[dateFormat]}</strong>
                </div>
              </div>
            </div>
          </div>

          <div className="px-6 py-4 border-t border-border-light bg-surface-bright dark:bg-slate-900">
            <h2 className="text-lg font-semibold text-on-surface dark:text-bone">{t('settings.regional.appearanceTitle')}</h2>
          </div>

          <div className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
              <div className="md:col-span-1">
                <label className="text-xs font-bold text-on-surface block mb-1">{t('settings.regional.themeLabel')}</label>
                <p className="text-[11px] text-secondary">{t('settings.regional.themeDesc')}</p>
              </div>
              <div className="md:col-span-2 flex gap-3">
                <label className="flex-1 cursor-pointer">
                  <input type="radio" name="theme" value="light" checked={theme === 'light'} onChange={() => setTheme('light')} className="peer sr-only" />
                  <div className="h-24 rounded-lg border-2 border-border-light peer-checked:border-primary peer-checked:bg-primary/5 flex flex-col items-center justify-center gap-2 transition-all">
                    <Sun className="w-6 h-6 text-on-surface" />
                    <span className="text-[11px] font-semibold">{t('settings.regional.themes.light')}</span>
                  </div>
                </label>
                <label className="flex-1 cursor-pointer">
                  <input type="radio" name="theme" value="dark" checked={theme === 'dark'} onChange={() => setTheme('dark')} className="peer sr-only" />
                  <div className="h-24 rounded-lg border-2 border-border-light peer-checked:border-primary peer-checked:bg-primary/5 bg-slate-900 flex flex-col items-center justify-center gap-2 transition-all">
                    <Moon className="w-6 h-6 text-bone" />
                    <span className="text-[11px] font-semibold text-bone">{t('settings.regional.themes.dark')}</span>
                  </div>
                </label>
                <label className="flex-1 cursor-pointer">
                  <input type="radio" name="theme" value="system" onChange={() => setTheme('light')} className="peer sr-only" />
                  <div className="h-24 rounded-lg border-2 border-border-light peer-checked:border-primary peer-checked:bg-primary/5 bg-gradient-to-br from-white to-slate-900 flex flex-col items-center justify-center gap-2 transition-all">
                    <Monitor className="w-6 h-6 text-slate-500 dark:text-bone-400 bg-white/80 rounded-full p-1" />
                    <span className="text-[11px] font-semibold text-white mix-blend-difference">{t('settings.regional.themes.system')}</span>
                  </div>
                </label>
              </div>
            </div>
          </div>

          <div className="px-6 py-4 border-t border-border-light bg-surface dark:bg-card-dark flex justify-end gap-3">
            <button className="px-4 py-2 rounded-lg border border-border-light text-on-surface text-xs font-semibold hover:bg-surface-container-low transition-colors cursor-pointer flex items-center gap-2">
              <X className="w-3 h-3" />
              {t('settings.regional.cancel')}
            </button>
            <button
              onClick={handleSaveRegional}
              className="px-6 py-2 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-dark transition-colors shadow-sm cursor-pointer flex items-center gap-2"
            >
              <Save className="w-3 h-3" />
              {t('settings.regional.save')}
            </button>
          </div>
        </div>
      )}

      {/* ─── Tab: Company Profile (empresas) - Solo visible para el Owner ─── */}
      {isOwner && activeTab === 'company' && (
        <div data-testid="company-profile-section" className="bg-surface-container-lowest dark:bg-card-dark border border-border-light dark:border-border-dark rounded-xl shadow-soft overflow-hidden">
          {companyLoadFailed && (
            <div className="p-4">
              <ErrorState onRetry={loadCompany} />
            </div>
          )}
          <div className="px-6 py-4 border-b border-border-light bg-surface-bright dark:bg-slate-900">
            <h2 className="text-lg font-semibold text-on-surface dark:text-bone flex items-center gap-2">
              <Building2 className="w-5 h-5 text-primary dark:text-brand-300" />
              {t('settings.company.title')}
            </h2>
            <p className="text-xs text-secondary mt-0.5">{t('settings.company.subtitle')}</p>
          </div>

          <form onSubmit={handleSaveCompany} className="p-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">{t('settings.company.nameLabel')}</label>
                <input
                  type="text"
                  required
                  data-testid="company-name-input"
                  value={companyForm.name}
                  onChange={(e) => setCompanyForm({ ...companyForm, name: e.target.value })}
                  placeholder={t('settings.company.namePlaceholder')}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">{t('settings.company.nitLabel')}</label>
                <input
                  type="text"
                  data-testid="company-nit-input"
                  value={companyForm.nit}
                  onChange={(e) => setCompanyForm({ ...companyForm, nit: e.target.value })}
                  placeholder={t('settings.company.nitPlaceholder')}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">{t('settings.company.addressLabel')}</label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    data-testid="company-address-input"
                    value={companyForm.address}
                    onChange={(e) => setCompanyForm({ ...companyForm, address: e.target.value })}
                    placeholder={t('settings.company.addressPlaceholder')}
                    className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg pl-9 pr-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">{t('settings.company.phoneLabel')}</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    data-testid="company-phone-input"
                    value={companyForm.phone}
                    onChange={(e) => setCompanyForm({ ...companyForm, phone: e.target.value })}
                    placeholder={t('settings.company.phonePlaceholder')}
                    className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg pl-9 pr-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">{t('settings.company.emailLabel')}</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    data-testid="company-email-input"
                    value={companyForm.email}
                    onChange={(e) => setCompanyForm({ ...companyForm, email: e.target.value })}
                    placeholder={t('settings.company.emailPlaceholder')}
                    className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg pl-9 pr-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface mb-1">{t('settings.company.logoLabel')}</label>
                <div className="relative">
                  <Image className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={companyForm.logo}
                    onChange={(e) => setCompanyForm({ ...companyForm, logo: e.target.value })}
                    placeholder={t('settings.company.logoPlaceholder')}
                    className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg pl-9 pr-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="px-0 pt-4 border-t border-border-light flex justify-end gap-3">
              <button
                type="submit"
                data-testid="save-company-btn"
                disabled={isSavingCompany || isCompanyLoading || companyLoadFailed}
                className="px-6 py-2 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-dark transition-colors shadow-sm cursor-pointer flex items-center gap-2 disabled:opacity-50"
              >
                <Save className="w-3 h-3" />
                {isSavingCompany ? t('settings.company.saving') : t('settings.company.save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ─── Tab: Security & Password ─── */}
      {activeTab === 'security' && (
        <div className="bg-surface-container-lowest dark:bg-card-dark border border-border-light dark:border-border-dark rounded-xl shadow-soft overflow-hidden">
          <div className="px-6 py-4 border-b border-border-light bg-surface-bright dark:bg-slate-900">
            <h2 className="text-lg font-semibold text-on-surface dark:text-bone flex items-center gap-2">
              <Key className="w-5 h-5 text-primary dark:text-brand-300" />
              {t('settings.security.title')}
            </h2>
            <p className="text-xs text-secondary mt-0.5">{t('settings.security.subtitle')}</p>
          </div>

          <form onSubmit={handlePasswordChange} className="p-6 space-y-4 max-w-md">
            <div>
              <label className="block text-xs font-bold text-on-surface mb-1">{t('settings.security.currentPassword')}</label>
              <input
                type="password"
                required
                value={passwordForm.current_password}
                onChange={(e) => setPasswordForm({ ...passwordForm, current_password: e.target.value })}
                className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-on-surface mb-1">{t('settings.security.newPassword')}</label>
              <input
                type="password"
                required
                minLength={8}
                value={passwordForm.new_password}
                onChange={(e) => setPasswordForm({ ...passwordForm, new_password: e.target.value })}
                className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-on-surface mb-1">{t('settings.security.confirmPassword')}</label>
              <input
                type="password"
                required
                minLength={8}
                value={passwordForm.confirm_password}
                onChange={(e) => setPasswordForm({ ...passwordForm, confirm_password: e.target.value })}
                className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
            <div className="pt-3">
              <button
                type="submit"
                className="px-6 py-2 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-dark transition-colors shadow-sm cursor-pointer flex items-center gap-2"
              >
                <Save className="w-3 h-3" />
                {t('settings.security.submit')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

