import { create } from 'zustand';
import {
  DEFAULT_BOTTOM_NAV_ITEMS,
  DEFAULT_HOTKEYS,
  DEFAULT_SIDEBAR_ITEMS,
  DEFAULT_USER_PREFERENCES,
  type UserPreferencesPayload,
} from '@dentallab/shared';

export interface SessionUser {
  id: string;
  login: string;
  email: string;
  fullName: string;
  phone?: string | null;
  avatarUrl?: string | null;
  language: string;
}

export interface ActiveLab {
  id: string;
  name: string;
  slug: string;
  logoUrl?: string | null;
  defaultCurrency: string;
  timezone: string;
  settings: any;
}

export interface ActiveMembership {
  id: string;
  position?: string | null;
  roleId: string;
  roleCode: string;
  roleName: string;
}

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: SessionUser | null;
  activeLaboratory: ActiveLab | null;
  activeMembership: ActiveMembership | null;
  laboratories: Array<{ id: string; name: string; roleName: string; roleCode: string }>;
  permissions: string[];
  preferences: UserPreferencesPayload;
  isOnline: boolean;
  pendingSyncCount: number;
  setSession: (payload: any) => void;
  setTokens: (accessToken: string, refreshToken?: string) => void;
  setPreferences: (prefs: UserPreferencesPayload) => void;
  setOnlineState: (online: boolean, pendingCount?: number) => void;
  can: (perm: string) => boolean;
  logout: () => void;
}

const STORAGE_KEY = 'dentallab_pro_session_v1';

function loadInitial() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function persistState(s: Partial<AuthState>) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        accessToken: s.accessToken,
        refreshToken: s.refreshToken,
        user: s.user,
        activeLaboratory: s.activeLaboratory,
        activeMembership: s.activeMembership,
        laboratories: s.laboratories,
        permissions: s.permissions,
        preferences: s.preferences,
      }),
    );
  } catch {}
}

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = (hex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function isColorDark(hex: string): boolean {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  const [r, g, b] = rgb;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.54;
}

function rgba(hex: string, alpha: number, fallback: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return fallback;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

export function applyVisualPreferences(prefs: UserPreferencesPayload) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  const isDark =
    prefs.theme === 'dark' ||
    (prefs.theme === 'system' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  root.classList.toggle('dark', isDark);

  const effectiveDensity = prefs.compactMode ? 'compact' : prefs.density || 'comfortable';
  root.setAttribute('data-density', effectiveDensity);

  const primary = prefs.primaryColor || '#1E3A5F';
  const accent = prefs.accentColor || '#2AABEE';
  const buttonBg = prefs.buttonColor || accent;
  // Surface colours saved for one mode must not leak into the other one: a light
  // card colour in dark mode (or vice versa) makes text unreadable after the
  // day/night toggle. Use a custom surface colour only when it fits the mode.
  const fitsMode = (hex: string) => !!hex && hexToRgb(hex) !== null && isColorDark(hex) === isDark;
  const appBg = fitsMode(prefs.backgroundColor) ? prefs.backgroundColor : (isDark ? '#0A0F1A' : '#EAF2FA');
  const cardBg = fitsMode(prefs.cardColor) ? prefs.cardColor : (isDark ? '#141D2E' : '#FFFFFF');
  // The sidebar may intentionally be dark in light mode (e.g. Royal Cobalt), but never light in dark mode.
  const sidebarBg = prefs.sidebarColor && hexToRgb(prefs.sidebarColor) && (!isDark || isColorDark(prefs.sidebarColor))
    ? prefs.sidebarColor
    : (isDark ? '#0E1624' : '#F5F9FD');
  const radius = Number.isFinite(Number(prefs.borderRadius)) ? Number(prefs.borderRadius) : 22;
  root.setAttribute('data-liquid-glass', prefs.liquidGlass === false ? 'false' : 'true');

  root.style.setProperty('--primary', primary);
  root.style.setProperty('--primary-fg', isColorDark(primary) ? '#FFFFFF' : '#0F172A');
  root.style.setProperty('--primary-soft', rgba(primary, isDark ? 0.24 : 0.1, 'rgba(36,59,100,0.1)'));

  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-fg', isColorDark(accent) ? '#FFFFFF' : '#0F172A');
  root.style.setProperty('--accent-soft', rgba(accent, isDark ? 0.2 : 0.12, 'rgba(59,130,246,0.12)'));

  root.style.setProperty('--btn-bg', buttonBg);
  root.style.setProperty('--btn-fg', isColorDark(buttonBg) ? '#FFFFFF' : '#0F172A');

  root.style.setProperty('--app-bg', appBg);
  root.style.setProperty('--card-bg', cardBg);
  root.style.setProperty('--control-bg', isDark
    ? `color-mix(in srgb, ${cardBg} 63%, ${appBg})`
    : `color-mix(in srgb, ${cardBg} 82%, ${appBg})`);
  root.style.setProperty('--sidebar-bg', sidebarBg);
  root.setAttribute('data-sidebar-dark', isColorDark(sidebarBg) ? 'true' : 'false');

  root.style.setProperty('--radius-card', `${radius}px`);
  root.style.setProperty('--radius-control', `${Math.max(8, Math.round(radius * 0.72))}px`);
  root.style.setProperty('--radius-btn', `${Math.max(10, Math.round(radius * 0.85))}px`);
  root.style.setProperty('--font-scale', String(prefs.fontScale || 1));

  // Update mobile theme-color meta tag
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', appBg);
}

function mergeUserPreferences(raw?: Partial<UserPreferencesPayload> | null): UserPreferencesPayload {
  const merged: UserPreferencesPayload = {
    ...DEFAULT_USER_PREFERENCES,
    ...(raw || {}),
    hotkeys: {
      ...DEFAULT_HOTKEYS,
      ...(raw?.hotkeys || {}),
    },
  };
  if (!['workspace', 'messenger', 'navigation-bar', 'minimal'].includes(merged.interfaceLayout)) {
    merged.interfaceLayout = DEFAULT_USER_PREFERENCES.interfaceLayout;
  }
  if (!['arch', 'compact'].includes(merged.dentalChartVariant || '')) {
    merged.dentalChartVariant = 'arch';
  }
  const allowedIds = new Set(DEFAULT_SIDEBAR_ITEMS.map((item) => item.id));
  const existing = Array.isArray(merged.sidebarItems)
    ? merged.sidebarItems.filter((item) => allowedIds.has(item.id) || item.isCustom)
    : [];
  const existingIds = new Set(existing.map((item) => item.id));
  const lastOrder = Math.max(-1, ...existing.map((item) => item.order));
  merged.sidebarItems = [
    ...existing,
    ...DEFAULT_SIDEBAR_ITEMS.filter((item) => !existingIds.has(item.id))
      .map((item, index) => ({ ...item, order: lastOrder + index + 1 })),
  ];
  if (!Array.isArray(merged.bottomNavItems) || merged.bottomNavItems.length === 0) {
    merged.bottomNavItems = DEFAULT_BOTTOM_NAV_ITEMS.map((item) => ({ ...item }));
  }
  if (!Array.isArray(merged.customToothColors)) {
    merged.customToothColors = [];
  }
  return merged;
}

const initial = loadInitial();
const mergedInitialPrefs: UserPreferencesPayload = mergeUserPreferences(initial?.preferences);
applyVisualPreferences(mergedInitialPrefs);

// Listen to OS system theme switches when theme === 'system'
if (typeof window !== 'undefined' && window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    const currentPrefs = useAuthStore.getState().preferences;
    if (currentPrefs.theme === 'system') {
      applyVisualPreferences(currentPrefs);
    }
  });
}

export const useAuthStore = create<AuthState>((set, get) => ({
  accessToken: initial?.accessToken ?? null,
  refreshToken: initial?.refreshToken ?? null,
  user: initial?.user ?? null,
  activeLaboratory: initial?.activeLaboratory ?? null,
  activeMembership: initial?.activeMembership ?? null,
  laboratories: initial?.laboratories ?? [],
  permissions: initial?.permissions ?? [],
  preferences: mergedInitialPrefs,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  pendingSyncCount: 0,

  setSession: (payload) => {
    const mergedPrefs: UserPreferencesPayload = mergeUserPreferences(
      payload.preferences || get().preferences,
    );
    applyVisualPreferences(mergedPrefs);
    const next = {
      accessToken: payload.accessToken ?? get().accessToken,
      refreshToken: payload.refreshToken ?? get().refreshToken,
      user: payload.user ?? get().user,
      activeLaboratory: payload.activeLaboratory ?? get().activeLaboratory,
      activeMembership: payload.activeMembership ?? get().activeMembership,
      laboratories: payload.laboratories ?? get().laboratories,
      permissions: payload.permissions ?? get().permissions,
      preferences: mergedPrefs,
    };
    set(next);
    persistState(next);
  },

  setTokens: (accessToken, refreshToken) => {
    const next = {
      ...get(),
      accessToken,
      refreshToken: refreshToken ?? get().refreshToken,
    };
    set({ accessToken, refreshToken: next.refreshToken });
    persistState(next);
  },

  setPreferences: (prefs) => {
    const merged = mergeUserPreferences(prefs);
    applyVisualPreferences(merged);
    set({ preferences: merged });
    persistState({ ...get(), preferences: merged });
  },

  setOnlineState: (isOnline, pendingCount) =>
    set((s) => ({
      isOnline,
      pendingSyncCount: pendingCount !== undefined ? pendingCount : s.pendingSyncCount,
    })),

  can: (perm) => get().permissions.includes(perm),

  logout: () => {
    localStorage.removeItem(STORAGE_KEY);
    set({
      accessToken: null,
      refreshToken: null,
      user: null,
      activeLaboratory: null,
      activeMembership: null,
      laboratories: [],
      permissions: [],
    });
  },
}));
