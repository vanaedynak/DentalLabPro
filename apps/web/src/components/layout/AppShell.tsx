import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  ClipboardList,
  BookOpen,
  Calculator,
  Stethoscope,
  Users,
  Wallet,
  Package,
  FileText,
  ShieldCheck,
  Settings,
  Search,
  Plus,
  Bell,
  Sun,
  Moon,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Wifi,
  WifiOff,
  Building2,
  Menu,
  X,
  CheckCheck,
} from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { useAuthStore } from '@/store/auth';
import { apiRequest } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/format';
import { CommandPalette } from './CommandPalette';
import { Button } from '../ui/Primitives';
import { toast } from 'sonner';

const NAV_DEFINITIONS = [
  { id: 'dashboard', path: '/', icon: LayoutDashboard, perm: PERMISSIONS.DASHBOARD_VIEW },
  { id: 'orders', path: '/orders', icon: ClipboardList, perm: null },
  { id: 'catalog', path: '/catalog', icon: BookOpen, perm: PERMISSIONS.CATALOG_VIEW },
  { id: 'formulas', path: '/formulas', icon: Calculator, perm: PERMISSIONS.CATALOG_VIEW },
  { id: 'doctors', path: '/doctors', icon: Stethoscope, perm: null },
  { id: 'employees', path: '/employees', icon: Users, perm: null },
  { id: 'finance', path: '/finance', icon: Wallet, perm: PERMISSIONS.FINANCE_VIEW },
  { id: 'inventory', path: '/inventory', icon: Package, perm: PERMISSIONS.INVENTORY_VIEW },
  { id: 'documents', path: '/documents', icon: FileText, perm: PERMISSIONS.DOCUMENTS_PRINT },
  { id: 'audit', path: '/audit', icon: ShieldCheck, perm: PERMISSIONS.AUDIT_VIEW },
  { id: 'settings', path: '/settings', icon: Settings, perm: null },
];

export const AppShell: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    user,
    activeLaboratory,
    activeMembership,
    laboratories,
    preferences,
    setPreferences,
    setSession,
    can,
    logout,
    isOnline,
    pendingSyncCount,
    refreshToken,
  } = useAuthStore();

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiRequest('/notifications'),
    refetchInterval: 30000,
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const orderedNav = (() => {
    const cfgMap = new Map((preferences.sidebarItems || []).map((s) => [s.id, s]));
    return NAV_DEFINITIONS.filter((item) => {
      if (item.perm && !can(item.perm)) return false;
      const cfg = cfgMap.get(item.id);
      if (cfg && !cfg.visible && item.id !== 'settings') return false;
      return true;
    }).sort((a, b) => {
      const oa = cfgMap.get(a.id)?.order ?? 99;
      const ob = cfgMap.get(b.id)?.order ?? 99;
      return oa - ob;
    });
  })();

  const toggleSidebar = async () => {
    const next = { ...preferences, sidebarCollapsed: !preferences.sidebarCollapsed };
    setPreferences(next);
    apiRequest('/settings/preferences', { method: 'PATCH', body: { sidebarCollapsed: next.sidebarCollapsed } }).catch(() => {});
  };

  const toggleTheme = async () => {
    const nextTheme = preferences.theme === 'dark' ? 'light' : 'dark';
    const next = { ...preferences, theme: nextTheme as 'light' | 'dark' };
    setPreferences(next);
    apiRequest('/settings/preferences', { method: 'PATCH', body: { theme: nextTheme } }).catch(() => {});
  };

  const changeLanguage = (lng: 'uk' | 'ru' | 'en') => {
    i18n.changeLanguage(lng);
    localStorage.setItem('dentallab_lang', lng);
    apiRequest('/auth/profile', { method: 'PATCH', body: { language: lng } }).catch(() => {});
  };

  const handleSwitchLab = async (labId: string) => {
    try {
      const res = await apiRequest('/auth/switch-lab', {
        method: 'POST',
        body: { laboratoryId: labId },
      });
      setSession(res);
      queryClient.clear();
      toast.success(`Перемкнуто на: ${res.activeLaboratory.name}`);
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST', body: { refreshToken } });
    } catch {}
    logout();
    navigate('/login');
  };

  const markAllRead = async () => {
    await apiRequest('/notifications/read-all', { method: 'PATCH' });
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const collapsed = preferences.sidebarCollapsed;
  const unreadCount = notifData?.unreadCount || 0;

  return (
    <div className="min-h-screen flex bg-[#F6F8FB] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:flex flex-col shrink-0 border-r border-slate-200/80 dark:border-slate-800/90 bg-white dark:bg-slate-950/90 transition-all duration-200 sticky top-0 h-screen z-30',
          collapsed ? 'w-[74px]' : 'w-[258px]',
        )}
      >
        {/* Brand + Lab Switcher */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl accent-bg text-white flex items-center justify-center font-display font-extrabold text-sm shadow-sm shrink-0">
              DL
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="font-display font-extrabold text-sm tracking-tight text-slate-900 dark:text-white truncate">
                  DentalLab <span className="accent-text">PRO</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {activeLaboratory?.name}
                </div>
              </div>
            )}
          </div>
          <button
            onClick={toggleSidebar}
            title="Згорнути панель"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Multi-Lab Switcher */}
        {!collapsed && laboratories.length > 1 && (
          <div className="px-3 pt-3">
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                value={activeLaboratory?.id || ''}
                onChange={(e) => handleSwitchLab(e.target.value)}
                className="flex-1 bg-transparent text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none truncate"
              >
                {laboratories.map((l) => (
                  <option key={l.id} value={l.id} className="dark:bg-slate-900">
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {orderedNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.id}
                to={item.path}
                end={item.path === '/'}
                title={collapsed ? t(`nav.${item.id}`) : undefined}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150',
                    isActive
                      ? 'accent-soft-bg accent-text font-semibold shadow-[inset_0_0_0_1px_var(--accent-soft)]'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100',
                    collapsed && 'justify-center px-0',
                  )
                }
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                {!collapsed && <span className="truncate">{t(`nav.${item.id}`)}</span>}
              </NavLink>
            );
          })}
        </nav>

        {/* User Footer */}
        <div className="p-3 border-t border-slate-100 dark:border-slate-800/80">
          <div
            className={cn(
              'flex items-center gap-2.5 p-2 rounded-xl bg-slate-50/90 dark:bg-slate-900/90',
              collapsed && 'justify-center p-1.5',
            )}
          >
            <div className="w-8 h-8 rounded-full accent-bg text-white flex items-center justify-center text-xs font-bold shrink-0">
              {user?.fullName?.slice(0, 2).toUpperCase() || 'DL'}
            </div>
            {!collapsed && (
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {user?.fullName}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {activeMembership?.roleName}
                </div>
              </div>
            )}
            {!collapsed && (
              <button
                onClick={handleLogout}
                title={t('app.logout')}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Slide-Over Menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-slate-950/50 backdrop-blur-[2px]">
          <div className="w-72 bg-white dark:bg-slate-950 h-full flex flex-col p-4 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl accent-bg text-white flex items-center justify-center font-bold text-xs">
                  DL
                </div>
                <span className="font-display font-bold text-base">DentalLab PRO</span>
              </div>
              <button onClick={() => setMobileMenuOpen(false)} className="p-1.5 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-3 space-y-1">
              {orderedNav.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.id}
                    to={item.path}
                    end={item.path === '/'}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium',
                        isActive ? 'accent-soft-bg accent-text font-semibold' : 'text-slate-600 dark:text-slate-300',
                      )
                    }
                  >
                    <Icon className="w-4 h-4" />
                    <span>{t(`nav.${item.id}`)}</span>
                  </NavLink>
                );
              })}
            </nav>
            <Button variant="outline" onClick={handleLogout} className="w-full">
              <LogOut className="w-4 h-4" /> {t('app.logout')}
            </Button>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 lg:pb-0">
        {/* Top Command Bar */}
        <header className="h-16 sticky top-0 z-20 px-4 lg:px-6 flex items-center justify-between gap-3 bg-white/85 dark:bg-slate-950/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              onClick={() => setPaletteOpen(true)}
              className="flex items-center gap-2.5 w-full max-w-md h-9.5 px-3.5 rounded-xl bg-slate-100/80 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 text-slate-500 hover:border-slate-300 dark:hover:border-slate-700 text-sm transition cursor-pointer"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span className="truncate text-left flex-1 text-xs sm:text-sm">
                {t('app.searchPlaceholder')}
              </span>
              <kbd className="hidden sm:inline-flex px-1.5 py-0.5 text-[10px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-400">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Online / Offline Sync Pill */}
            <div
              className={cn(
                'hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border',
                isOnline
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
                  : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30',
              )}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span>
                {!isOnline
                  ? pendingSyncCount > 0
                    ? t('app.syncPending', { count: pendingSyncCount })
                    : t('app.offline')
                  : t('app.online')}
              </span>
            </div>

            {/* Quick New Order Button */}
            {can(PERMISSIONS.ORDERS_CREATE) && (
              <Button size="sm" onClick={() => navigate('/orders?new=1')}>
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">{t('app.newOrder')}</span>
              </Button>
            )}

            {/* Language Switcher */}
            <div className="hidden sm:flex items-center bg-slate-100 dark:bg-slate-900 rounded-xl p-0.5 border border-slate-200/70 dark:border-slate-800">
              {(['uk', 'ru', 'en'] as const).map((lng) => (
                <button
                  key={lng}
                  onClick={() => changeLanguage(lng)}
                  className={cn(
                    'px-2 py-1 text-[11px] font-bold uppercase rounded-lg transition cursor-pointer',
                    i18n.language === lng
                      ? 'bg-white dark:bg-slate-800 accent-text shadow-xs'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200',
                  )}
                >
                  {lng === 'uk' ? 'UA' : lng.toUpperCase()}
                </button>
              ))}
            </div>

            {/* Theme Quick Toggle */}
            <button
              onClick={toggleTheme}
              title="Змінити тему"
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {preferences.theme === 'dark' ? (
                <Sun className="w-4.5 h-4.5 text-amber-400" />
              ) : (
                <Moon className="w-4.5 h-4.5" />
              )}
            </button>

            {/* Notifications Bell */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Bell className="w-4.5 h-4.5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl z-40 overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <span className="font-semibold text-sm">Сповіщення ({unreadCount})</span>
                      {unreadCount > 0 && (
                        <button
                          onClick={markAllRead}
                          className="text-xs accent-text hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCheck className="w-3.5 h-3.5" /> Прочитати всі
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {(notifData?.items || []).length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-400">
                          Немає нових сповіщень
                        </div>
                      ) : (
                        notifData.items.map((n: any) => (
                          <div
                            key={n.id}
                            className={cn(
                              'px-4 py-3 text-xs transition',
                              !n.isRead && 'bg-teal-50/50 dark:bg-teal-950/20',
                            )}
                          >
                            <div className="font-semibold text-slate-800 dark:text-slate-100">
                              {n.title}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400 mt-0.5">{n.body}</div>
                            <div className="text-[10px] text-slate-400 mt-1">
                              {formatDateTime(n.createdAt)}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1680px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Touch Mobile Bottom Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 h-15 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 flex items-center justify-around px-2 z-30">
        {orderedNav.slice(0, 5).map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl text-[10px] font-medium',
                  isActive ? 'accent-text font-bold' : 'text-slate-500',
                )
              }
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-[64px]">{t(`nav.${item.id}`).split(' ')[0]}</span>
            </NavLink>
          );
        })}
      </nav>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
};
