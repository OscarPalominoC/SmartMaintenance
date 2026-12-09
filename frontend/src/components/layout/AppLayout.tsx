import React, { useState, useEffect, useRef } from 'react';
import { NavLink, useNavigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import { usePermissions } from '../../lib/auth/usePermissions';
import { useTheme } from '../../app/providers/ThemeProvider';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard,
  Wrench,
  CalendarDays,
  ClipboardList,
  AlertTriangle,
  Users,
  BarChart3,
  Bell,
  ShieldCheck,
  Settings,
  LogOut,
  Sun,
  Moon,
  Menu,
  X,
  HelpCircle,
  Plus,
  Search,
  Package
} from 'lucide-react';
import { cn, formatTime } from '../../lib/utils/formatters';
import { GlobalSearchModal } from '../common/GlobalSearchModal';
import { ContextualHelpDrawer } from '../../features/help/components/ContextualHelpDrawer';
import { notificationsApi } from '../../lib/api/services';
import { useApiErrorToast } from '../../lib/api/apiErrors';
import { NotificationItem } from '../../types/domain';
import { APP_EDITION_SIDEBAR, APP_INITIALS, APP_NAME } from '../../lib/brand';

export const AppLayout: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const { user, company, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { t, i18n } = useTranslation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [helpDrawerOpen, setHelpDrawerOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const notifRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const showApiError = useApiErrorToast();

  const loadNotifications = async () => {
    try {
      const res = await notificationsApi.getAll();
      setNotifications(res);
    } catch (err) {
      // No invented notifications (C-05). The bell stays empty; the reason is logged.
      console.error('Notifications could not be loaded', err);
    }
  };

  useEffect(() => {
    loadNotifications();

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchModalOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const { hasPermission, isOwner, canWrite, canViewAudit } = usePermissions();
  const canOpenAlerts = hasPermission('MAINTENANCE', 'read');

  // Declarative navigation items with permission & owner requirements
  const navItems = [
    { label: t('nav.dashboard'), path: '/dashboard', icon: LayoutDashboard },
    { label: t('nav.equipment'), path: '/equipment', icon: Wrench, module: 'EQUIPMENT', action: 'read' as const },
    { label: t('nav.calendar'), path: '/calendar', icon: CalendarDays, module: 'MAINTENANCE', action: 'read' as const },
    { label: t('nav.workOrders'), path: '/work-orders', icon: ClipboardList, module: 'WORK_ORDERS', action: 'read' as const },
    { label: t('nav.incidents'), path: '/incidents', icon: AlertTriangle, module: 'INCIDENTS', action: 'read' as const },
    { label: t('nav.technicians'), path: '/personnel', icon: Users, module: 'USERS', action: 'read' as const },
    { label: t('nav.roles'), path: '/roles', icon: ShieldCheck, ownerOnly: true },
    { label: t('nav.alerts'), path: '/alerts', icon: Bell, module: 'MAINTENANCE', action: 'read' as const },
    { label: t('nav.reports'), path: '/reports', icon: BarChart3, module: 'REPORTS', action: 'read' as const },
    { label: t('nav.settings'), path: '/settings', icon: Settings },
  ];

  const visibleNavItems = navItems.filter((item) => {
    if (item.ownerOnly) return isOwner;
    if (item.module) return hasPermission(item.module, item.action || 'read');
    return true;
  });

  return (
    <div className="h-screen bg-bg-light dark:bg-bg-dark text-on-surface dark:text-bone flex overflow-hidden font-sans">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-sidebar-dark/80 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar — exactly matches screens: sidebar-dark bg, 260px wide */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-[260px] bg-sidebar-dark text-primary-fixed flex flex-col py-6 transition-transform duration-200 ease-in-out lg:translate-x-0 lg:static lg:z-auto shadow-lg',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {/* Header — Brand */}
        <div className="px-6 mb-8 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded bg-primary-container flex items-center justify-center text-white font-black text-sm shrink-0">
              {APP_INITIALS}
            </div>
            <div>
              <div className="text-sm font-bold text-bone leading-tight">{APP_NAME}</div>
              <div className="text-[10px] text-outline-variant">{APP_EDITION_SIDEBAR}</div>
            </div>
          </div>
          <button
            className="lg:hidden text-outline-variant hover:text-bone p-1"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* CTA Button — only visible if user can write work orders */}
        {canWrite('WORK_ORDERS') && (
          <div className="px-4 mb-6">
            <button
              onClick={() => navigate('/work-orders')}
              className="w-full bg-primary-container text-white py-2 px-4 rounded-lg text-xs font-semibold hover:bg-primary-dark transition-colors flex items-center justify-center gap-2"
              data-testid="new-wo-nav-cta"
            >
              <Plus className="w-4 h-4" />
              {t('nav.newWorkOrder')}
            </button>
          </div>
        )}

        {/* Navigation — dynamically filtered by permissions */}
        <nav className="flex-1 px-4 space-y-1 text-xs font-semibold overflow-y-auto" data-testid="sidebar-nav">
          {visibleNavItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={() => setSidebarOpen(false)}
              data-testid={item.path === '/alerts' ? 'nav-alerts-link' : `nav-link-${item.path.replace('/', '')}`}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-200 cursor-pointer',
                  isActive
                    ? 'bg-primary text-white'
                    : 'text-outline-variant hover:text-bone hover:bg-white/10'
                )
              }
            >
              <item.icon className="w-5 h-5 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        {/* Footer links — Help Center + Sign Out (from screens) */}
        <div className="px-4 mt-4 space-y-1 text-xs font-semibold border-t border-border-dark pt-4">
          {canViewAudit && (
            <NavLink
              to="/audit"
              className="flex items-center gap-3 px-4 py-3 rounded-lg text-outline-variant hover:text-bone hover:bg-white/10 transition-all"
            >
              <ShieldCheck className="w-5 h-5" />
              <span>{t('nav.audit')}</span>
            </NavLink>
          )}
          <button
            onClick={() => navigate('/help')}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-outline-variant hover:text-bone hover:bg-white/10 transition-all cursor-pointer"
          >
            <HelpCircle className="w-5 h-5" />
            <span>{t('nav.helpCenter')}</span>
          </button>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-outline-variant hover:text-bone hover:bg-white/10 transition-all cursor-pointer"
          >
            <LogOut className="w-5 h-5" />
            <span>{t('nav.signOut')}</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col h-screen min-w-0 overflow-hidden">
        {/* TopAppBar — exactly as in screens */}
        <header className="bg-surface dark:bg-card-dark border-b border-border-light dark:border-border-dark h-16 flex justify-between items-center px-8 shrink-0 z-10">
          {/* Left: hamburger (mobile) + search */}
          <div className="flex items-center gap-4">
            <button
              className="lg:hidden text-secondary hover:text-on-surface p-1"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden md:flex relative cursor-pointer" onClick={() => setSearchModalOpen(true)}>
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                readOnly
                placeholder={`${t('common.search')}... (Ctrl+K)`}
                className="pl-10 pr-12 py-2 border border-border-light dark:border-slate-800 rounded-xl text-xs text-on-surface bg-slate-50 dark:bg-slate-800/80 cursor-pointer w-[280px] transition-all"
                data-testid="search-trigger-input"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-[10px] font-mono text-slate-500 dark:text-bone-400 font-semibold">
                Ctrl+K
              </span>
            </div>
          </div>

          {/* Right: theme + notifications + lang + avatar */}
          <div className="flex items-center gap-3">
            {/* Contextual Help Button */}
            <button
              onClick={() => setHelpDrawerOpen(true)}
              data-testid="header-help-button"
              className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-bone-300 hover:text-blue-600 dark:hover:text-blue-400 bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1.5 rounded-xl border border-border-light dark:border-slate-800 transition-colors cursor-pointer"
              title={t('nav.contextualHelp')}
            >
              <HelpCircle className="w-4 h-4 text-blue-500" />
              <span className="hidden sm:inline">{t('nav.help')}</span>
            </button>

            {/* Language toggle */}
            <button
              onClick={() => {
                const next = i18n.language.startsWith('en') ? 'es' : 'en';
                i18n.changeLanguage(next);
                localStorage.setItem('sm-lang', next);
              }}
              className="hidden md:flex items-center gap-1 text-xs font-bold text-secondary hover:text-primary dark:hover:text-brand-200 bg-surface-container-low px-2.5 py-1.5 rounded-xl border border-border-light dark:border-slate-800 transition-colors cursor-pointer"
              title={t('nav.toggleLanguage')}
            >
              {i18n.language.startsWith('en') ? '🇺🇸 EN' : '🇪🇸 ES'}
            </button>

            {/* Theme toggle */}
            <button
              onClick={toggleTheme}
              className="text-secondary hover:bg-surface-container-low rounded-xl p-2 transition-colors flex items-center justify-center cursor-pointer"
              title={t('nav.toggleTheme')}
            >
              {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>

            {/* Notifications (HU-038 to HU-040) */}
            <div ref={notifRef} className="relative">
              <button
                onClick={() => setNotifOpen(!notifOpen)}
                data-testid="notification-bell"
                className="text-secondary hover:bg-surface-container-low rounded-xl p-2 transition-colors flex items-center justify-center relative cursor-pointer"
              >
                <Bell className="w-5 h-5" />
                {notifications.some(n => !n.read) && (
                  <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-white dark:border-slate-900" />
                )}
              </button>

              {notifOpen && (
                <div data-testid="notification-dropdown" className="absolute right-0 top-full mt-2 w-80 bg-white dark:bg-card-dark rounded-2xl shadow-2xl border border-border-light dark:border-border-dark z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                  <div className="px-4 py-3 border-b border-border-light dark:border-border-dark flex justify-between items-center bg-slate-50 dark:bg-slate-800/40">
                    <h4 className="text-xs font-bold text-on-surface dark:text-bone">{t('notificationsCenter.title')}</h4>
                    <span className="text-[10px] font-bold text-primary dark:text-brand-300 bg-primary/10 px-2 py-0.5 rounded-full">
                      {t('notificationsCenter.unread', { count: notifications.filter(n => !n.read).length })}
                    </span>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-border-light dark:divide-border-dark">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-secondary">{t('notificationsCenter.empty')}</div>
                    ) : (
                      notifications.map((item) => (
                        <div
                          key={item.id}
                          onClick={async () => {
                            try {
                              await notificationsApi.markRead(item.id);
                              setNotifications((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
                            } catch (err) {
                              showApiError(err);
                            }
                            setNotifOpen(false);
                            if (item.type === 'WORK_ORDER') navigate('/work-orders');
                            else if (item.type === 'INCIDENT') navigate(canOpenAlerts ? '/alerts' : '/incidents');
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-surface-container-low dark:hover:bg-slate-800/50 transition-colors cursor-pointer ${!item.read ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                            }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <span className={`mt-1 w-2 h-2 rounded-full shrink-0 ${item.type === 'ALERT' ? 'bg-red-500' :
                                item.type === 'WORK_ORDER' ? 'bg-blue-500' : 'bg-emerald-500'
                              }`} />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-on-surface dark:text-bone">{item.title}</p>
                              <p className="text-[11px] text-slate-500 dark:text-bone-400 line-clamp-2 mt-0.5">{item.message}</p>
                              <span className="text-[10px] text-slate-400 mt-1 block">
                                {formatTime(item.created_at)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="flex border-t border-border-light dark:border-border-dark divide-x divide-border-light dark:divide-border-dark">
                    <button
                      onClick={async () => {
                        try {
                          await notificationsApi.markAllRead();
                          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                        } catch (err) {
                              showApiError(err);
                            }
                      }}
                      data-testid="notification-mark-all-btn"
                      className="flex-1 px-3 py-2.5 text-center text-[11px] font-bold text-primary dark:text-brand-300 hover:bg-surface-container-low dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                    >
                      {t('notificationsCenter.markRead')}
                    </button>
                    {canOpenAlerts && (
                    <button
                      onClick={() => {
                        setNotifOpen(false);
                        navigate('/alerts');
                      }}
                      data-testid="notification-view-all-btn"
                      className="flex-1 px-3 py-2.5 text-center text-[11px] font-bold text-slate-600 dark:text-bone-300 hover:bg-surface-container-low dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                    >
                      Ver Alertas →
                    </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="w-px h-6 bg-border-light mx-1" />

            {/* Quick Add */}
            <button
              onClick={() => navigate('/work-orders')}
              className="hidden md:flex bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-3.5 py-1.5 rounded-xl transition-colors cursor-pointer"
            >
              {t('common.quickAdd')}
            </button>

            {/* Avatar / Profile link (HU-041) */}
            <div
              onClick={() => navigate('/profile')}
              data-testid="user-avatar-btn"
              className="h-8 w-8 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-bone flex items-center justify-center text-xs font-bold cursor-pointer shadow-sm ml-1 hover:scale-105 transition"
              title={t('nav.viewProfile')}
            >
              {user?.first_name?.[0] ?? 'U'}
            </div>
          </div>
        </header>

        {/* Global Search Modal (Ctrl+K) */}
        <GlobalSearchModal isOpen={searchModalOpen} onClose={() => setSearchModalOpen(false)} />

        {/* Contextual Help Drawer (❓ Ayuda) */}
        <ContextualHelpDrawer isOpen={helpDrawerOpen} onClose={() => setHelpDrawerOpen(false)} />

        {/* Main Canvas */}
        <main className="flex-1 overflow-y-auto p-8 bg-bg-light dark:bg-bg-dark">
          <div className="max-w-[1440px] mx-auto">
            {children ?? <Outlet />}
          </div>
        </main>
      </div>
    </div>
  );
};
