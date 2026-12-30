import { useAuthStore } from '@/store/auth';
import { offlineDb } from './offline-db';
import { demoApiRequest } from './demo-api';

const API_BASE = import.meta.env.VITE_API_URL || '/api';
export const IS_DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';

let refreshPromise: Promise<string | null> | null = null;

async function tryRefreshToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  const { refreshToken, activeLaboratory, setSession, logout } = useAuthStore.getState();
  if (!refreshToken) return null;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken, laboratoryId: activeLaboratory?.id }),
      });
      if (!res.ok) {
        logout();
        return null;
      }
      const data = await res.json();
      setSession(data);
      return data.accessToken as string;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function apiRequest<T = any>(
  path: string,
  options: {
    method?: string;
    body?: any;
    isFormData?: boolean;
    skipOfflineQueue?: boolean;
  } = {},
): Promise<T> {
  if (IS_DEMO_MODE) {
    return demoApiRequest<T>(path, options);
  }
  const method = options.method || 'GET';
  const state = useAuthStore.getState();
  const headers: Record<string, string> = {};

  if (state.accessToken) {
    headers['Authorization'] = `Bearer ${state.accessToken}`;
  }
  if (state.activeLaboratory?.id) {
    headers['X-Laboratory-Id'] = state.activeLaboratory.id;
  }
  if (!options.isFormData && options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const url = `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
  const cacheKey = `${state.activeLaboratory?.id || 'global'}:${path}`;

  try {
    let res = await fetch(url, {
      method,
      headers,
      body:
        options.body === undefined
          ? undefined
          : options.isFormData
            ? options.body
            : JSON.stringify(options.body),
    });

    if (res.status === 401 && !path.startsWith('/auth/')) {
      const newToken = await tryRefreshToken();
      if (newToken) {
        headers['Authorization'] = `Bearer ${newToken}`;
        res = await fetch(url, {
          method,
          headers,
          body:
            options.body === undefined
              ? undefined
              : options.isFormData
                ? options.body
                : JSON.stringify(options.body),
        });
      }
    }

    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const err = await res.json();
        msg = Array.isArray(err.message) ? err.message.join(', ') : err.message || msg;
      } catch {}
      throw new Error(msg);
    }

    const data = (await res.json()) as T;

    // Cache GET responses in IndexedDB for offline resilience
    if (method === 'GET') {
      offlineDb.cache.put({ key: cacheKey, data, updatedAt: Date.now() }).catch(() => {});
    }

    return data;
  } catch (err: any) {
    // Handle network offline fallback
    const isNetworkError = err instanceof TypeError || !navigator.onLine;
    if (isNetworkError) {
      if (method === 'GET') {
        const cached = await offlineDb.cache.get(cacheKey);
        if (cached) return cached.data as T;
      } else if (!options.isFormData && !options.skipOfflineQueue && !path.startsWith('/auth/')) {
        await offlineDb.queue.add({
          method,
          path,
          body: options.body,
          createdAt: Date.now(),
        });
        const count = await offlineDb.queue.count();
        useAuthStore.getState().setOnlineState(false, count);
        return { queuedOffline: true } as any;
      }
    }
    throw err;
  }
}

export async function flushOfflineQueue(): Promise<number> {
  const items = await offlineDb.queue.orderBy('id').toArray();
  let flushed = 0;
  for (const item of items) {
    try {
      await apiRequest(item.path, {
        method: item.method,
        body: item.body,
        skipOfflineQueue: true,
      });
      if (item.id != null) await offlineDb.queue.delete(item.id);
      flushed++;
    } catch {
      break;
    }
  }
  const remaining = await offlineDb.queue.count();
  useAuthStore.getState().setOnlineState(navigator.onLine, remaining);
  return flushed;
}

export function buildDownloadUrl(path: string): string {
  const token = useAuthStore.getState().accessToken || '';
  const sep = path.includes('?') ? '&' : '?';
  return `${API_BASE}${path}${sep}token=${encodeURIComponent(token)}`;
}

/** Resolves relative /uploads/... asset paths against the configured API origin when hosted cross-origin. */
export function resolveAssetUrl(url?: string | null): string | null {
  if (!url) return null;
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  if (url.startsWith('/uploads/') && /^https?:\/\//i.test(API_BASE)) {
    try {
      return `${new URL(API_BASE).origin}${url}`;
    } catch {
      return url;
    }
  }
  return url;
}
