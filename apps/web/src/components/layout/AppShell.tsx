import React, { useEffect, useState } from 'react';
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
  Paintbrush,
  Search,
  Plus,
  Bell,
  Sun,
  Moon,
  LogOut,
  WifiOff,
  Building2,
  X,
  CheckCheck,
  Menu as MenuIcon,
} from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { useAuthStore } from '@/store/auth';
import { apiRequest } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/format';
import { CommandPalette } from './CommandPalette';
import { IconCircleButton } from '../ui/Primitives';
import { toast } from 'sonner';

type Icon = React.ComponentType<{ className?: string }>;

interface NavItem {
  id: string;
  path: string;
  icon: Icon;
  perm: string | null;
}

/** The whole app has five sections. Everything else lives inside Налаштування. */
const MAIN_NAV: NavItem[] = [
  { id: 'orders', path: '/orders', icon: ClipboardList, perm: null },
  { id: 'doctors', path: '/doctors', icon: Stethoscope, perm: null },
  { id: 'employees', path: '/employees', icon: Users, perm: null },
  { id: 'catalog', path: '/catalog', icon: BookOpen, perm: PERMISSIONS.CATALOG_VIEW },
  { id: 'settings', path: '/settings', icon: Settings, perm: null },
];

/** Secondary pages, shown in the mobile menu sheet and on the settings page. */
export const EXTRA_NAV: NavItem[] = [
  { id: 'personalization', path: '/personalization', icon: Palette, perm: null },
  { id: 'tooth-colors', path: '/tooth-colors', icon: Paintbrush, perm: null },
  { id: 'documents', path: '/documents', icon: FileText, perm: PERMISSIONS.DOCUMENTS_PRINT },
  { id: 'audit', path: '/audit', icon: ShieldCheck, perm: PERMISSIONS.AUDIT_VIEW },
];

const initials = (name?: string | null) =>
  (name || 'DA')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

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
  const [sheetOpen, setSheetOpen] = useState(false);

  const isOrderEditorRoute =
    location.pathname === '/orders/new' || /^\/orders\/[^/]+\/edit$/.test(location.pathname);

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiRequest('/notifications'),
    refetchInterval: 30000,
  });
  const unreadCount = notifData?.unreadCount || 0;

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

  useEffect(() => setSheetOpen(false), [location.pathname]);

  const mainNav = MAIN_NAV.filter((i) => !i.perm || can(i.perm));
  const extraNav = EXTRA_NAV.filter((i) => !i.perm || can(i.perm));
  const canCreate = can(PERMISSIONS.ORDERS_CREATE);
  const isDark = document.documentElement.classList.contains('dark');

  const toggleTheme = () => {
    const nextTheme = isDark ? 'light' : 'dark';
    setPreferences({ ...preferences, theme: nextTheme });
    apiRequest('/settings/preferences', { method: 'PATCH', body: { theme: nextTheme } }).catch(() => {});
  };

  const changeLanguage = (lng: 'uk' | 'ru' | 'en') => {
    i18n.changeLanguage(lng);
    localStorage.setItem('dentallab_lang', lng);
    apiRequest('/auth/profile', { method: 'PATCH', body: { language: lng } }).catch(() => {});
  };

  const handleSwitchLab = async (labId: string) => {
    try {
      const res = await apiRequest('/auth/switch-lab', { method: 'POST', body: { laboratoryId: labId } });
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

  const labSwitcher = laboratories.length > 1 && (
    <label className="flex items-center gap-2 px-3 h-9 radius-control border border-line bg-[var(--control-bg)]">
      <Building2 className="w-3.5 h-3.5 text-muted shrink-0" />
      <select
        value={activeLaboratory?.id || ''}
        onChange={(e) => handleSwitchLab(e.target.value)}
        className="flex-1 min-w-0 bg-transparent text-xs font-medium focus:outline-none truncate"
      >
        {laboratories.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
    </label>
  );

  const languageSwitcher = (
    <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[var(--primary-soft)]">
      {(['uk', 'ru', 'en'] as const).map((lng) => (
        <button
          key={lng}
          type="button"
          onClick={() => changeLanguage(lng)}
          className={cn(
            'h-7 rounded-full text-xs font-semibold cursor-pointer transition',
            i18n.language === lng ? 'bg-[var(--card-bg)] shadow-sm text-[var(--primary)]' : 'text-muted',
          )}
        >
          {lng === 'uk' ? 'UA' : lng.toUpperCase()}
        </button>
      ))}
    </div>
  );

  const notifications = (
    <div className="relative">
      <IconCircleButton size="sm" onClick={() => setNotifOpen((v) => !v)} title="Сповіщення" className="relative">
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[var(--danger)] text-white text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </IconCircleButton>
      {notifOpen && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setNotifOpen(false)} />
          <div className="absolute right-0 mt-2 w-[min(22rem,calc(100vw-1.5rem))] surface-card border border-line z-40 overflow-hidden animate-menuPop shadow-[var(--shadow-pop)]">
            <div className="px-4 py-3 border-b border-line flex items-center justify-between">
              <span className="font-semibold text-sm">Сповіщення</span>
              {unreadCount > 0 && (
                <button
                  onClick={markAllRead}
                  className="text-xs accent-text hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" /> Прочитати всі
                </button>
              )}
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-[var(--line)]">
              {(notifData?.items || []).length === 0 ? (
                <div className="p-6 text-center text-xs text-muted">Немає нових сповіщень</div>
              ) : (
                notifData.items.map((n: any) => (
                  <div key={n.id} className={cn('px-4 py-3 text-xs', !n.isRead && 'accent-soft-bg')}>
                    <div className="font-semibold">{n.title}</div>
                    <div className="text-muted mt-0.5">{n.body}</div>
                    <div className="text-[10px] text-muted mt-1">{formatDateTime(n.createdAt)}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );

  const offlineBadge = !isOnline && (
    <span className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-full text-xs font-semibold bg-amber-500/15 text-[var(--warn)]">
      <WifiOff className="w-3.5 h-3.5" />
      {pendingSyncCount > 0 ? t('app.syncPending', { count: pendingSyncCount }) : t('app.offline')}
    </span>
  );

  const brand = (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="w-9 h-9 rounded-[10px] accent-bg flex items-center justify-center font-display font-extrabold text-[13px] shrink-0">
        DA
      </div>
      <div className="min-w-0 leading-tight">
        <div className="font-display font-extrabold text-[15px] tracking-tight">D.A. Lab</div>
        <div className="text-[11px] text-muted truncate">{activeLaboratory?.name}</div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex app-canvas text-[var(--primary)]">
      {/* ---------- Desktop sidebar ---------- */}
      <aside className="hidden lg:flex flex-col w-[232px] shrink-0 sticky top-0 h-screen surface-sidebar border-r border-line z-30">
        <div className="h-16 px-4 flex items-center">{brand}</div>

        {canCreate && (
          <div className="px-3 pb-2">
            <button
              type="button"
              onClick={() => navigate('/orders/new')}
              className="w-full h-10 btn-primary-themed radius-btn font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition"
            >
              <Plus className="w-4 h-4" /> {t('app.newOrder')}
            </button>
          </div>
        )}

        {labSwitcher && <div className="px-3 pb-2">{labSwitcher}</div>}

        <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5" aria-label="Розділи">
          {mainNav.map(({ id, path, icon: Icon }) => (
            <NavLink key={id} to={path} className="nav-link">
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="truncate">{t(`nav.${id}`)}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-line">
          <div className="flex items-center gap-2.5 p-1.5">
            <div className="w-8 h-8 rounded-full bg-[var(--primary-soft)] flex items-center justify-center text-xs font-bold shrink-0">
              {initials(user?.fullName)}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold truncate">{user?.fullName}</div>
              <div className="text-[11px] text-muted truncate">{activeMembership?.roleName}</div>
            </div>
            <button
              onClick={handleLogout}
              title={t('app.logout')}
              className="p-1.5 rounded-full text-muted hover:text-[var(--danger)] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* ---------- Main column ---------- */}
      <div className={cn('flex-1 flex flex-col min-w-0', !isOrderEditorRoute && 'pb-20 lg:pb-0')}>
        <header
          className={cn(
            'h-14 lg:h-16 sticky top-0 z-20 px-4 lg:px-8 flex items-center justify-between gap-3 bg-[var(--app-bg)]/90 backdrop-blur border-b border-line lg:border-transparent',
            isOrderEditorRoute && 'hidden lg:flex',
          )}
        >
          <div className="lg:hidden min-w-0">{brand}</div>

          <button
            onClick={() => setPaletteOpen(true)}
            className="hidden lg:flex items-center gap-2.5 w-full max-w-md h-10 px-3.5 radius-control bg-[var(--card-bg)] border border-line text-muted hover:border-[var(--line-strong)] text-sm transition cursor-pointer"
          >
            <Search className="w-4 h-4 shrink-0" />
            <span className="truncate text-left flex-1">Пошук нарядів, лікарів, зубів…</span>
            <kbd className="px-1.5 py-0.5 text-[10px] font-semibold bg-[var(--primary-soft)] rounded">Ctrl K</kbd>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            {offlineBadge}
            <IconCircleButton size="sm" className="lg:hidden" onClick={() => setPaletteOpen(true)} title="Пошук">
              <Search className="w-4 h-4" />
            </IconCircleButton>
            <IconCircleButton size="sm" onClick={toggleTheme} title="Світла / темна тема">
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </IconCircleButton>
            {notifications}
          </div>
        </header>

        <main
          className={cn(
            'flex-1 w-full mx-auto',
            isOrderEditorRoute ? 'p-3 sm:p-5 max-w-[1480px]' : 'px-4 lg:px-8 pt-4 lg:pt-2 pb-8 max-w-[1400px]',
          )}
        >
          <div key={location.pathname} className="animate-pageIn">
            <Outlet />
          </div>
        </main>
      </div>

      {/* ---------- Mobile tab bar ---------- */}
      {!isOrderEditorRoute && (
        <nav
          aria-label="Нижня панель навігації"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--card-bg)] border-t border-line pb-[env(safe-area-inset-bottom)]"
        >
          <div className="flex items-center px-1">
            {mainNav.slice(0, 2).map(({ id, path, icon: Icon }) => (
              <NavLink key={id} to={path} className="tabbar-link">
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-full">{t(`nav.${id}`)}</span>
              </NavLink>
            ))}
            {canCreate && (
              <div className="flex-1 flex justify-center">
                <button
                  type="button"
                  onClick={() => navigate('/orders/new')}
                  aria-label={t('app.newOrder')}
                  className="w-12 h-12 -mt-5 rounded-2xl btn-primary-themed flex items-center justify-center shadow-lg cursor-pointer active:scale-95 transition"
                >
                  <Plus className="w-6 h-6" />
                </button>
              </div>
            )}
            {mainNav.slice(2, 3).map(({ id, path, icon: Icon }) => (
              <NavLink key={id} to={path} className="tabbar-link">
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-full">{t(`nav.${id}`)}</span>
              </NavLink>
            ))}
            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              aria-current={sheetOpen ? 'page' : undefined}
              className="tabbar-link cursor-pointer"
            >
              <MenuIcon className="w-5 h-5" />
              <span>Меню</span>
            </button>
          </div>
        </nav>
      )}

      {/* ---------- Mobile menu sheet ---------- */}
      {sheetOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex items-end bg-black/40 animate-fadeIn"
          onClick={() => setSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full bg-[var(--card-bg)] rounded-t-3xl max-h-[88vh] overflow-y-auto animate-slideUp pb-[calc(1rem+env(safe-area-inset-bottom))]"
          >
            <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-[var(--primary-soft)] flex items-center justify-center font-bold text-sm shrink-0">
                  {initials(user?.fullName)}
                </div>
                <div className="min-w-0">
                  <div className="font-semibold truncate">{user?.fullName}</div>
                  <div className="text-xs text-muted truncate">{activeMembership?.roleName}</div>
                </div>
              </div>
              <IconCircleButton size="sm" onClick={() => setSheetOpen(false)} title={t('app.close')}>
                <X className="w-4 h-4" />
              </IconCircleButton>
            </div>

            <div className="px-3 space-y-0.5">
              {[...mainNav.slice(3), ...extraNav].map(({ id, path, icon: Icon }) => (
                <NavLink key={id} to={path} className="nav-link">
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  <span>{t(`nav.${id}`)}</span>
                </NavLink>
              ))}
            </div>

            <div className="px-5 pt-4 space-y-3">
              {labSwitcher}
              {languageSwitcher}
              <button
                type="button"
                onClick={handleLogout}
                className="w-full h-10 radius-btn border border-line text-sm font-semibold text-[var(--danger)] flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" /> {t('app.logout')}
              </button>
            </div>
          </div>
        </div>
      )}

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
};
