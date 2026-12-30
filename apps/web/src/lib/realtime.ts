import { io, type Socket } from 'socket.io-client';
import type { QueryClient } from '@tanstack/react-query';
import { REALTIME_EVENTS } from '@dentallab/shared';
import { useAuthStore } from '@/store/auth';
import { apiRequest } from '@/lib/api';
import { toast } from 'sonner';

let socket: Socket | null = null;

export function connectRealtime(queryClient: QueryClient) {
  if (import.meta.env.VITE_DEMO_MODE === 'true') {
    useAuthStore.getState().setOnlineState(true);
    return;
  }
  const { accessToken, activeLaboratory, setPreferences } = useAuthStore.getState();
  if (!accessToken || !activeLaboratory) return;

  disconnectRealtime();

  const apiUrl = import.meta.env.VITE_API_URL || '';
  const wsUrl =
    import.meta.env.VITE_WS_URL || (/^https?:\/\//.test(apiUrl) ? new URL(apiUrl).origin : window.location.origin);
  socket = io(wsUrl, {
    auth: {
      token: accessToken,
      laboratoryId: activeLaboratory.id,
    },
    transports: ['websocket', 'polling'],
  });

  socket.on('connect', () => {
    useAuthStore.getState().setOnlineState(true);
  });

  socket.on('disconnect', () => {
    useAuthStore.getState().setOnlineState(navigator.onLine);
  });

  socket.on(REALTIME_EVENTS.ORDER_CREATED, () => {
    queryClient.invalidateQueries({ queryKey: ['orders'] });
    queryClient.invalidateQueries({ queryKey: ['incoming-orders-count'] });
  });

  socket.on(REALTIME_EVENTS.ORDER_UPDATED, () => {
    queryClient.invalidateQueries({ queryKey: ['orders'] });
    queryClient.invalidateQueries({ queryKey: ['order'] });
    queryClient.invalidateQueries({ queryKey: ['incoming-orders-count'] });
    queryClient.invalidateQueries({ queryKey: ['tech-payout-history'] });
  });

  socket.on(REALTIME_EVENTS.ORDER_DELETED, () => {
    queryClient.invalidateQueries({ queryKey: ['orders'] });
    queryClient.invalidateQueries({ queryKey: ['incoming-orders-count'] });
  });

  socket.on(REALTIME_EVENTS.COMPENSATION_UPDATED, () => {
    queryClient.invalidateQueries({ queryKey: ['employees'] });
    queryClient.invalidateQueries({ queryKey: ['employee'] });
    queryClient.invalidateQueries({ queryKey: ['tech-payout-history'] });
  });

  socket.on(REALTIME_EVENTS.CATALOG_UPDATED, () => {
    queryClient.invalidateQueries({ queryKey: ['catalog'] });
    queryClient.invalidateQueries({ queryKey: ['formulas'] });
  });

  socket.on(REALTIME_EVENTS.SETTINGS_UPDATED, (payload: any) => {
    if (payload?.section === 'preferences' && payload?.preferences) {
      setPreferences(payload.preferences);
    }
    if (payload?.section === 'lab') {
      apiRequest('/auth/me')
        .then((me) => useAuthStore.getState().setSession(me))
        .catch(() => {});
    }
    queryClient.invalidateQueries({ queryKey: ['settings'] });
    queryClient.invalidateQueries({ queryKey: ['statuses'] });
    queryClient.invalidateQueries({ queryKey: ['roles'] });
  });

  socket.on(REALTIME_EVENTS.NOTIFICATION_NEW, (notif: any) => {
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
    if (notif?.title) {
      toast.info(notif.title, { description: notif.body });
    }
  });
}

export function disconnectRealtime() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
