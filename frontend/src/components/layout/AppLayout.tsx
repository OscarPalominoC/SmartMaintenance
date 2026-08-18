import React, { useState, useEffect, useRef } from 'react';
import { NavLink, useNavigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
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
import { cn } from '../../lib/utils/formatters';

export const AppLayout: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const { user, company, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { t, i18n } = useTranslation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [recentAlerts, setRecentAlerts] = useState<Array<{id: number; title: string; type: string; message?: string; scheduled_date?: string; equipment_name?: string}>>([]);
  const notifRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const loadAlerts = async () => {
      try {
        const { alertsApi } = await import('../../lib/api/services');
        const alerts = await alertsApi.getAll();
        setRecentAlerts(alerts.slice(0, 5).map((a: any) => ({
          id: a.id,
          title: a.title,
          type: a.type,
          message: a.message,
          scheduled_date: a.scheduled_date,
          equipment_name: a.equipment_name,
        })));
      } catch {
        setRecentAlerts([
          { id: 1, title: 'Vibración excesiva en Motor Principal', type: 'CRITICAL', scheduled_date: new Date().toISOString(), equipment_name: 'Motor Principal' },
          { id: 2, title: 'Mantenimiento preventivo programado', type: 'UPCOMING', scheduled_date: new Date().toISOString(), equipment_name: 'Compresor A' },
          { id: 3, title: 'Filtro de aceite próximo a vencer', type: 'OVERDUE', scheduled_date: new Date().toISOString(), equipment_name: 'Torno CNC' },
        ]);
      }
    };
    loadAlerts();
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

  // Nav items exactly matching the screens (Dashboard, Equipment, Calendar, Work Orders, Technicians, Inventory, Reports, Settings)
  const navItems = [
    { label: t('nav.dashboard'), path: '/dashboard', icon: LayoutDashboard },
    { label: t('nav.equipment'), path: '/equipment', icon: Wrench },
    { label: t('nav.calendar'), path: '/calendar', icon: CalendarDays },
    { label: t('nav.workOrders'), path: '/work-orders', icon: ClipboardList },
    { label: t('nav.technicians'), path: '/personnel', icon: Users },
    { label: t('nav.inventory'), path: '/alerts', icon: Package },
    { label: t('nav.reports'), path: '/reports', icon: BarChart3 },
    { label: t('nav.settings'), path: '/settings', icon: Settings },
  ];

  return (
    <div className="h-screen bg-bg-light dark:bg-bg-dark text-on-surface dark:text-slate-100 flex overflow-hidden font-sans">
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
              SM
            </div>
            <div>
              <div className="text-sm font-bold text-white leading-tight">SmartMaintenance</div>
              <div className="text-[10px] text-outline-variant">Lite Edition</div>
            </div>
          </div>
          <button
            className="lg:hidden text-outline-variant hover:text-white p-1"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* CTA Button — exactly as in screens */}
        <div className="px-4 mb-6">
          <button
            onClick={() => navigate('/work-orders')}
            className="w-full bg-primary-container text-white py-2 px-4 rounded-lg text-xs font-semibold hover:bg-primary-dark transition-colors flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            {t('nav.newWorkOrder')}
          </button>
        </div>

        {/* Navigation — exact items from screens */}
        <nav className="flex-1 px-4 space-y-1 text-xs font-semibold overflow-y-auto">
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-200 cursor-pointer',
                  isActive
                    ? 'bg-primary text-white'
                    : 'text-outline-variant hover:text-white hover:bg-white/10'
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
          <NavLink
            to="/audit"
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-outline-variant hover:text-white hover:bg-white/10 transition-all"
          >
            <ShieldCheck className="w-5 h-5" />
            <span>Audit Log</span>
          </NavLink>
          <button
            onClick={() => navigate('/help')}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-outline-variant hover:text-white hover:bg-white/10 transition-all cursor-pointer"
          >
            <HelpCircle className="w-5 h-5" />
            <span>{t('nav.helpCenter')}</span>
          </button>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-outline-variant hover:text-white hover:bg-white/10 transition-all cursor-pointer"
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
            <div className="hidden md:flex relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-outline" />
              <input
                type="text"
                placeholder={`${t('common.search')} equipment, orders...`}
                className="pl-10 pr-4 py-2 border border-border-light rounded-lg text-xs text-on-surface bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary w-[300px] transition-all"
              />
            </div>
          </div>

          {/* Right: theme + notifications + lang + avatar */}
          <div className="flex items-center gap-3">
            {/* Language toggle */}
            <button
              onClick={() => {
                const next = i18n.language === 'en' ? 'es' : 'en';
                i18n.changeLanguage(next);
                localStorage.setItem('sm-lang', next);
              }}
              className="hidden md:flex items-center gap-1 text-xs font-bold text-secondary hover:text-primary bg-surface-container-low px-2.5 py-1 rounded-lg border border-border-light transition-colors cursor-pointer"
              title="Toggle language"
            >
              {i18n.language === 'en' ? '🇺🇸 EN' : '🇪🇸 ES'}
            </button>

            {/* Theme toggle */}
            <button
              onClick={toggleTheme}
              className="text-secondary hover:bg-surface-container-low rounded-full p-2 transition-colors flex items-center justify-center cursor-pointer"
              title="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>

            {/* Notifications */}
            <div ref={notifRef} className="relative">
              <button
                onClick={() => setNotifOpen(!notifOpen)}
                className="text-secondary hover:bg-surface-container-low rounded-full p-2 transition-colors flex items-center justify-center relative cursor-pointer"
              >
                <Bell className="w-5 h-5" />
                {recentAlerts.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-danger rounded-full border border-surface" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-full mt-2 w-80 bg-white dark:bg-card-dark rounded-xl shadow-xl border border-border-light dark:border-border-dark z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                  <div className="px-4 py-3 border-b border-border-light dark:border-border-dark flex justify-between items-center">
                    <h4 className="text-xs font-bold text-on-surface dark:text-white">Notificaciones Recientes</h4>
                    <span className="text-[10px] font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                      {recentAlerts.length}
                    </span>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-border-light dark:divide-border-dark">
                    {recentAlerts.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-secondary">Sin notificaciones nuevas</div>
                    ) : (
                      recentAlerts.map((alert) => (
                        <button
                          key={alert.id}
                          onClick={() => {
                            setNotifOpen(false);
                            navigate('/alerts');
                          }}
                          className="w-full text-left px-4 py-3 hover:bg-surface-container-low dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                        >
                          <div className="flex items-start gap-2.5">
                            <span className={`mt-0.5 w-2 h-2 rounded-full shrink-0 ${
                              alert.type === 'CRITICAL' ? 'bg-red-500' :
                              alert.type === 'OVERDUE' ? 'bg-orange-500' :
                              alert.type === 'UPCOMING' ? 'bg-yellow-500' : 'bg-blue-500'
                            }`} />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-on-surface dark:text-white truncate">{alert.title}</p>
                              <p className="text-[10px] text-secondary mt-0.5">
                                {alert.type} · {alert.equipment_name || ''}
                              </p>
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                  <button
                    onClick={() => {
                      setNotifOpen(false);
                      navigate('/alerts');
                    }}
                    className="w-full px-4 py-2.5 text-center text-xs font-bold text-primary hover:bg-surface-container-low dark:hover:bg-slate-800/50 transition-colors border-t border-border-light dark:border-border-dark cursor-pointer"
                  >
                    Ver Centro de Alertas →
                  </button>
                </div>
              )}
            </div>

            <div className="w-px h-6 bg-border-light mx-1" />

            {/* Quick Add */}
            <button
              onClick={() => navigate('/work-orders')}
              className="hidden md:flex bg-surface-container text-primary text-xs font-semibold px-4 py-2 rounded-lg hover:bg-surface-container-high transition-colors cursor-pointer"
            >
              {t('common.quickAdd')}
            </button>

            {/* Avatar */}
            <div
              className="h-8 w-8 rounded-full bg-primary-container text-white flex items-center justify-center text-xs font-bold cursor-pointer border border-border-light ml-1"
              title={user?.first_name}
            >
              {user?.first_name?.[0] ?? 'U'}
            </div>
          </div>
        </header>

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
