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

/** Mirrors the access token into a cookie so the API can authorise <img src="/uploads/..."> requests. */
function syncMediaCookie(token: string | null | undefined) {
  if (typeof document === 'undefined') return;
  document.cookie = token
    ? `dl_media=${encodeURIComponent(token)}; path=/uploads; SameSite=Strict`
    : 'dl_media=; path=/uploads; Max-Age=0; SameSite=Strict';
}

function persistState(s: Partial<AuthState>) {
  syncMediaCookie(s.accessToken);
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

/**
 * Applies the few visual settings users can change: light/dark, font size and density.
 * Colours, radii and surfaces come from the single design system in index.css.
 */
export function applyVisualPreferences(prefs: UserPreferencesPayload) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  const isDark =
    prefs.theme === 'dark' ||
    (prefs.theme === 'system' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  root.classList.toggle('dark', isDark);
  root.setAttribute('data-density', prefs.compactMode ? 'compact' : prefs.density || 'comfortable');
  root.style.setProperty('--font-scale', String(prefs.fontScale || 1));

  // Drop inline colour overrides left by the old theme editor.
  for (const v of ['--primary', '--primary-fg', '--primary-soft', '--accent', '--accent-fg', '--accent-soft',
    '--btn-bg', '--btn-fg', '--app-bg', '--card-bg', '--control-bg', '--sidebar-bg',
    '--radius-card', '--radius-control', '--radius-btn']) {
    root.style.removeProperty(v);
  }
  root.removeAttribute('data-liquid-glass');
  root.removeAttribute('data-sidebar-dark');

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', isDark ? '#111215' : '#F4F3EF');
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
  // Only one interface layout is supported now.
  merged.interfaceLayout = 'workspace';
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

syncMediaCookie(initial?.accessToken);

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
    syncMediaCookie(null);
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
