import React, { useEffect } from 'react';
import { BrowserRouter, HashRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster, toast } from 'sonner';
import { useAuthStore } from './store/auth';
import { apiRequest, flushOfflineQueue } from './lib/api';
import { connectRealtime, disconnectRealtime } from './lib/realtime';
import { AppShell } from './components/layout/AppShell';
import { AppBackdrop } from './components/layout/AppBackdrop';
import { LoginPage } from './features/auth/LoginPage';
import { OrdersPage } from './features/orders/OrdersPage';
import { OrderEditorPage } from './features/orders/OrderEditorPage';
import { PersonalizationPage } from './features/personalization/PersonalizationPage';
import { CatalogPage } from './features/catalog/CatalogPage';
import { ToothColorsPage } from './features/tooth-chart/ToothColorsPage';
import { CustomSectionPage } from './features/custom/CustomSectionPage';
import { DoctorsPage } from './features/doctors/DoctorsPage';
import { DoctorDetailPage } from './features/doctors/DoctorDetailPage';
import { EmployeesPage } from './features/employees/EmployeesPage';
import { DocumentsPage } from './features/documents/DocumentsPage';
import { AuditPage } from './features/audit/AuditPage';
import { SettingsPage } from './features/settings/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedShell() {
  const { accessToken, activeLaboratory, setSession, setOnlineState } = useAuthStore();

  useEffect(() => {
    if (!accessToken) return;
    // Hydrate fresh user session & preferences from DB
    apiRequest('/auth/me')
      .then((me) => setSession(me))
      .catch(() => {});
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken || !activeLaboratory) return;
    connectRealtime(queryClient);
    return () => disconnectRealtime();
  }, [accessToken, activeLaboratory?.id]);

  useEffect(() => {
    const onOnline = async () => {
      setOnlineState(true);
      const synced = await flushOfflineQueue();
      if (synced > 0) {
        toast.success(`Синхронізовано офлайн-змін: ${synced}`);
        queryClient.invalidateQueries();
      }
    };
    const onOffline = () => {
      setOnlineState(false);
      toast.warning('Втрачено з’єднання. Працюємо в офлайн-режимі з локальним кешем.');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (!accessToken) {
    return <Navigate to="/login" replace />;
  }

  return <AppShell />;
}

function OrderEditorRoute() {
  const { id } = useParams();
  return <OrderEditorPage key={id || 'new'} />;
}

function EmployeesRouteGuard() {
  const roleCode = useAuthStore((s) => s.activeMembership?.roleCode);
  if (roleCode === 'DOCTOR') {
    return <Navigate to="/orders" replace />;
  }
  return <EmployeesPage />;
}

export function App() {
  // GitHub Pages cannot serve deep links, so static hosting builds use hash URLs.
  const Router =
    import.meta.env.VITE_DEMO_MODE === 'true' || import.meta.env.VITE_HASH_ROUTER === 'true' ? HashRouter : BrowserRouter;
  return (
    <QueryClientProvider client={queryClient}>
      <AppBackdrop />
      <Router>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<ProtectedShell />}>
            <Route index element={<Navigate to="/orders" replace />} />
            <Route path="/orders" element={<OrdersPage mode="orders" />} />
            <Route path="/orders/incoming" element={<OrdersPage mode="incoming" />} />
            <Route path="/orders/new" element={<OrderEditorRoute />} />
            <Route path="/orders/:id/edit" element={<OrderEditorRoute />} />
            <Route path="/personalization" element={<PersonalizationPage />} />
            <Route path="/catalog" element={<CatalogPage />} />
            <Route path="/tooth-colors" element={<ToothColorsPage />} />
            <Route path="/custom/:id" element={<CustomSectionPage />} />
            <Route path="/formulas" element={<Navigate to="/catalog" replace />} />
            <Route path="/doctors" element={<DoctorsPage />} />
            <Route path="/doctors/:id" element={<DoctorDetailPage />} />
            <Route path="/employees" element={<EmployeesRouteGuard />} />
            <Route path="/documents" element={<DocumentsPage />} />
            <Route path="/audit" element={<AuditPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/orders" replace />} />
        </Routes>
      </Router>
      <Toaster position="top-right" richColors closeButton />
    </QueryClientProvider>
  );
}

export default App;
