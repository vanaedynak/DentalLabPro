import { create } from 'zustand';
import {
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

export function applyVisualPreferences(prefs: UserPreferencesPayload) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  const isDark =
    prefs.theme === 'dark' ||
    (prefs.theme === 'system' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  root.classList.toggle('dark', isDark);
  root.setAttribute('data-density', prefs.density || 'comfortable');
  const accent = prefs.accentColor || '#0D9488';
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-soft', `${accent}20`);
  root.style.setProperty('--font-scale', String(prefs.fontScale || 1));
}

const initial = loadInitial();
if (initial?.preferences) {
  applyVisualPreferences({ ...DEFAULT_USER_PREFERENCES, ...initial.preferences });
} else {
  applyVisualPreferences(DEFAULT_USER_PREFERENCES);
}

export const useAuthStore = create<AuthState>((set, get) => ({
  accessToken: initial?.accessToken ?? null,
  refreshToken: initial?.refreshToken ?? null,
  user: initial?.user ?? null,
  activeLaboratory: initial?.activeLaboratory ?? null,
  activeMembership: initial?.activeMembership ?? null,
  laboratories: initial?.laboratories ?? [],
  permissions: initial?.permissions ?? [],
  preferences: { ...DEFAULT_USER_PREFERENCES, ...(initial?.preferences || {}) },
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  pendingSyncCount: 0,

  setSession: (payload) => {
    const mergedPrefs: UserPreferencesPayload = {
      ...DEFAULT_USER_PREFERENCES,
      ...(payload.preferences || get().preferences),
    };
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
    const merged = { ...DEFAULT_USER_PREFERENCES, ...prefs };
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
