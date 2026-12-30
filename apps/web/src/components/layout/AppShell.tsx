import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ClipboardList,
  BookOpen,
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
  LayoutGrid,
  Paintbrush,
} from 'lucide-react';
import {
  DEFAULT_BOTTOM_NAV_ITEMS,
  PERMISSIONS,
  type BottomNavItemConfig,
} from '@dentallab/shared';
import { useAuthStore } from '@/store/auth';
import { apiRequest } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/format';
import { CommandPalette } from './CommandPalette';
import { Button, IconCircleButton } from '../ui/Primitives';
import { LabBrandMark } from './LabBrandMark';
import { getNavIcon } from './navIcons';
import { toast } from 'sonner';

interface NavDef {
  id: string;
  path: string;
  iconKey: string;
  icon: React.ComponentType<{ className?: string }>;
  perm: string | null;
  group: 'main' | 'more';
  label?: string;
  isCustom?: boolean;
}

const BUILTIN_NAV_DEFINITIONS: NavDef[] = [
  { id: 'orders', path: '/orders', iconKey: 'ClipboardList', icon: ClipboardList, perm: null, group: 'main' },
  { id: 'doctors', path: '/doctors', iconKey: 'Stethoscope', icon: Stethoscope, perm: null, group: 'main' },
  { id: 'employees', path: '/employees', iconKey: 'Users', icon: Users, perm: null, group: 'main' },
  { id: 'catalog', path: '/catalog', iconKey: 'BookOpen', icon: BookOpen, perm: PERMISSIONS.CATALOG_VIEW, group: 'main' },
  { id: 'personalization', path: '/personalization', iconKey: 'Palette', icon: Palette, perm: null, group: 'main' },
  { id: 'incoming-orders', path: '/orders/incoming', iconKey: 'ClipboardList', icon: ClipboardList, perm: PERMISSIONS.ORDERS_VIEW_ALL, group: 'main' },
  { id: 'tooth-colors', path: '/tooth-colors', iconKey: 'Paintbrush', icon: Paintbrush, perm: null, group: 'more' },
  { id: 'documents', path: '/documents', iconKey: 'FileText', icon: FileText, perm: PERMISSIONS.DOCUMENTS_PRINT, group: 'more' },
  { id: 'audit', path: '/audit', iconKey: 'ShieldCheck', icon: ShieldCheck, perm: PERMISSIONS.AUDIT_VIEW, group: 'more' },
  { id: 'settings', path: '/settings', iconKey: 'Settings', icon: Settings, perm: null, group: 'more' },
];

const BUILTIN_NAV_MAP = new Map(BUILTIN_NAV_DEFINITIONS.map((n) => [n.id, n]));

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
    ['/tooth-colors', '/formulas', '/documents', '/audit', '/settings'].some((p) =>
      location.pathname.startsWith(p),
    ),
  );

  const isOrderEditorRoute =
    location.pathname === '/orders/new' || /^\/orders\/[^/]+\/edit$/.test(location.pathname);

  const layout = preferences.interfaceLayout;
  const isFocusShell = layout === 'navigation-bar';
  const isHubShell = layout === 'minimal';
  const isStreamShell = layout === 'messenger';
  const isWorkspaceShell = layout === 'workspace';
  const hiddenBlocks = new Set(preferences.hiddenBlocks || []);

  const isDoctor = activeMembership?.roleCode === 'DOCTOR';
  const canViewIncoming = can(PERMISSIONS.ORDERS_VIEW_ALL);

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiRequest('/notifications'),
    refetchInterval: 30000,
  });

  const { data: incomingCountData } = useQuery({
    queryKey: ['incoming-orders-count'],
    queryFn: () => apiRequest('/orders/incoming/count'),
    enabled: canViewIncoming,
    refetchInterval: 20000,
  });
  const incomingPendingCount = incomingCountData?.pendingCount || 0;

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
      ['/tooth-colors', '/formulas', '/documents', '/audit', '/settings'].some((p) =>
        location.pathname.startsWith(p),
      )
    ) {
      setSidebarMoreExpanded(true);
    }
  }, [location.pathname]);

  const orderedNav = useMemo<NavDef[]>(() => {
    const cfgList = preferences.sidebarItems || [];
    const cfgMap = new Map(cfgList.map((s) => [s.id, s]));

    const builtIns: NavDef[] = BUILTIN_NAV_DEFINITIONS.filter((item) => {
      if (item.id === 'employees' && isDoctor) return false;
      if (item.perm && !can(item.perm)) return false;
      const cfg = cfgMap.get(item.id);
      if (cfg && !cfg.visible) return false;
      return true;
    }).map((item) => {
      const cfg = cfgMap.get(item.id);
      return {
        ...item,
        label: cfg?.label || t(`nav.${item.id}`),
        icon: cfg?.icon ? getNavIcon(cfg.icon) : item.icon,
        group: item.id === 'incoming-orders' ? 'main' : cfg?.group || item.group,
      };
    });

    const customs: NavDef[] = cfgList
      .filter((cfg) => cfg.isCustom && cfg.visible)
      .map((cfg) => ({
        id: cfg.id,
        path: cfg.path || `/custom/${cfg.id}`,
        iconKey: cfg.icon || 'Star',
        icon: getNavIcon(cfg.icon),
        perm: null,
        group: cfg.group || 'main',
        label: cfg.label || 'Розділ',
        isCustom: true,
      }));

    return [...builtIns, ...customs].sort((a, b) => {
      const oa = cfgMap.get(a.id)?.order ?? 99;
      const ob = cfgMap.get(b.id)?.order ?? 99;
      return oa - ob;
    });
  }, [preferences.sidebarItems, can, t, isDoctor]);

  const orderedBottomNav = useMemo<Array<BottomNavItemConfig & { resolvedLabel: string; IconComp: React.ComponentType<{ className?: string }> }>>(() => {
    const list =
      preferences.bottomNavItems && preferences.bottomNavItems.length > 0
        ? preferences.bottomNavItems
        : DEFAULT_BOTTOM_NAV_ITEMS;
    const sidebarMap = new Map((preferences.sidebarItems || []).map((s) => [s.id, s]));

    return list
      .filter((item) => item.visible)
      .filter((item) => {
        if ((item.id === 'employees' || item.path === '/employees') && isDoctor) return false;
        if (item.id === 'new_order' || item.path === '/orders/new') {
          return can(PERMISSIONS.ORDERS_CREATE);
        }
        const builtin = BUILTIN_NAV_MAP.get(item.id);
        if (builtin?.perm && !can(builtin.perm)) return false;
        return true;
      })
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((item) => {
        const builtin = BUILTIN_NAV_MAP.get(item.id);
        const sCfg = sidebarMap.get(item.id);
        const resolvedLabel =
          item.label ||
          sCfg?.label ||
          (item.id === 'new_order'
            ? 'Новий'
            : item.id === 'menu'
              ? 'Меню'
              : builtin
                ? t(`nav.${item.id}`)
                : 'Розділ');
        const IconComp = item.icon
          ? getNavIcon(item.icon)
          : item.id === 'new_order'
            ? Plus
            : item.id === 'menu'
              ? LayoutGrid
              : builtin?.icon || getNavIcon(sCfg?.icon);
        return {
          ...item,
          path: item.path || builtin?.path || sCfg?.path || `/custom/${item.id}`,
          resolvedLabel,
          IconComp,
        };
      });
  }, [preferences.bottomNavItems, preferences.sidebarItems, can, t, isDoctor]);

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

  // Resolve "system" to the real mode so the toggle always flips what the user sees.
  const isDarkNow =
    preferences.theme === 'dark' ||
    (preferences.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const toggleTheme = () => {
    const nextTheme = isDarkNow ? 'light' : 'dark';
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
    queryClient.clear();
    logout();
    navigate('/login');
  };

  const markAllRead = async () => {
    await apiRequest('/notifications/read-all', { method: 'PATCH' });
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const handleNavClick = (path: string) => {
    if (path === '#menu') {
      setProfileSheetOpen(true);
      return;
    }
    if (/^https?:\/\//i.test(path)) {
      window.open(path, '_blank', 'noopener,noreferrer');
      return;
    }
    navigate(path);
  };

  const collapsed = preferences.sidebarCollapsed;
  const unreadCount = notifData?.unreadCount || 0;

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

  const renderNavLink = (item: NavDef, iconClass = 'w-[18px] h-[18px] shrink-0') => {
    const Icon = item.icon;
    const label = item.label || t(`nav.${item.id}`);
    const badgeCount = item.id === 'incoming-orders' ? incomingPendingCount : 0;
    if (/^https?:\/\//i.test(item.path)) {
      return (
        <a
          key={item.id}
          href={item.path}
          target="_blank"
          rel="noopener noreferrer"
          title={collapsed ? label : undefined}
          className={navLinkClass(false)}
        >
          <Icon className={iconClass} />
          {!collapsed && <span className="truncate">{label}</span>}
        </a>
      );
    }
    return (
      <NavLink
        key={item.id}
        to={item.path}
        end={item.path === '/' || item.path === '/orders'}
        title={collapsed ? label : undefined}
        className={({ isActive }) => cn(navLinkClass(isActive), 'relative')}
      >
        <Icon className={iconClass} />
        {!collapsed && <span className="truncate flex-1">{label}</span>}
        {badgeCount > 0 && (
          <span
            className={cn(
              'min-w-[22px] h-[22px] px-1.5 rounded-full primary-bg text-[11px] font-extrabold inline-flex items-center justify-center tabular-nums shrink-0 shadow-xs',
              collapsed && 'absolute top-1 right-1 min-w-[16px] h-[16px] text-[9px] px-1',
            )}
          >
            {badgeCount > 99 ? '99+' : badgeCount}
          </span>
        )}
      </NavLink>
    );
  };

  const notificationsPopover = (
    <div className="relative">
      <IconCircleButton
        size="sm"
        onClick={() => setNotifOpen((v) => !v)}
        title="Сповіщення"
        className={cn(
          'relative',
          isFocusShell && 'w-auto px-3.5 gap-2 rounded-full bg-white/95 dark:bg-slate-900 shadow-sm',
        )}
      >
        {isFocusShell && <span className="text-xs font-bold">Сповіщення</span>}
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
          <div className="absolute -right-10 sm:right-0 mt-2 w-[min(20rem,calc(100vw-1.5rem))] sm:w-96 surface-card border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 shadow-2xl z-40 overflow-hidden animate-menuPop">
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
  );

  const moreDropdown = (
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
          <div className="absolute right-0 mt-2 w-60 surface-card border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 shadow-2xl z-40 p-2 space-y-1 animate-menuPop">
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
                  navigate('/tooth-colors');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Paintbrush className="w-4 h-4 accent-text" />
                Кольори зубів
              </button>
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
  );

  const showBottomDock = !isOrderEditorRoute && orderedBottomNav.length > 0 && (!isStreamShell || true);

  return (
    <div
      data-layout={layout}
      className={cn(
        'min-h-screen flex app-canvas text-slate-900 dark:text-slate-100',
        isFocusShell && 'bg-[var(--focus-canvas)]',
      )}
    >
      {/* ================================================================= */}
      {/* SHELL 1: WORKSPACE — Floating Liquid Glass Sidebar                */}
      {/* ================================================================= */}
      {isWorkspaceShell && (
        <aside
          className={cn(
            'hidden lg:flex flex-col shrink-0 border transition-all duration-200 sticky top-3 ml-3 my-3 h-[calc(100vh-24px)] rounded-[26px] z-30 surface-sidebar overflow-hidden',
            sidebarIsDark ? 'border-white/12 text-white' : 'border-white/75 dark:border-white/10',
            collapsed ? 'w-[78px]' : 'w-[258px]',
          )}
        >
          <div
            className={cn(
              'h-16 px-4 flex items-center justify-between border-b',
              sidebarIsDark ? 'border-white/10' : 'border-slate-100 dark:border-slate-800/80',
            )}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <LabBrandMark size="md" shape="rounded" />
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
                  <div className="text-[11px] truncate text-slate-400">
                    {activeLaboratory?.name}
                  </div>
                </div>
              )}
            </div>
            <button
              onClick={toggleSidebar}
              title="Згорнути панель"
              className="p-1.5 rounded-full cursor-pointer transition text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>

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

          {!collapsed && laboratories.length > 1 && (
            <div className="px-3 pt-2.5">
              <div className="flex items-center gap-1.5 px-3 py-1.5 radius-control border bg-slate-100/70 dark:bg-slate-900 border-slate-200/70 dark:border-slate-800">
                <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  value={activeLaboratory?.id || ''}
                  onChange={(e) => handleSwitchLab(e.target.value)}
                  className="flex-1 bg-transparent text-xs font-medium focus:outline-none truncate"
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

          <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
            {mainNav.map((item) => renderNavLink(item))}

            {secondaryNav.length > 0 && !hiddenBlocks.has('sidebar_more_tools') && (
              <div className="pt-3 mt-2 border-t border-slate-200/50 dark:border-slate-800/80">
                {!collapsed && (
                  <button
                    type="button"
                    onClick={() => setSidebarMoreExpanded((v) => !v)}
                    className="w-full flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer transition"
                  >
                    <span>{t('nav.moreTools')}</span>
                    <ChevronDown
                      className={cn(
                        'w-3.5 h-3.5 transition-transform duration-200',
                        sidebarMoreExpanded && 'rotate-180',
                      )}
                    />
                  </button>
                )}

                {(sidebarMoreExpanded || collapsed) && (
                  <div className="space-y-0.5 mt-1 animate-fadeIn">
                    {secondaryNav.map((item) => renderNavLink(item, 'w-[17px] h-[17px] shrink-0'))}
                  </div>
                )}
              </div>
            )}
          </nav>

          <div className="p-3 border-t border-slate-100 dark:border-slate-800/80">
            <div
              className={cn(
                'flex items-center gap-2.5 p-2 radius-control bg-slate-100/75 dark:bg-slate-900/90',
                collapsed && 'justify-center p-1.5',
              )}
            >
              <div className="w-8.5 h-8.5 rounded-full primary-bg flex items-center justify-center text-xs font-bold shrink-0">
                {user?.fullName?.slice(0, 2).toUpperCase() || 'DA'}
              </div>
              {!collapsed && (
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold truncate">{user?.fullName}</div>
                  <div className="text-[11px] text-slate-400 truncate">{activeMembership?.roleName}</div>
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

      {/* ================================================================= */}
      {/* SHELL 2: STREAM PRO (messenger) — Slim Icon Rail                  */}
      {/* ================================================================= */}
      {isStreamShell && (
        <aside className="messenger-navigation hidden lg:flex sticky top-0 h-screen w-[84px] shrink-0 flex-col items-center py-3 border-r border-slate-200/80 dark:border-white/10 z-30">
          <button
            type="button"
            className="cursor-pointer mb-3 flex items-center justify-center rounded-2xl focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            onClick={() => setProfileSheetOpen(true)}
            title={activeLaboratory?.name || 'D.A. Lab'}
          >
            <LabBrandMark size="lg" shape="rounded" />
          </button>

          {can(PERMISSIONS.ORDERS_CREATE) && (
            <button
              type="button"
              onClick={() => navigate('/orders/new')}
              title={t('app.newOrder')}
              className="w-11 h-11 rounded-2xl accent-bg flex items-center justify-center shadow-sm hover:scale-105 transition cursor-pointer mb-3"
            >
              <Plus className="w-5 h-5" />
            </button>
          )}

          <nav aria-label="Розділи" className="flex-1 overflow-y-auto w-full px-2 space-y-1.5 flex flex-col items-center">
            {orderedNav.map(({ id, path, icon: Icon, label }) => {
              const titleText = label || t(`nav.${id}`);
              if (/^https?:\/\//i.test(path)) {
                return (
                  <a
                    key={id}
                    href={path}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={titleText}
                    className="w-12 h-11 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 transition"
                  >
                    <Icon className="w-4.5 h-4.5" />
                    <span className="stream-nav-label">{titleText}</span>
                  </a>
                );
              }
              return (
                <NavLink
                  key={id}
                  to={path}
                  title={titleText}
                  className={({ isActive }) =>
                    cn(
                      'relative w-[4.25rem] py-1.5 px-0.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-all',
                      isActive
                        ? 'accent-soft-bg accent-text font-bold'
                        : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10',
                    )
                  }
                >
                  <Icon className="w-4.5 h-4.5" />
                  <span className="stream-nav-label">{titleText}</span>
                  {id === 'incoming-orders' && incomingPendingCount > 0 && (
                    <span className="absolute top-0.5 right-1 min-w-[16px] h-[16px] px-1 rounded-full primary-bg text-[9px] font-extrabold flex items-center justify-center tabular-nums">
                      {incomingPendingCount > 99 ? '99+' : incomingPendingCount}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setProfileSheetOpen(true)}
            title={user?.fullName || 'Профіль'}
            className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-bold cursor-pointer mt-2"
          >
            {user?.fullName?.slice(0, 2).toUpperCase() || 'DA'}
          </button>
        </aside>
      )}

      {/* ================================================================= */}
      {/* MAIN COLUMN                                                       */}
      {/* ================================================================= */}
      <div className={cn('flex-1 flex flex-col min-w-0', showBottomDock && 'pb-28')}>
        {/* TOP HEADER — distinct per shell! */}
        {isFocusShell ? (
          /* SHELL 3 (navigation-bar / Фокус — Screenshot #2): Ultra-clean floating pills only! */
          <header
            className={cn(
              'max-w-5xl w-full mx-auto px-4 sm:px-6 pt-4 pb-1 flex items-center justify-between gap-3',
              isOrderEditorRoute && 'hidden lg:flex',
            )}
          >
            <button
              type="button"
              onClick={() => navigate('/orders')}
              className="flex items-center gap-2 text-left cursor-pointer group min-w-0"
            >
              <LabBrandMark size="sm" shape="rounded" onlyCustom />
              <span className="font-display font-extrabold text-base tracking-tight text-slate-900 dark:text-white truncate">
                {activeLaboratory?.name?.split('—')[0]?.trim() || 'D.A. Lab'}
              </span>
            </button>
            <div className="flex items-center gap-2">
              {!hiddenBlocks.has('top_search') && (
                <IconCircleButton size="sm" onClick={() => setPaletteOpen(true)} title="Пошук">
                  <Search className="w-4 h-4" />
                </IconCircleButton>
              )}
              {notificationsPopover}
              <IconCircleButton size="sm" onClick={toggleTheme} title="Змінити тему">
                {isDarkNow ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
              </IconCircleButton>
              {moreDropdown}
            </div>
          </header>
        ) : isHubShell ? (
          /* SHELL 4 (minimal / Хаб — Screenshot #1): Search-bar + Avatar + Circular Quick-Action Grid */
          <div className={cn('w-full max-w-6xl mx-auto px-3.5 sm:px-6 pt-3 space-y-3', isOrderEditorRoute && 'hidden lg:block')}>
            <header className="hub-header flex items-center gap-2.5">
              {!hiddenBlocks.has('top_search') ? (
                <button
                  type="button"
                  onClick={() => setPaletteOpen(true)}
                  className="flex-1 h-11 px-4 rounded-full surface-card border border-slate-200/80 dark:border-white/12 flex items-center gap-2.5 text-slate-400 hover:border-[var(--accent)] transition cursor-pointer"
                >
                  <Search className="w-4 h-4 shrink-0" />
                  <span className="text-xs sm:text-sm truncate flex-1 text-left">
                    {t('app.searchPlaceholder')}
                  </span>
                </button>
              ) : (
                <div className="flex-1 flex items-center gap-2 font-display font-extrabold text-base min-w-0">
                  <LabBrandMark size="sm" shape="rounded" onlyCustom />
                  <span className="truncate">
                    {activeLaboratory?.name?.split('—')[0]?.trim() || 'D.A. Lab'}
                  </span>
                </div>
              )}
              {notificationsPopover}
              <IconCircleButton size="sm" onClick={toggleTheme} title="Тема">
                {isDarkNow ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
              </IconCircleButton>
              <button
                type="button"
                onClick={() => setProfileSheetOpen(true)}
                className="w-10 h-10 rounded-full primary-bg flex items-center justify-center font-bold text-xs shadow-sm cursor-pointer shrink-0"
                title="Профіль та розділи"
              >
                {user?.fullName?.slice(0, 2).toUpperCase() || 'DA'}
              </button>
            </header>

            {!isOrderEditorRoute && (
              <nav aria-label="Швидкий доступ" className="grid grid-cols-4 sm:grid-cols-8 gap-2 pb-1">
                {can(PERMISSIONS.ORDERS_CREATE) && (
                  <button
                    type="button"
                    onClick={() => navigate('/orders/new')}
                    className="flex flex-col items-center gap-1.5 group cursor-pointer"
                  >
                    <span className="w-11 h-11 rounded-full btn-primary-themed flex items-center justify-center shadow-sm group-hover:scale-105 transition">
                      <Plus className="w-5 h-5" />
                    </span>
                    <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300 truncate max-w-full">
                      Новий
                    </span>
                  </button>
                )}
                {orderedNav.slice(0, 7).map((item) => {
                  const Icon = item.icon;
                  const active = location.pathname.startsWith(item.path);
                  const lbl = item.label || t(`nav.${item.id}`);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item.path)}
                      className="flex flex-col items-center gap-1.5 group cursor-pointer"
                    >
                      <span
                        className={cn(
                          'w-11 h-11 rounded-full flex items-center justify-center border transition group-hover:scale-105',
                          active
                            ? 'accent-bg border-transparent shadow-sm'
                            : 'surface-card border-slate-200/80 dark:border-white/12 text-slate-600 dark:text-slate-300',
                        )}
                      >
                        <Icon className="w-4.5 h-4.5" />
                      </span>
                      <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300 truncate max-w-full">
                        {lbl}
                      </span>
                    </button>
                  );
                })}
              </nav>
            )}
          </div>
        ) : (
          /* SHELL 1 (workspace) & SHELL 2 (messenger / Стрічка Pro) Header */
          <header
            className={cn(
              'shell-header h-15 sticky top-2.5 z-20 mx-3 sm:mx-6 mt-2.5 px-3.5 sm:px-5 rounded-full flex items-center justify-between gap-3 liquid-glass-header',
              isOrderEditorRoute && 'hidden lg:flex',
            )}
          >
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              <div className={cn('shell-brand flex items-center gap-2 min-w-0', (isWorkspaceShell || isStreamShell) && 'lg:hidden')}>
                <LabBrandMark size="sm" shape="circle" />
                <span className="font-display font-extrabold text-sm tracking-tight text-slate-900 dark:text-white truncate max-w-[140px]">
                  {activeLaboratory?.name?.split('—')[0]?.trim() || 'D.A. Lab'}
                </span>
              </div>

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
              {isStreamShell && !isOrderEditorRoute && (
                <IconCircleButton
                  size="sm"
                  className="lg:hidden"
                  onClick={() => setProfileSheetOpen(true)}
                  title="Розділи"
                  aria-label="Розділи"
                >
                  <LayoutGrid className="w-4 h-4" />
                </IconCircleButton>
              )}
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

              <IconCircleButton size="sm" onClick={toggleTheme} title="Змінити тему">
                {isDarkNow ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
              </IconCircleButton>

              {notificationsPopover}
              {moreDropdown}
            </div>
          </header>
        )}

        {/* Main Page Content with smooth section transitions */}
        <main
          className={cn(
            'shell-main flex-1 w-full mx-auto',
            isOrderEditorRoute
              ? 'p-3 sm:p-5 max-w-[1480px]'
              : isFocusShell
                ? 'px-4 sm:px-6 pb-8 pt-4'
                : 'px-3.5 sm:px-6 pb-6 pt-3 max-w-[1600px]',
          )}
        >
          <div key={location.pathname} className="animate-pageIn">
            <Outlet />
          </div>
        </main>
      </div>

      {/* ================================================================= */}
      {/* CUSTOMIZABLE BOTTOM NAVIGATION BAR (Adapts visually per Shell!)   */}
      {/* ================================================================= */}
      {showBottomDock && (
        <nav
          aria-label="Нижня панель навігації"
          className={cn(
            'fixed z-30 flex justify-center pointer-events-none transition-all duration-200',
            isHubShell
              ? 'bottom-0 inset-x-0'
              : isWorkspaceShell
                ? cn('bottom-3.5 inset-x-3', collapsed ? 'lg:left-[102px]' : 'lg:left-[282px]')
                : isStreamShell
                  ? 'bottom-3.5 inset-x-3 lg:hidden'
                  : 'bottom-4 inset-x-4',
          )}
        >
          <div
            className={cn(
              'pointer-events-auto flex items-center justify-around gap-1',
              isHubShell
                ? 'w-full hub-bottom-bar px-2 pt-1.5 pb-[calc(0.45rem+env(safe-area-inset-bottom))]'
                : isFocusShell
                  ? 'w-full max-w-[460px] focus-pill-dock p-1.5'
                  : 'shell-dock w-full max-w-[480px] h-[68px] px-2 rounded-full liquid-glass-dock',
            )}
          >
            {orderedBottomNav.map((item) => {
              const Icon = item.IconComp;
              const isActionNew = item.id === 'new_order' || item.path === '/orders/new';
              const isMenu = item.id === 'menu' || item.path === '#menu';
              const targetPath = item.path || '/orders';
              const isActive =
                isMenu
                  ? profileSheetOpen
                  : !isActionNew &&
                    !/^https?:\/\//i.test(targetPath) &&
                    (targetPath === '/'
                      ? location.pathname === '/'
                      : location.pathname.startsWith(targetPath.split('?')[0]));

              if (isActionNew) {
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(targetPath)}
                    className="flex flex-col items-center justify-center gap-0.5 min-w-[58px] h-[54px] px-2 rounded-full text-[10px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer active:scale-95 hover:scale-105 transition-all"
                  >
                    <span className="w-8.5 h-8.5 rounded-full btn-primary-themed flex items-center justify-center shadow-md">
                      <Icon className="w-4.5 h-4.5" />
                    </span>
                    <span className="truncate max-w-[64px]">{item.resolvedLabel}</span>
                  </button>
                );
              }

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(targetPath)}
                  className={cn(
                    'relative flex flex-col items-center justify-center gap-0.5 flex-1 min-w-0 h-[52px] px-1.5 rounded-full text-[10px] font-semibold cursor-pointer transition-all duration-200',
                    isActive
                      ? isFocusShell
                        ? 'bg-slate-200/80 dark:bg-white/15 text-slate-900 dark:text-white font-extrabold'
                        : isHubShell
                          ? 'accent-text font-extrabold'
                          : 'liquid-glass-active-lens accent-text font-extrabold'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white',
                  )}
                >
                  <div className="relative">
                    <Icon className="w-5 h-5" />
                    {item.id === 'orders' && unreadCount > 0 && (
                      <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-extrabold flex items-center justify-center shadow-sm">
                        {unreadCount > 9 ? '9+' : unreadCount}
                      </span>
                    )}
                  </div>
                  <span className="truncate max-w-full">{item.resolvedLabel}</span>
                </button>
              );
            })}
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
                  <div className="text-xs text-slate-500 truncate flex items-center gap-1.5">
                    <LabBrandMark size="xs" shape="rounded" onlyCustom className="w-4 h-4 p-0 rounded-sm border-0 shadow-none bg-transparent dark:bg-transparent" />
                    <span className="truncate">{activeMembership?.roleName} · {activeLaboratory?.name}</span>
                  </div>
                </div>
              </div>
              <IconCircleButton size="sm" onClick={() => setProfileSheetOpen(false)}>
                <X className="w-4 h-4" />
              </IconCircleButton>
            </div>

            <div className="flex-1 overflow-y-auto px-4 pb-6 space-y-4">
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
                        handleNavClick(item.path);
                      }}
                      className={cn(
                        'flex items-center gap-2.5 p-3.5 surface-card border text-left transition cursor-pointer',
                        active
                          ? 'border-[var(--accent)] accent-text font-bold'
                          : 'border-slate-200/70 dark:border-slate-800 text-slate-800 dark:text-slate-200 font-semibold',
                      )}
                    >
                      <Icon className="w-4.5 h-4.5 shrink-0" />
                      <span className="text-xs truncate">{item.label || t(`nav.${item.id}`)}</span>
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
