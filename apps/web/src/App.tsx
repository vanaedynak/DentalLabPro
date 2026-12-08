import React, { useEffect } from 'react';
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster, toast } from 'sonner';
import { useAuthStore } from './store/auth';
import { apiRequest, flushOfflineQueue } from './lib/api';
import { connectRealtime, disconnectRealtime } from './lib/realtime';
import { AppShell } from './components/layout/AppShell';
import { LoginPage } from './features/auth/LoginPage';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { OrdersPage } from './features/orders/OrdersPage';
import { OrderEditorPage } from './features/orders/OrderEditorPage';
import { PatientsPage } from './features/patients/PatientsPage';
import { PersonalizationPage } from './features/personalization/PersonalizationPage';
import { CatalogPage } from './features/catalog/CatalogPage';
import { FormulasPage } from './features/formulas/FormulasPage';
import { DoctorsPage } from './features/doctors/DoctorsPage';
import { DoctorDetailPage } from './features/doctors/DoctorDetailPage';
import { EmployeesPage } from './features/employees/EmployeesPage';
import { FinancePage } from './features/finance/FinancePage';
import { InventoryPage } from './features/inventory/InventoryPage';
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

export function App() {
  const Router = import.meta.env.VITE_DEMO_MODE === 'true' ? HashRouter : BrowserRouter;
  return (
    <QueryClientProvider client={queryClient}>
      <Router>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<ProtectedShell />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/orders/new" element={<OrderEditorPage />} />
            <Route path="/orders/:id/edit" element={<OrderEditorPage />} />
            <Route path="/patients" element={<PatientsPage />} />
            <Route path="/personalization" element={<PersonalizationPage />} />
            <Route path="/catalog" element={<CatalogPage />} />
            <Route path="/formulas" element={<Navigate to="/catalog" replace />} />
            <Route path="/doctors" element={<DoctorsPage />} />
            <Route path="/doctors/:id" element={<DoctorDetailPage />} />
            <Route path="/employees" element={<EmployeesPage />} />
            <Route path="/finance" element={<FinancePage />} />
            <Route path="/inventory" element={<InventoryPage />} />
            <Route path="/documents" element={<DocumentsPage />} />
            <Route path="/audit" element={<AuditPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Router>
      <Toaster position="top-right" richColors closeButton />
    </QueryClientProvider>
  );
}

export default App;
