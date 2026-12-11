import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ClipboardList,
  BookOpen,
  Calculator,
  Stethoscope,
  Users,
  FileText,
  ShieldCheck,
  Settings,
  Palette,
  Search,
  Plus,
  Bell,
  Sun,
  Moon,
  LogOut,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Wifi,
  WifiOff,
  Building2,
  X,
  CheckCheck,
  MoreHorizontal,
  User,
} from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { useAuthStore } from '@/store/auth';
import { apiRequest } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/format';
import { CommandPalette } from './CommandPalette';
import { Button, IconCircleButton } from '../ui/Primitives';
import { toast } from 'sonner';

interface NavDef {
  id: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  perm: string | null;
  group: 'main' | 'more';
}

const NAV_DEFINITIONS: NavDef[] = [
  { id: 'orders', path: '/orders', icon: ClipboardList, perm: null, group: 'main' },
  { id: 'doctors', path: '/doctors', icon: Stethoscope, perm: null, group: 'main' },
  { id: 'employees', path: '/employees', icon: Users, perm: null, group: 'main' },
  { id: 'catalog', path: '/catalog', icon: BookOpen, perm: PERMISSIONS.CATALOG_VIEW, group: 'main' },
  { id: 'personalization', path: '/personalization', icon: Palette, perm: null, group: 'main' },
  // Secondary / advanced tools tucked inside collapsible group
  { id: 'documents', path: '/documents', icon: FileText, perm: PERMISSIONS.DOCUMENTS_PRINT, group: 'more' },
  { id: 'audit', path: '/audit', icon: ShieldCheck, perm: PERMISSIONS.AUDIT_VIEW, group: 'more' },
  { id: 'settings', path: '/settings', icon: Settings, perm: null, group: 'more' },
];

export const AppShell: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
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
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [sidebarMoreExpanded, setSidebarMoreExpanded] = useState(() =>
    ['/formulas', '/documents', '/audit', '/settings'].some((p) =>
      location.pathname.startsWith(p),
    ),
  );

  // Full-focus mode on the single-page order editor on mobile so bottom bar doesn't clutter creation
  const isOrderEditorRoute =
    location.pathname === '/orders/new' || /^\/orders\/[^/]+\/edit$/.test(location.pathname);

  const layout = preferences.interfaceLayout;
  const useDock = layout === 'workspace' || layout === 'navigation-bar';
  const hiddenBlocks = new Set(preferences.hiddenBlocks || []);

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

  useEffect(() => {
    if (
      ['/formulas', '/documents', '/audit', '/settings'].some((p) =>
        location.pathname.startsWith(p),
      )
    ) {
      setSidebarMoreExpanded(true);
    }
  }, [location.pathname]);

  const orderedNav = (() => {
    const cfgMap = new Map((preferences.sidebarItems || []).map((s) => [s.id, s]));
    return NAV_DEFINITIONS.filter((item) => {
      if (item.perm && !can(item.perm)) return false;
      const cfg = cfgMap.get(item.id);
      if (cfg && !cfg.visible && item.id !== 'settings' && item.id !== 'personalization') {
        return false;
      }
      return true;
    }).sort((a, b) => {
      const oa = cfgMap.get(a.id)?.order ?? 99;
      const ob = cfgMap.get(b.id)?.order ?? 99;
      return oa - ob;
    });
  })();

  const mainNav = orderedNav.filter((i) => i.group === 'main');
  const secondaryNav = orderedNav.filter((i) => i.group === 'more');

  const toggleSidebar = () => {
    const next = { ...preferences, sidebarCollapsed: !preferences.sidebarCollapsed };
    setPreferences(next);
    apiRequest('/settings/preferences', {
      method: 'PATCH',
      body: { sidebarCollapsed: next.sidebarCollapsed },
    }).catch(() => {});
  };

  const toggleTheme = () => {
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

  // Detect if user picked a dark custom sidebar color (even in light theme)
  const sidebarIsDark =
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute('data-sidebar-dark') === 'true';

  const navLinkClass = (isActive: boolean) =>
    cn(
      'flex items-center gap-3 px-3.5 py-2.5 radius-control text-sm font-medium transition-all duration-150',
      isActive
        ? sidebarIsDark
          ? 'bg-white/15 text-white font-semibold'
          : 'primary-soft-bg primary-text dark:bg-white/10 dark:text-white font-semibold'
        : sidebarIsDark
          ? 'text-slate-300 hover:bg-white/8 hover:text-white'
          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/85 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100',
      collapsed && 'justify-center px-0',
    );

  return (
    <div data-layout={layout} className="min-h-screen flex app-canvas text-slate-900 dark:text-slate-100">
      {/* Desktop Floating Liquid Glass Sidebar */}
      {layout === 'workspace' && (
      <aside
        className={cn(
          'hidden lg:flex flex-col shrink-0 border transition-all duration-200 sticky top-3 ml-3 my-3 h-[calc(100vh-24px)] rounded-[26px] z-30 surface-sidebar overflow-hidden',
          sidebarIsDark ? 'border-white/12 text-white' : 'border-white/75 dark:border-white/10',
          collapsed ? 'w-[78px]' : 'w-[258px]',
        )}
      >
        {/* Brand */}
        <div
          className={cn(
            'h-16 px-4 flex items-center justify-between border-b',
            sidebarIsDark ? 'border-white/10' : 'border-slate-100 dark:border-slate-800/80',
          )}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9.5 h-9.5 rounded-2xl primary-bg flex items-center justify-center font-display font-extrabold text-sm shadow-sm shrink-0">
              DA
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div
                  className={cn(
                    'font-display font-extrabold text-sm tracking-tight truncate',
                    sidebarIsDark ? 'text-white' : 'text-slate-900 dark:text-white',
                  )}
                >
                  D.A. <span className="accent-text">Lab</span>
                </div>
                <div
                  className={cn(
                    'text-[11px] truncate',
                    sidebarIsDark ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400',
                  )}
                >
                  {activeLaboratory?.name}
                </div>
              </div>
            )}
          </div>
          <button
            onClick={toggleSidebar}
            title="Згорнути панель"
            className={cn(
              'p-1.5 rounded-full cursor-pointer transition',
              sidebarIsDark
                ? 'text-slate-400 hover:text-white hover:bg-white/10'
                : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800',
            )}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* 1-Click Primary Action: New Order */}
        {can(PERMISSIONS.ORDERS_CREATE) && (
          <div className="px-3 pt-3.5 pb-1">
            <button
              onClick={() => navigate('/orders/new')}
              className={cn(
                'w-full h-10.5 btn-primary-themed rounded-full font-semibold text-sm flex items-center justify-center gap-2 shadow-sm hover:shadow-md transition cursor-pointer active:scale-[0.98]',
                collapsed && 'w-11 h-11 mx-auto px-0',
              )}
              title={t('app.newOrder')}
            >
              <Plus className="w-4.5 h-4.5" />
              {!collapsed && <span>{t('app.newOrder')}</span>}
            </button>
          </div>
        )}

        {/* Multi-Lab Switcher */}
        {!collapsed && laboratories.length > 1 && (
          <div className="px-3 pt-2.5">
            <div
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 radius-control border',
                sidebarIsDark
                  ? 'bg-white/8 border-white/10'
                  : 'bg-slate-100/70 dark:bg-slate-900 border-slate-200/70 dark:border-slate-800',
              )}
            >
              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                value={activeLaboratory?.id || ''}
                onChange={(e) => handleSwitchLab(e.target.value)}
                className={cn(
                  'flex-1 bg-transparent text-xs font-medium focus:outline-none truncate',
                  sidebarIsDark ? 'text-white' : 'text-slate-700 dark:text-slate-200',
                )}
              >
                {laboratories.map((l) => (
                  <option key={l.id} value={l.id} className="text-slate-900 bg-white dark:bg-slate-900 dark:text-white">
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Main Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {mainNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.id}
                to={item.path}
                end={item.path === '/'}
                title={collapsed ? t(`nav.${item.id}`) : undefined}
                className={({ isActive }) => navLinkClass(isActive)}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                {!collapsed && <span className="truncate">{t(`nav.${item.id}`)}</span>}
              </NavLink>
            );
          })}

          {/* Collapsible Advanced Tools Group */}
          {secondaryNav.length > 0 && !hiddenBlocks.has('sidebar_more_tools') && (
            <div className="pt-3 mt-2 border-t border-slate-200/50 dark:border-slate-800/80">
              {!collapsed ? (
                <button
                  type="button"
                  onClick={() => setSidebarMoreExpanded((v) => !v)}
                  className={cn(
                    'w-full flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer transition',
                    sidebarIsDark
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300',
                  )}
                >
                  <span>{t('nav.moreTools')}</span>
                  <ChevronDown
                    className={cn(
                      'w-3.5 h-3.5 transition-transform duration-200',
                      sidebarMoreExpanded && 'rotate-180',
                    )}
                  />
                </button>
              ) : null}

              {(sidebarMoreExpanded || collapsed) && (
                <div className="space-y-0.5 mt-1">
                  {secondaryNav.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.id}
                        to={item.path}
                        title={collapsed ? t(`nav.${item.id}`) : undefined}
                        className={({ isActive }) => navLinkClass(isActive)}
                      >
                        <Icon className="w-[17px] h-[17px] shrink-0" />
                        {!collapsed && <span className="truncate">{t(`nav.${item.id}`)}</span>}
                      </NavLink>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </nav>

        {/* User Profile Footer */}
        <div
          className={cn(
            'p-3 border-t',
            sidebarIsDark ? 'border-white/10' : 'border-slate-100 dark:border-slate-800/80',
          )}
        >
          <div
            className={cn(
              'flex items-center gap-2.5 p-2 radius-control',
              sidebarIsDark ? 'bg-white/8' : 'bg-slate-100/75 dark:bg-slate-900/90',
              collapsed && 'justify-center p-1.5',
            )}
          >
            <div className="w-8.5 h-8.5 rounded-full primary-bg flex items-center justify-center text-xs font-bold shrink-0">
              {user?.fullName?.slice(0, 2).toUpperCase() || 'DA'}
            </div>
            {!collapsed && (
              <div className="flex-1 min-w-0">
                <div
                  className={cn(
                    'text-xs font-semibold truncate',
                    sidebarIsDark ? 'text-white' : 'text-slate-900 dark:text-white',
                  )}
                >
                  {user?.fullName}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {activeMembership?.roleName}
                </div>
              </div>
            )}
            {!collapsed && (
              <button
                onClick={handleLogout}
                title={t('app.logout')}
                className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </aside>
      )}

      {layout === 'messenger' && (
        <aside className="messenger-navigation hidden lg:flex sticky top-0 h-screen w-[16.5rem] shrink-0 flex-col border-r border-slate-200 dark:border-white/10">
          <button
            type="button"
            className="flex items-center gap-3 px-4 h-16 shrink-0 text-left border-b border-slate-200 dark:border-white/10 hover:bg-[var(--accent-soft)] cursor-pointer"
            onClick={() => setProfileSheetOpen(true)}
          >
            <span className="w-9 h-9 rounded-full primary-bg grid place-items-center text-xs font-bold shrink-0">DA</span>
            <span className="truncate font-bold text-sm">{activeLaboratory?.name || 'D.A. Lab'}</span>
          </button>
          <nav aria-label="Розділи" className="overflow-y-auto flex-1">
            {orderedNav.map(({ id, path, icon: Icon }) => (
              <NavLink key={id} to={path} className={({ isActive }) => cn(
                'flex items-center gap-3 px-4 min-h-13 border-b border-slate-200/70 dark:border-white/10 font-semibold text-sm',
                isActive ? 'accent-soft-bg accent-text' : 'hover:bg-[var(--accent-soft)]',
              )}>
                <span className="w-9 h-9 rounded-full accent-soft-bg accent-text grid place-items-center shrink-0">
                  <Icon className="w-4.5 h-4.5" />
                </span>
                {t(`nav.${id}`)}
              </NavLink>
            ))}
          </nav>
          {can(PERMISSIONS.ORDERS_CREATE) && (
            <div className="p-4 border-t border-slate-200 dark:border-white/10">
              <Button className="w-full" pill onClick={() => navigate('/orders/new')}>
                <Plus className="w-4 h-4" /> {t('app.newOrder')}
              </Button>
            </div>
          )}
        </aside>
      )}

      {/* Main Column (extra bottom padding for floating Telegram Liquid Glass Dock) */}
      <div className={cn('flex-1 flex flex-col min-w-0', useDock && !isOrderEditorRoute && 'pb-28')}>
        {/* Floating Liquid Glass Top Bar */}
        <header
          className={cn(
            'shell-header h-15 sticky top-2.5 z-20 mx-3 sm:mx-6 mt-2.5 px-3.5 sm:px-5 rounded-full flex items-center justify-between gap-3 liquid-glass-header',
            isOrderEditorRoute && 'hidden lg:flex',
          )}
        >
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            {/* Mobile Brand Pill */}
            <div className={cn("flex items-center gap-2 shrink-0", layout === 'workspace' && 'lg:hidden')}>
              <div className="w-8.5 h-8.5 rounded-full primary-bg flex items-center justify-center font-display font-extrabold text-xs shadow-sm">
                DA
              </div>
              <span className="font-display font-extrabold text-sm tracking-tight text-slate-900 dark:text-white truncate max-w-[140px]">
                {activeLaboratory?.name?.split('—')[0]?.trim() || 'D.A. Lab'}
              </span>
            </div>

            {/* Clean Pill Search Bar */}
            {!hiddenBlocks.has('top_search') && (
              <button
                onClick={() => setPaletteOpen(true)}
                className="hidden sm:flex items-center gap-2.5 w-full max-w-md h-10 px-4 rounded-full surface-card border border-slate-200/70 dark:border-slate-800 text-slate-400 hover:border-slate-300 dark:hover:border-slate-700 text-sm transition cursor-pointer"
              >
                <Search className="w-4 h-4 shrink-0" />
                <span className="truncate text-left flex-1 text-xs sm:text-sm">
                  {t('app.searchPlaceholder')}
                </span>
                <kbd className="hidden md:inline-flex px-2 py-0.5 text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 rounded-full text-slate-400">
                  Ctrl K
                </kbd>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(layout === 'minimal' || layout === 'messenger') && !isOrderEditorRoute && (
              <IconCircleButton
                size="sm"
                className="lg:hidden"
                onClick={() => setProfileSheetOpen(true)}
                title="Розділи"
                aria-label="Розділи"
              >
                <MoreHorizontal className="w-4 h-4" />
              </IconCircleButton>
            )}
            {/* Mobile Quick Search Circle */}
            {!hiddenBlocks.has('top_search') && (
              <IconCircleButton
                size="sm"
                className="sm:hidden"
                onClick={() => setPaletteOpen(true)}
                title="Пошук"
              >
                <Search className="w-4 h-4" />
              </IconCircleButton>
            )}

            {/* Offline Warning Pill (only shown prominently when offline or sync pending; online indicator tucked in menu or optional) */}
            {(!isOnline || !hiddenBlocks.has('sync_status')) && (
              <div
                className={cn(
                  'hidden xl:flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold',
                  isOnline
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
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
            )}

            {/* Theme Quick Toggle */}
            <IconCircleButton size="sm" onClick={toggleTheme} title="Змінити тему">
              {preferences.theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </IconCircleButton>

            {/* Notifications Bell */}
            <div className="relative">
              <IconCircleButton
                size="sm"
                onClick={() => setNotifOpen((v) => !v)}
                title="Сповіщення"
                className="relative"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </IconCircleButton>

              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 surface-card border border-slate-200 dark:border-slate-800 shadow-2xl z-40 overflow-hidden animate-fadeIn">
                    <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <span className="font-bold text-sm">Сповіщення ({unreadCount})</span>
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
                              !n.isRead && 'accent-soft-bg',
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

            {/* Compact More Dropdown (Language, Personalization, Settings) */}
            <div className="relative">
              <IconCircleButton
                size="sm"
                onClick={() => setMoreMenuOpen((v) => !v)}
                title="Додатково"
              >
                <MoreHorizontal className="w-4 h-4" />
              </IconCircleButton>

              {moreMenuOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setMoreMenuOpen(false)} />
                  <div className="absolute right-0 mt-2 w-60 surface-card border border-slate-200 dark:border-slate-800 shadow-2xl z-40 p-2 space-y-1 animate-fadeIn">
                    <div className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Мова інтерфейсу
                    </div>
                    <div className="grid grid-cols-3 gap-1 px-1 pb-1.5">
                      {(['uk', 'ru', 'en'] as const).map((lng) => (
                        <button
                          key={lng}
                          onClick={() => changeLanguage(lng)}
                          className={cn(
                            'py-1.5 rounded-full text-xs font-bold transition cursor-pointer',
                            i18n.language === lng
                              ? 'primary-bg'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
                          )}
                        >
                          {lng === 'uk' ? 'UA' : lng.toUpperCase()}
                        </button>
                      ))}
                    </div>
                    <div className="border-t border-slate-100 dark:border-slate-800 pt-1">
                      <button
                        onClick={() => {
                          setMoreMenuOpen(false);
                          navigate('/personalization');
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Palette className="w-4 h-4 accent-text" />
                        Персоналізація теми
                      </button>
                      <button
                        onClick={() => {
                          setMoreMenuOpen(false);
                          navigate('/settings');
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Settings className="w-4 h-4 text-slate-500" />
                        Налаштування
                      </button>
                      <button
                        onClick={() => {
                          setMoreMenuOpen(false);
                          handleLogout();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        {t('app.logout')}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {layout === 'minimal' && !isOrderEditorRoute && (
          <nav aria-label="Розділи" className="minimal-navigation hidden lg:flex items-center gap-1 px-5 py-2 border-b border-slate-200 dark:border-white/10 overflow-x-auto">
            {orderedNav.map(({ id, path }) => (
              <NavLink key={id} to={path} className={({ isActive }) => cn(
                'px-2.5 py-2 rounded-md whitespace-nowrap text-xs font-semibold',
                isActive ? 'accent-soft-bg accent-text' : 'hover:bg-[var(--accent-soft)]',
              )}>
                {t(`nav.${id}`)}
              </NavLink>
            ))}
            {can(PERMISSIONS.ORDERS_CREATE) && (
              <Button className="ml-auto shrink-0" size="sm" onClick={() => navigate('/orders/new')}>
                <Plus className="w-4 h-4" /> {t('app.newOrder')}
              </Button>
            )}
          </nav>
        )}

        {/* Main Page Content */}
        <main
          className={cn(
            'flex-1 w-full mx-auto',
            isOrderEditorRoute ? 'p-3 sm:p-5 max-w-[1480px]' : 'px-3.5 sm:px-6 pb-6 pt-2 max-w-[1600px]',
          )}
        >
          <Outlet />
        </main>
      </div>

      {/* Telegram Liquid Glass Floating Pill Dock (Photo 2 — visible on Mobile, Tablet & Desktop!) */}
      {useDock && !isOrderEditorRoute && (
        <nav
          className={cn(
            'fixed bottom-3.5 inset-x-3 z-30 flex justify-center pointer-events-none transition-all duration-200',
            layout === 'workspace' && (collapsed ? 'lg:left-[102px]' : 'lg:left-[282px]'),
          )}
        >
          <div className="shell-dock pointer-events-auto w-full max-w-[460px] h-[68px] px-2 rounded-full liquid-glass-dock flex items-center justify-around gap-1">
            <NavLink
              to="/orders"
              className={({ isActive }) =>
                cn(
                  'relative flex flex-col items-center justify-center gap-0.5 flex-1 h-[54px] px-2 rounded-full text-[10px] font-semibold transition-all duration-200',
                  isActive
                    ? 'liquid-glass-active-lens accent-text font-extrabold'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white',
                )
              }
            >
              <div className="relative">
                <ClipboardList className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-extrabold flex items-center justify-center shadow-sm">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </div>
              <span>{t('nav.orders')}</span>
            </NavLink>

            {can(PERMISSIONS.ORDERS_CREATE) && (
              <button
                type="button"
                onClick={() => navigate('/orders/new')}
                className="flex flex-col items-center justify-center gap-0.5 min-w-[68px] h-[54px] px-2 rounded-full text-[10px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer active:scale-95 hover:scale-105 transition-all"
              >
                <span className="w-8 h-8 rounded-full btn-primary-themed flex items-center justify-center shadow-md">
                  <Plus className="w-4.5 h-4.5" />
                </span>
                <span>Новий</span>
              </button>
            )}

            <NavLink
              to="/doctors"
              className={({ isActive }) =>
                cn(
                  'relative flex flex-col items-center justify-center gap-0.5 flex-1 h-[54px] px-2 rounded-full text-[10px] font-semibold transition-all duration-200',
                  isActive
                    ? 'liquid-glass-active-lens accent-text font-extrabold'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white',
                )
              }
            >
              <Stethoscope className="w-5 h-5" />
              <span>{t('nav.doctors')}</span>
            </NavLink>

            <button
              type="button"
              onClick={() => setProfileSheetOpen(true)}
              className={cn(
                'relative flex flex-col items-center justify-center gap-0.5 flex-1 h-[54px] px-2 rounded-full text-[10px] font-semibold cursor-pointer transition-all duration-200',
                profileSheetOpen
                  ? 'liquid-glass-active-lens accent-text font-extrabold'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white',
              )}
            >
              <User className="w-5 h-5" />
              <span>Меню</span>
            </button>
          </div>
        </nav>
      )}

      {/* Quick All-Sections Liquid Glass Sheet */}
      {profileSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 backdrop-blur-sm animate-fadeIn p-0 sm:p-4"
          onClick={() => setProfileSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg liquid-glass-modal rounded-t-[30px] sm:rounded-[30px] shadow-2xl max-h-[86vh] flex flex-col overflow-hidden animate-slideUp"
          >
            <div className="flex justify-center pt-2.5 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>

            <div className="px-5 py-3 flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-full primary-bg flex items-center justify-center font-bold text-sm shrink-0">
                  {user?.fullName?.slice(0, 2).toUpperCase() || 'DA'}
                </div>
                <div className="min-w-0">
                  <div className="font-display font-bold text-base text-slate-900 dark:text-white truncate">
                    {user?.fullName}
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    {activeMembership?.roleName} · {activeLaboratory?.name}
                  </div>
                </div>
              </div>
              <IconCircleButton size="sm" onClick={() => setProfileSheetOpen(false)}>
                <X className="w-4 h-4" />
              </IconCircleButton>
            </div>

            <div className="flex-1 overflow-y-auto px-4 pb-6 space-y-4">
              {/* Primary Grid */}
              <div className="grid grid-cols-2 gap-2.5">
                {orderedNav.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.path === '/'
                      ? location.pathname === '/'
                      : location.pathname.startsWith(item.path);
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setProfileSheetOpen(false);
                        navigate(item.path);
                      }}
                      className={cn(
                        'flex items-center gap-2.5 p-3.5 surface-card border text-left transition cursor-pointer',
                        active
                          ? 'border-[var(--accent)] accent-text font-bold'
                          : 'border-slate-200/70 dark:border-slate-800 text-slate-800 dark:text-slate-200 font-semibold',
                      )}
                    >
                      <Icon className="w-4.5 h-4.5 shrink-0" />
                      <span className="text-xs truncate">{t(`nav.${item.id}`)}</span>
                    </button>
                  );
                })}
              </div>

              {laboratories.length > 1 && (
                <div className="surface-card p-3.5 border border-slate-200/70 dark:border-slate-800">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Активна лабораторія
                  </div>
                  <select
                    value={activeLaboratory?.id || ''}
                    onChange={(e) => {
                      handleSwitchLab(e.target.value);
                      setProfileSheetOpen(false);
                    }}
                    className="w-full h-10 px-3 radius-control text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  >
                    {laboratories.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <Button variant="outline" onClick={handleLogout} className="w-full" pill>
                <LogOut className="w-4 h-4" /> {t('app.logout')}
              </Button>
            </div>
          </div>
        </div>
      )}

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
};
