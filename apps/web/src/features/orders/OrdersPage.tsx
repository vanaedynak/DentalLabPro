import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  LayoutGrid,
  Table as TableIcon,
  Layers,
  Search,
  SlidersHorizontal,
  Bookmark,
  Download,
  Paperclip,
  MessageSquare,
  AlertCircle,
  Columns3,
  Trash2,
  Clock,
  ChevronDown,
  Check,
  CheckCircle2,
  ArrowRight,
  Edit3,
  X,
  Wallet,
  History,
  Lock,
} from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { apiRequest, buildDownloadUrl } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn, formatDate, formatDateTime, formatMoney, localizeDentalLabel } from '@/lib/format';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  IconCircleButton,
  Input,
  Modal,
  SegmentedControl,
  Select,
} from '@/components/ui/Primitives';
import { OrderDetailDrawer } from './OrderDetailDrawer';
import { OrderToothSummary } from '@/features/tooth-chart/OrderToothSummary';
import { toast } from 'sonner';
import { ShadeBadge } from '@/lib/shades';
import { orderTechnicianNames, orderTechnicians } from '@/lib/order-technicians';

const ALL_COLUMNS = [
  { key: 'orderNumber', label: '№ Наряду' },
  { key: 'patient', label: 'Пацієнт' },
  { key: 'doctor', label: 'Лікар' },
  { key: 'teeth', label: 'Зуби' },
  { key: 'works', label: 'Роботи' },
  { key: 'technician', label: 'Технік' },
  { key: 'status', label: 'Статус' },
  { key: 'issuedDate', label: 'Видача' },
  { key: 'dueDate', label: 'Дедлайн' },
  { key: 'doctorPrice', label: 'Оплата техн.' },
];

type OrderView = 'cards' | 'table' | 'kanban';
type QuickTab = 'all' | 'in_progress' | 'ready' | 'unpaid';

const PAYOUT_METHOD_LABELS: Record<string, string> = {
  cash: 'Готівка',
  card: 'На картку',
  bank_transfer: 'Банківський переказ',
  other: 'Інше',
};

function formatDueBadge(dueDateStr: string, isDone: boolean) {
  const due = new Date(dueDateStr);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startDue = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime();
  const diffDays = Math.round((startDue - startToday) / 86400000);
  const shortDate = formatDate(dueDateStr);

  if (isDone) return { text: shortDate, tone: 'normal' as const };
  if (diffDays < 0) return { text: `Прострочено · ${shortDate}`, tone: 'danger' as const };
  if (diffDays === 0) return { text: `Сьогодні · ${shortDate}`, tone: 'warn' as const };
  if (diffDays === 1) return { text: `Завтра · ${shortDate}`, tone: 'warn' as const };
  if (diffDays <= 3) return { text: `Через ${diffDays} дні · ${shortDate}`, tone: 'warn' as const };
  return { text: shortDate, tone: 'normal' as const };
}

export const OrdersPage: React.FC<{ mode?: 'orders' | 'incoming' }> = ({ mode = 'orders' }) => {
  const isIncomingMode = mode === 'incoming';
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeLaboratory, can, preferences, setPreferences, activeMembership } = useAuthStore();
  const isDoctor = activeMembership?.roleCode === 'DOCTOR';
  const canSeeFinancials = can(PERMISSIONS.ORDERS_VIEW_FINANCIALS);
  const canPayout = can(PERMISSIONS.SALARIES_PAYOUT);
  const canViewAllOrders = can(PERMISSIONS.ORDERS_VIEW_ALL);
  const currency = activeLaboratory?.defaultCurrency || 'UAH';
  const currencyLabel = currency === 'UAH' ? 'грн' : currency;
  const hiddenBlocks = new Set(preferences.hiddenBlocks || []);

  const layout = preferences.interfaceLayout;
  const isFocusShell = layout === 'navigation-bar';
  const isStreamShell = layout === 'messenger';
  const isHubShell = layout === 'minimal';
  const [selectedViews, setSelectedViews] = useState<Partial<Record<typeof layout, OrderView>>>({});
  const viewMode = selectedViews[layout] ?? 'cards';
  const setViewMode = (view: OrderView) => setSelectedViews((views) => ({ ...views, [layout]: view }));
  const [streamDoctorId, setStreamDoctorId] = useState<string>('all');
  const [quickTab, setQuickTab] = useState<QuickTab>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [doctorFilter, setDoctorFilter] = useState('all');
  const [techFilter, setTechFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [overdueOnly, setOverdueOnly] = useState(searchParams.get('overdue') === 'true');

  const [collapsedDoctors, setCollapsedDoctors] = useState<Record<string, boolean>>({});
  const [openOrderId, setOpenOrderId] = useState<string | null>(searchParams.get('open'));
  const [saveFilterOpen, setSaveFilterOpen] = useState(false);
  const [filterName, setFilterName] = useState('');
  const [columnsOpen, setColumnsOpen] = useState(false);

  // Payout & Payout History & Approve/Delete Modals
  const [payoutOrder, setPayoutOrder] = useState<any | null>(null);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutMethod, setPayoutMethod] = useState('cash');
  const [payoutComment, setPayoutComment] = useState('');
  const [payingOrder, setPayingOrder] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [approveOrder, setApproveOrder] = useState<any | null>(null);
  const [approveAmount, setApproveAmount] = useState('');
  const [approvingOrder, setApprovingOrder] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deletingOrder, setDeletingOrder] = useState(false);

  // DentBridge floating "Order Created" confirmation banner with synced liquid timer
  const TOAST_DURATION_MS = 6500;
  const [createdBanner, setCreatedBanner] = useState<{
    id: string;
    orderNumber: string;
    patientName: string;
    nonce: number;
  } | null>(null);
  const [bannerClosing, setBannerClosing] = useState(false);

  const visibleCols: string[] =
    preferences.tableColumns?.orders?.length
      ? preferences.tableColumns.orders
      : ALL_COLUMNS.map((c) => c.key);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      navigate('/orders/new', { replace: true });
      return;
    }
    const openParam = searchParams.get('open');
    if (openParam) setOpenOrderId(openParam);

    const createdId = searchParams.get('createdId');
    if (createdId) {
      setBannerClosing(false);
      setCreatedBanner({
        id: createdId,
        orderNumber: searchParams.get('createdNum') || '',
        patientName: searchParams.get('createdPatient') || 'Новий наряд',
        nonce: Date.now(),
      });
      const next = new URLSearchParams(searchParams);
      next.delete('createdId');
      next.delete('createdNum');
      next.delete('createdPatient');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams]);

  useEffect(() => {
    if (!createdBanner) return;
    // Safety fallback timer in case prefers-reduced-motion disables CSS animationEnd
    const closeTimer = setTimeout(() => setBannerClosing(true), TOAST_DURATION_MS + 100);
    return () => clearTimeout(closeTimer);
  }, [createdBanner]);

  useEffect(() => {
    if (!bannerClosing || !createdBanner) return;
    const removeTimer = setTimeout(() => {
      setCreatedBanner(null);
      setBannerClosing(false);
    }, 300);
    return () => clearTimeout(removeTimer);
  }, [bannerClosing, createdBanner]);

  const qs = new URLSearchParams();
  if (isIncomingMode) qs.set('approvalStatus', 'pending');
  if (search.trim()) qs.set('search', search.trim());
  if (!isIncomingMode && statusFilter !== 'all') qs.set('statusId', statusFilter);
  if (doctorFilter !== 'all') qs.set('doctorId', doctorFilter);
  if (!isDoctor && techFilter !== 'all') qs.set('technicianId', techFilter);
  if (priorityFilter !== 'all') qs.set('priority', priorityFilter);
  if (!isIncomingMode && overdueOnly) qs.set('overdue', 'true');

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ['orders', mode, qs.toString()],
    queryFn: () => apiRequest(`/orders?${qs.toString()}`),
    enabled: !isIncomingMode || canViewAllOrders,
  });
  const { data: statuses = [] } = useQuery({
    queryKey: ['statuses'],
    queryFn: () => apiRequest('/orders/statuses'),
  });
  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors'],
    queryFn: () => apiRequest('/doctors'),
  });
  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => apiRequest('/employees'),
    enabled: !isDoctor,
  });
  const { data: savedFilters = [] } = useQuery({
    queryKey: ['saved-filters', 'orders'],
    queryFn: () => apiRequest('/search/filters?module=orders'),
  });
  const { data: payoutHistory } = useQuery({
    queryKey: ['tech-payout-history'],
    queryFn: () => apiRequest('/orders/payouts/history'),
    enabled: historyOpen && canSeeFinancials,
  });

  // Compute tab buckets (All / In Progress / Completed / Unpaid)
  const counts = useMemo(() => {
    const list = orders as any[];
    if (isIncomingMode) {
      return { all: list.length, inProgress: 0, ready: 0, unpaid: 0, unpaidTotal: 0 };
    }
    const inProgress = list.filter(
      (o) => o.approvalStatus !== 'pending' && !o.status?.isFinal && !o.status?.isCancelled,
    );
    const ready = list.filter(
      (o) => o.approvalStatus !== 'pending' && o.status?.isFinal && !o.status?.isCancelled,
    );
    const unpaid = ready.filter((o) => o.techPayoutStatus !== 'paid');
    const unpaidTotal = unpaid.reduce((sum, o) => sum + (Number(o.totalTechPay) || 0), 0);
    return {
      all: list.length,
      inProgress: inProgress.length,
      ready: ready.length,
      unpaid: unpaid.length,
      unpaidTotal,
    };
  }, [orders, isIncomingMode]);

  const displayedOrders = useMemo(() => {
    const list = orders as any[];
    if (isIncomingMode) return list;
    if (quickTab === 'in_progress') {
      return list.filter(
        (o) => o.approvalStatus !== 'pending' && !o.status?.isFinal && !o.status?.isCancelled,
      );
    }
    if (quickTab === 'ready') {
      return list.filter(
        (o) => o.approvalStatus !== 'pending' && o.status?.isFinal && !o.status?.isCancelled,
      );
    }
    if (quickTab === 'unpaid') {
      return list.filter(
        (o) =>
          o.approvalStatus !== 'pending' &&
          o.status?.isFinal &&
          !o.status?.isCancelled &&
          o.techPayoutStatus !== 'paid',
      );
    }
    return list;
  }, [orders, quickTab, isIncomingMode]);

  // Group displayed orders by Doctor (DentBridge card view style!)
  const groupedByDoctor = useMemo(() => {
    const map = new Map<
      string,
      { doctorId: string; doctorName: string; clinicName: string; items: any[] }
    >();
    for (const o of displayedOrders) {
      const key = o.doctor?.id || 'unknown';
      if (!map.has(key)) {
        map.set(key, {
          doctorId: key,
          doctorName: o.doctor?.fullName || 'Без лікаря',
          clinicName: o.doctor?.clinicName || '',
          items: [],
        });
      }
      map.get(key)!.items.push(o);
    }
    return Array.from(map.values());
  }, [displayedOrders]);

  const activeFiltersCount = [
    statusFilter !== 'all',
    doctorFilter !== 'all',
    techFilter !== 'all',
    priorityFilter !== 'all',
    overdueOnly,
  ].filter(Boolean).length;

  const handleQuickStatus = async (orderId: string, nextStatusId: string) => {
    try {
      await apiRequest(`/orders/${orderId}/status`, {
        method: 'PATCH',
        body: { statusId: nextStatusId },
      });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Статус змінено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleSaveFilter = async () => {
    if (!filterName.trim()) return;
    await apiRequest('/search/filters', {
      method: 'POST',
      body: {
        module: 'orders',
        name: filterName.trim(),
        filter: { statusFilter, doctorFilter, techFilter, priorityFilter, overdueOnly, search },
      },
    });
    setFilterName('');
    setSaveFilterOpen(false);
    queryClient.invalidateQueries({ queryKey: ['saved-filters', 'orders'] });
    toast.success('Фільтр збережено');
  };

  const applySavedFilter = (f: any) => {
    const cfg = f.filterJson || {};
    setStatusFilter(cfg.statusFilter || 'all');
    setDoctorFilter(cfg.doctorFilter || 'all');
    setTechFilter(cfg.techFilter || 'all');
    setPriorityFilter(cfg.priorityFilter || 'all');
    setOverdueOnly(Boolean(cfg.overdueOnly));
    setSearch(cfg.search || '');
  };

  const clearAllFilters = () => {
    setStatusFilter('all');
    setDoctorFilter('all');
    setTechFilter('all');
    setPriorityFilter('all');
    setOverdueOnly(false);
    setSearch('');
  };

  const toggleColumn = (key: string) => {
    const next = visibleCols.includes(key)
      ? visibleCols.filter((c) => c !== key)
      : [...visibleCols, key];
    const tableColumns = { ...preferences.tableColumns, orders: next };
    setPreferences({ ...preferences, tableColumns });
    apiRequest('/settings/preferences', { method: 'PATCH', body: { tableColumns } }).catch(() => {});
  };

  const readyStatus = useMemo(
    () => (statuses as any[]).find((s) => s.code === 'READY' || s.isFinal) || null,
    [statuses],
  );

  const handleMarkDone = async (e: React.MouseEvent, orderId: string) => {
    e.stopPropagation();
    if (!readyStatus) {
      toast.error('Статус «Робота готова» не знайдено');
      return;
    }
    try {
      await apiRequest(`/orders/${orderId}/status`, {
        method: 'PATCH',
        body: { statusId: readyStatus.id },
      });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      toast.success('Наряд виконано · Робота готова');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const openPayoutModal = (e: React.MouseEvent, order: any) => {
    e.stopPropagation();
    setPayoutOrder(order);
    setPayoutAmount(order.totalTechPay != null && Number(order.totalTechPay) > 0 ? String(order.totalTechPay) : '');
    setPayoutMethod('cash');
    setPayoutComment('');
  };

  const submitPayout = async () => {
    if (!payoutOrder) return;
    const existingPay = Number(payoutOrder.totalTechPay || 0);
    const val = existingPay > 0 ? existingPay : Number(payoutAmount.replace(',', '.').trim());
    if (!Number.isFinite(val) || val <= 0) {
      toast.error(`Вкажіть суму до виплати (${currencyLabel})`);
      return;
    }
    setPayingOrder(true);
    try {
      await apiRequest(`/orders/${payoutOrder.id}/payout`, {
        method: 'POST',
        body: { amount: val, paymentMethod: payoutMethod, comment: payoutComment },
      });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['order', payoutOrder.id] });
      queryClient.invalidateQueries({ queryKey: ['tech-payout-history'] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      setPayoutOrder(null);
      toast.success('Наряд оплачено');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setPayingOrder(false);
    }
  };

  const openApproveModal = (e: React.MouseEvent, order: any) => {
    e.stopPropagation();
    setApproveOrder(order);
    setApproveAmount(order.totalTechPay != null && Number(order.totalTechPay) > 0 ? String(order.totalTechPay) : '');
  };

  const submitApprove = async () => {
    if (!approveOrder) return;
    const raw = approveAmount.replace(',', '.').trim();
    let payload: { totalTechPay?: number } = {};
    if (raw !== '') {
      const val = Number(raw);
      if (!Number.isFinite(val) || val < 0) {
        toast.error(`Вкажіть коректну загальну вартість роботи (${currencyLabel})`);
        return;
      }
      payload = { totalTechPay: val };
    }
    setApprovingOrder(true);
    try {
      await apiRequest(`/orders/${approveOrder.id}/approve`, {
        method: 'POST',
        body: payload,
      });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['order', approveOrder.id] });
      queryClient.invalidateQueries({ queryKey: ['incoming-orders-count'] });
      setApproveOrder(null);
      toast.success('Наряд схвалено і передано в роботу');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setApprovingOrder(false);
    }
  };

  const confirmDeleteOrder = async () => {
    if (!deleteTarget) return;
    setDeletingOrder(true);
    try {
      await apiRequest(`/orders/${deleteTarget.id}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['incoming-orders-count'] });
      setDeleteTarget(null);
      toast.success('Наряд видалено');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setDeletingOrder(false);
    }
  };

  const now = new Date();
  const quickTabs: Array<{ id: QuickTab; label: string; count: number }> = [
    { id: 'all', label: 'Всі', count: counts.all },
    { id: 'in_progress', label: 'В роботі', count: counts.inProgress },
    { id: 'ready', label: 'Робота готова', count: counts.ready },
    ...(canSeeFinancials ? [{ id: 'unpaid' as const, label: 'Невиплачені', count: counts.unpaid }] : []),
  ];

  if (isIncomingMode && !canViewAllOrders) {
    return (
      <Card>
        <EmptyState
          icon={<Lock className="w-6 h-6" />}
          title="Немає доступу до розділу"
          description="Вхідні наряди від лікарів доступні лише лабораторії."
        />
      </Card>
    );
  }

  return (
    <div className="orders-page space-y-4">
      <div className="orders-toolbar flex items-center justify-between gap-2 sm:gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-slate-900 dark:text-white">
              {isIncomingMode ? 'Наряди (від лікарів)' : t('nav.orders')}
            </h1>
            {isIncomingMode && (
              <span className="min-w-[28px] h-7 px-2.5 rounded-full primary-bg text-sm font-extrabold inline-flex items-center justify-center tabular-nums shadow-xs">
                {counts.all}
              </span>
            )}
          </div>
          {isIncomingMode && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Вхідні наряди від лікарів, що очікують підтвердження лабораторії
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Desktop View Switcher */}
          <div className="hidden md:inline-flex surface-card p-1 rounded-full border border-slate-200/70 dark:border-slate-800">
            {[
              { id: 'cards' as const, label: 'Картки', icon: Layers },
              { id: 'table' as const, label: t('orders.tableView'), icon: TableIcon },
              { id: 'kanban' as const, label: t('orders.kanbanView'), icon: LayoutGrid },
            ].map((v) => {
              const Icon = v.icon;
              return (
                <button
                  key={v.id}
                  onClick={() => setViewMode(v.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition',
                    viewMode === v.id
                      ? 'primary-bg shadow-xs'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-white',
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{v.label}</span>
                </button>
              );
            })}
          </div>

          <IconCircleButton
            active={searchOpen || Boolean(search)}
            onClick={() => setSearchOpen((v) => !v)}
            title="Пошук нарядів"
          >
            <Search className="w-4.5 h-4.5" />
          </IconCircleButton>

          <IconCircleButton
            active={filtersOpen || activeFiltersCount > 0}
            onClick={() => setFiltersOpen((v) => !v)}
            title="Фільтри та інструменти"
            className="relative"
          >
            <SlidersHorizontal className="w-4.5 h-4.5" />
            {activeFiltersCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-4.5 h-4.5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                {activeFiltersCount}
              </span>
            )}
          </IconCircleButton>

          {!isFocusShell && can(PERMISSIONS.ORDERS_CREATE) && (
            <Button
              pill
              size="md"
              onClick={() => navigate('/orders/new')}
              className={isStreamShell ? 'max-sm:px-2.5 lg:hidden' : 'hidden sm:inline-flex'}
              aria-label={t('app.newOrder')}
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">{t('app.newOrder')}</span>
            </Button>
          )}
        </div>
      </div>

      {!isIncomingMode && (
        isFocusShell ? (
          <div
            className={cn(
              'grid gap-2.5 sm:gap-4',
              quickTabs.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3',
            )}
            role="group"
            aria-label="Фільтр за станом наряду"
          >
            {quickTabs.map(({ id, label, count }) => {
              const active = quickTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setQuickTab(id)}
                  className={cn(
                    'p-3.5 sm:p-5 rounded-2xl border text-left transition cursor-pointer',
                    active
                      ? 'primary-bg border-transparent shadow-sm'
                      : 'bg-[var(--focus-card)] border-[var(--focus-border)] hover:border-[var(--accent)]',
                  )}
                >
                  <div className="font-display font-extrabold text-2xl sm:text-4xl tabular-nums leading-none">
                    {count}
                  </div>
                  <div className="text-[11px] sm:text-xs font-semibold mt-1.5 opacity-80 truncate">
                    {label}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <SegmentedControl
              className="w-full sm:w-auto sm:min-w-[360px] overflow-x-auto"
              value={quickTab}
              onChange={(value) => setQuickTab(value as QuickTab)}
              options={quickTabs}
            />
            {canSeeFinancials && quickTab === 'unpaid' && (
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="surface-card border border-amber-300/70 dark:border-amber-700/60 px-3.5 py-2 rounded-full flex items-center gap-2 text-xs">
                  <Wallet className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span className="text-slate-600 dark:text-slate-300">До виплати:</span>
                  <strong className="font-display font-extrabold text-sm tabular-nums text-slate-900 dark:text-white">
                    {formatMoney(counts.unpaidTotal, currency)}
                  </strong>
                </div>
                <Button variant="outline" size="sm" pill onClick={() => setHistoryOpen(true)}>
                  <History className="w-3.5 h-3.5" /> Історія виплат
                </Button>
              </div>
            )}
          </div>
        )
      )}

      {!isIncomingMode && isFocusShell && canSeeFinancials && quickTab === 'unpaid' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="surface-card border border-amber-300/70 dark:border-amber-700/60 px-3.5 py-2 rounded-full flex items-center gap-2 text-xs">
            <Wallet className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>До виплати:</span>
            <strong className="font-display font-extrabold text-sm tabular-nums">
              {formatMoney(counts.unpaidTotal, currency)}
            </strong>
          </div>
          <Button variant="outline" size="sm" pill onClick={() => setHistoryOpen(true)}>
            <History className="w-3.5 h-3.5" /> Історія виплат
          </Button>
        </div>
      )}

      {/* Expandable Instant Search Pill */}
      {(searchOpen || search) && (
        <div className="relative animate-fadeIn">
          <Search className="w-4.5 h-4.5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Пошук за пацієнтом, № наряду, лікарем, роботою або зубом (напр. 11)..."
            className="w-full h-11.5 pl-11 pr-10 rounded-full text-sm surface-card border border-slate-200/80 dark:border-slate-700 focus:outline-none focus:border-[var(--accent)]"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Collapsible Advanced Filters & Tools Drawer (zero clutter by default!) */}
      {filtersOpen && (
        <Card padding="sm" className="space-y-3 animate-fadeIn">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Фільтри та вигляд
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Mobile view mode switcher inside panel */}
              <div className="md:hidden inline-flex bg-slate-100 dark:bg-slate-800 rounded-full p-0.5">
                {(['cards', 'table', 'kanban'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setViewMode(m)}
                    className={cn(
                      'px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer',
                      viewMode === m ? 'primary-bg' : 'text-slate-500',
                    )}
                  >
                    {m === 'cards' ? 'Картки' : m === 'table' ? 'Таблиця' : 'Канбан'}
                  </button>
                ))}
              </div>
              {viewMode === 'table' && (
                <Button variant="ghost" size="sm" pill onClick={() => setColumnsOpen(true)}>
                  <Columns3 className="w-3.5 h-3.5" /> Колонки
                </Button>
              )}
              {can(PERMISSIONS.ORDERS_EXPORT) && (
                <Button
                  variant="ghost"
                  size="sm"
                  pill
                  onClick={() => window.open(buildDownloadUrl('/documents/orders/excel'), '_blank')}
                >
                  <Download className="w-3.5 h-3.5" /> Excel
                </Button>
              )}
              {activeFiltersCount > 0 && (
                <Button variant="ghost" size="sm" pill onClick={clearAllFilters}>
                  Скинути
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9.5 px-3 radius-control text-xs font-medium bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
            >
              <option value="all">Усі статуси</option>
              {(statuses as any[]).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              value={doctorFilter}
              onChange={(e) => setDoctorFilter(e.target.value)}
              className="h-9.5 px-3 radius-control text-xs font-medium bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
            >
              <option value="all">Усі лікарі</option>
              {(doctors as any[]).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName}
                </option>
              ))}
            </select>

            <select
              disabled={isDoctor}
              value={techFilter}
              onChange={(e) => setTechFilter(e.target.value)}
              className={cn(
                'h-9.5 px-3 radius-control text-xs font-medium bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-800',
                isDoctor && 'hidden',
              )}
            >
              <option value="all">Усі техніки</option>
              {(employees as any[]).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.user.fullName}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="h-9.5 px-3 radius-control text-xs font-medium bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
            >
              <option value="all">Усі пріоритети</option>
              <option value="urgent">Терміновий</option>
              <option value="high">Високий</option>
              <option value="normal">Звичайний</option>
              <option value="low">Низький</option>
            </select>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setOverdueOnly((v) => !v)}
                className={cn(
                  'flex-1 h-9.5 px-3 rounded-full text-xs font-semibold border transition cursor-pointer inline-flex items-center justify-center gap-1',
                  overdueOnly
                    ? 'bg-rose-500 text-white border-rose-500'
                    : 'bg-slate-100/80 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300',
                )}
              >
                <AlertCircle className="w-3.5 h-3.5" /> Прострочені
              </button>
              <button
                onClick={() => setSaveFilterOpen(true)}
                title="Зберегти фільтр"
                className="h-9.5 w-9.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {(savedFilters as any[]).length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-[11px] text-slate-400 font-semibold">Збережені:</span>
              {(savedFilters as any[]).map((sf) => (
                <span
                  key={sf.id}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs bg-slate-100 dark:bg-slate-800"
                >
                  <button
                    onClick={() => applySavedFilter(sf)}
                    className="hover:accent-text font-medium cursor-pointer"
                  >
                    {sf.name}
                  </button>
                  <button
                    onClick={async () => {
                      await apiRequest(`/search/filters/${sf.id}`, { method: 'DELETE' });
                      queryClient.invalidateQueries({ queryKey: ['saved-filters', 'orders'] });
                    }}
                    className="text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* MAIN CONTENT: DentBridge Cards OR Table OR Kanban */}
      {isLoading ? (
        <Card className="py-12 text-center text-sm text-slate-400">Завантаження нарядів...</Card>
      ) : displayedOrders.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Search className="w-6 h-6" />}
            title={
              isIncomingMode
                ? 'Нових нарядів від лікарів немає'
                : quickTab === 'unpaid'
                  ? 'Невиплачених нарядів немає'
                  : 'Нарядів не знайдено'
            }
            description={
              isIncomingMode
                ? 'Коли лікар відправить наряд у лабораторію, він з’явиться тут для перевірки та схвалення.'
                : quickTab === 'unpaid'
                  ? 'Усі готові наряди оплачено! Можна переглянути історію виплат.'
                  : 'Змініть вкладку або створіть новий наряд в один клік'
            }
            action={
              quickTab === 'unpaid' && canSeeFinancials ? (
                <Button pill variant="outline" onClick={() => setHistoryOpen(true)}>
                  <History className="w-4 h-4" /> Історія виплат
                </Button>
              ) : !isIncomingMode && can(PERMISSIONS.ORDERS_CREATE) ? (
                <Button pill onClick={() => navigate('/orders/new')}>
                  <Plus className="w-4 h-4" /> {isDoctor ? 'Відправити наряд' : 'Створити наряд'}
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : viewMode === 'cards' && isFocusShell ? (
        /* ================================================================= */
        /* SHELL 3 (navigation-bar / Фокус — Screenshot #2 Reserve ID style) */
        /* ================================================================= */
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {displayedOrders.map((o) => {
              const isPending = o.approvalStatus === 'pending';
              const isDone = !isPending && Boolean(o.status?.isFinal || o.status?.isCancelled);
              const isPaid = isDone && o.techPayoutStatus === 'paid';
              const isUnpaidReady = isDone && !o.status?.isCancelled && o.techPayoutStatus !== 'paid';
              const dueInfo = formatDueBadge(o.dueDate, isDone);
              return (
                <article
                  key={o.id}
                  onClick={() => setOpenOrderId(o.id)}
                  className={cn(
                    'focus-card cursor-pointer flex flex-col justify-between min-w-0',
                    isPending && 'ring-2 ring-amber-400/90',
                  )}
                >
                  {/* Generous upper showcase area */}
                  <div className="p-5 sm:p-6 space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-mono-num font-bold text-slate-500 dark:text-slate-400">
                          <span>№{o.orderNumber}</span>
                          <ShadeBadge shade={o.toothShade} />
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {o.doctor?.fullName || 'Без лікаря'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {o.priority === 'urgent' && <Badge color="#EF4444">ТЕРМІНОВО</Badge>}
                        {canSeeFinancials && isPaid && <Badge color="#10B981">Оплачено</Badge>}
                        {can(PERMISSIONS.ORDERS_EDIT) && (
                          <button
                            type="button"
                            title="Редагувати наряд"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/orders/${o.id}/edit`);
                            }}
                            className="w-8 h-8 rounded-full bg-black/5 dark:bg-white/10 hover:bg-black/10 flex items-center justify-center cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <OrderToothSummary items={o.items} teeth={o.teeth} connections={o.toothConnections} />

                    <div className="space-y-1">
                      {(o.items || []).slice(0, 3).map((it: any) => {
                        const pay = it.manualTechPay ?? it.metadata?.manualTechPay ?? null;
                        return (
                          <div key={it.id} className="flex items-baseline justify-between gap-2 text-xs sm:text-sm">
                            <span className="font-medium truncate">{localizeDentalLabel(it.titleSnapshot || '')}</span>
                            {!isDoctor && !hiddenBlocks.has('card_prices') && pay != null && pay > 0 && (
                              <span className="font-display font-extrabold tabular-nums shrink-0">
                                {formatMoney(pay, o.currency || currency)}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {canSeeFinancials && !isPending && (quickTab === 'unpaid' || Number(o.totalTechPay) > 0) && (
                      <div className="text-xs flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/10">
                        <span className="text-slate-500">{isPaid ? 'Виплачено:' : 'До виплати:'}</span>
                        <strong className="font-display font-extrabold text-sm tabular-nums">
                          {Number(o.totalTechPay) > 0 ? formatMoney(o.totalTechPay, o.currency || currency) : 'Не вказано'}
                        </strong>
                      </div>
                    )}
                  </div>

                  {/* Signature Full-Bleed Horizontal Status Ribbon */}
                  <div
                    className="focus-ribbon px-5 py-1.5 text-[11px] font-bold tracking-wide flex items-center justify-between gap-2"
                    style={
                      isPending
                        ? { backgroundColor: '#D97706' }
                        : isDone
                          ? { backgroundColor: '#059669' }
                          : undefined
                    }
                  >
                    <span className="truncate">
                      {isPending ? 'Очікує підтвердження' : o.status?.name} · {dueInfo.text}
                    </span>
                    <span className="opacity-85 shrink-0 tabular-nums">
                      Видача: {formatDate(o.issuedDate || o.createdAt)}
                    </span>
                  </div>

                  {/* Bottom Identity + Signature Circular Action Button */}
                  <div className="p-5 sm:px-6 sm:py-5 flex items-end justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Пацієнт
                      </div>
                      <div className="font-display font-extrabold text-lg sm:text-xl uppercase tracking-tight text-slate-900 dark:text-white leading-tight truncate">
                        {o.patientName}
                      </div>
                    </div>
                    {isPending && canViewAllOrders && can(PERMISSIONS.ORDERS_EDIT) ? (
                      <button
                        type="button"
                        onClick={(e) => openApproveModal(e, o)}
                        className="shrink-0 h-11 px-4 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-md active:scale-95 transition cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        <span>Схвалити</span>
                      </button>
                    ) : isUnpaidReady && canPayout ? (
                      <button
                        type="button"
                        onClick={(e) => openPayoutModal(e, o)}
                        className="shrink-0 h-11 px-4 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-md active:scale-95 transition cursor-pointer"
                      >
                        <Wallet className="w-4 h-4" />
                        <span>Виплатити</span>
                      </button>
                    ) : !isPending && !isDone && can(PERMISSIONS.ORDERS_CHANGE_STATUS) ? (
                      <button
                        type="button"
                        onClick={(e) => handleMarkDone(e, o.id)}
                        title="Позначити як «Робота готова»"
                        className="shrink-0 h-11 px-4 rounded-full bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-md active:scale-95 transition cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        <span>Виконано</span>
                      </button>
                    ) : (
                      <span className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {isPending ? 'Очікує' : isPaid ? 'Оплачено' : o.status?.name}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {can(PERMISSIONS.ORDERS_CREATE) && (
            <button
              type="button"
              onClick={() => navigate('/orders/new')}
              title="Новий наряд"
              aria-label="Новий наряд"
              className="fixed right-5 bottom-24 z-25 w-14 h-14 rounded-full bg-amber-500 hover:bg-amber-600 text-white shadow-xl flex items-center justify-center active:scale-95 transition cursor-pointer"
            >
              <Plus className="w-6 h-6" />
            </button>
          )}
        </div>
      ) : viewMode === 'cards' && isHubShell ? (
        /* ================================================================= */
        /* SHELL 4 (minimal / Хаб — Screenshot #1 2x2 Visual Showcase Grid)  */
        /* ================================================================= */
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 max-w-6xl mx-auto">
          {displayedOrders.map((o) => {
            const isPending = o.approvalStatus === 'pending';
            const isDone = !isPending && Boolean(o.status?.isFinal || o.status?.isCancelled);
            const isPaid = isDone && o.techPayoutStatus === 'paid';
            const isUnpaidReady = isDone && !o.status?.isCancelled && o.techPayoutStatus !== 'paid';
            const dueInfo = formatDueBadge(o.dueDate, isDone);
            return (
              <article
                key={o.id}
                onClick={() => setOpenOrderId(o.id)}
                className={cn(
                  'hub-showcase-card cursor-pointer flex flex-col justify-between min-w-0',
                  isPending && 'ring-2 ring-amber-400/90',
                )}
              >
                {/* Upper Visual Formula Preview Panel */}
                <div className="p-3.5 sm:p-4 bg-slate-900/[0.04] dark:bg-white/[0.03] border-b border-slate-200/70 dark:border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono-num text-[11px] font-bold text-slate-500">
                      <span>№{o.orderNumber}</span>
                      <ShadeBadge shade={o.toothShade} />
                    </span>
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold"
                      style={{
                        backgroundColor: isPending ? '#F59E0B22' : `${o.status?.color || '#0D9488'}20`,
                        color: isPending ? '#D97706' : o.status?.color || '#0D9488',
                      }}
                    >
                      {isPending ? 'Очікує підтвердження' : isPaid && canSeeFinancials ? 'Оплачено' : o.status?.name}
                    </span>
                  </div>
                  <OrderToothSummary items={o.items} teeth={o.teeth} connections={o.toothConnections} />
                </div>

                {/* Lower Metadata + Quick Complete Footer */}
                <div className="p-3.5 sm:p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display font-extrabold text-base text-slate-900 dark:text-white truncate">
                        {o.patientName}
                      </div>
                      <div className="text-xs text-slate-500 truncate">{o.doctor?.fullName}</div>
                    </div>
                    {can(PERMISSIONS.ORDERS_EDIT) && (
                      <button
                        type="button"
                        title="Редагувати наряд"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/orders/${o.id}/edit`);
                        }}
                        className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                    {(o.items || []).map((it: any) => localizeDentalLabel(it.titleSnapshot || '')).join(' · ') || 'Без конструкцій'}
                  </div>

                  {canSeeFinancials && !isPending && (quickTab === 'unpaid' || Number(o.totalTechPay) > 0) && (
                    <div className="text-xs flex items-center justify-between gap-2">
                      <span className="text-slate-500">{isPaid ? 'Виплачено:' : 'До виплати:'}</span>
                      <strong className="font-display font-extrabold tabular-nums">
                        {Number(o.totalTechPay) > 0 ? formatMoney(o.totalTechPay, o.currency || currency) : 'Не вказано'}
                      </strong>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums',
                        dueInfo.tone === 'danger' ? 'text-rose-500' : dueInfo.tone === 'warn' ? 'text-amber-500' : 'text-slate-400',
                      )}
                    >
                      <Clock className="w-3 h-3" /> {dueInfo.text}
                    </span>
                    {isPending && canViewAllOrders && can(PERMISSIONS.ORDERS_EDIT) ? (
                      <button
                        type="button"
                        onClick={(e) => openApproveModal(e, o)}
                        className="px-3 py-1 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-xs active:scale-95 transition cursor-pointer"
                      >
                        <Check className="w-3 h-3" /> Схвалити
                      </button>
                    ) : isUnpaidReady && canPayout ? (
                      <button
                        type="button"
                        onClick={(e) => openPayoutModal(e, o)}
                        className="px-3 py-1 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-xs active:scale-95 transition cursor-pointer"
                      >
                        <Wallet className="w-3 h-3" /> Виплатити
                      </button>
                    ) : !isPending && !isDone && can(PERMISSIONS.ORDERS_CHANGE_STATUS) ? (
                      <button
                        type="button"
                        onClick={(e) => handleMarkDone(e, o.id)}
                        className="px-3 py-1 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-xs active:scale-95 transition cursor-pointer"
                      >
                        <Check className="w-3 h-3" /> Виконано
                      </button>
                    ) : (
                      <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {isPending ? 'Очікує' : isPaid ? 'Оплачено' : 'Готово'}
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : viewMode === 'cards' && isStreamShell ? (
        /* ================================================================= */
        /* SHELL 2 (messenger / Стрічка Pro — Split Doctor Column + Feed)     */
        /* ================================================================= */
        <div className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] gap-4 items-start">
          <nav
            className="surface-card border border-slate-200/70 dark:border-white/10 p-2 flex lg:flex-col gap-1 overflow-x-auto lg:sticky lg:top-20"
            aria-label="Фільтр за лікарем"
          >
            <button
              type="button"
              onClick={() => setStreamDoctorId('all')}
              className={cn(
                'flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition',
                streamDoctorId === 'all'
                  ? 'primary-bg'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10',
              )}
            >
              <span>Усі лікарі</span>
              <span className="tabular-nums opacity-80">{displayedOrders.length}</span>
            </button>
            {groupedByDoctor.map((group) => (
              <button
                key={group.doctorId}
                type="button"
                onClick={() => setStreamDoctorId(group.doctorId)}
                className={cn(
                  'flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition text-left',
                  streamDoctorId === group.doctorId
                    ? 'accent-soft-bg accent-text font-bold'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10',
                )}
              >
                <span className="truncate">{group.doctorName}</span>
                <span className="tabular-nums opacity-70">{group.items.length}</span>
              </button>
            ))}
          </nav>

          <div className="surface-card border border-slate-200/70 dark:border-white/10 divide-y divide-slate-100 dark:divide-white/10 overflow-hidden">
            {displayedOrders
              .filter((o) => streamDoctorId === 'all' || (o.doctor?.id || 'unknown') === streamDoctorId)
              .map((o) => {
                const isPending = o.approvalStatus === 'pending';
                const isDone = !isPending && Boolean(o.status?.isFinal || o.status?.isCancelled);
                const isPaid = isDone && o.techPayoutStatus === 'paid';
                const isUnpaidReady = isDone && !o.status?.isCancelled && o.techPayoutStatus !== 'paid';
                const dueInfo = formatDueBadge(o.dueDate, isDone);
                return (
                  <div
                    key={o.id}
                    onClick={() => setOpenOrderId(o.id)}
                    className={cn(
                      'p-4 hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition cursor-pointer grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_240px_11rem] gap-3.5 items-center',
                      isPending && 'bg-amber-50/60 dark:bg-amber-950/20 border-l-4 border-l-amber-400',
                    )}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num text-xs font-bold text-slate-400">№{o.orderNumber}</span>
                        <span className="font-display font-extrabold text-base text-slate-900 dark:text-white truncate">
                          {o.patientName}
                        </span>
                        {o.priority === 'urgent' && <Badge color="#EF4444">ТЕРМІНОВО</Badge>}
                        <Badge color={isPending ? '#D97706' : o.status?.color}>
                          {isPending ? 'Очікує підтвердження' : o.status?.name}
                        </Badge>
                        {canSeeFinancials && isPaid && <Badge color="#10B981">Оплачено</Badge>}
                      </div>
                      <div className="text-xs text-slate-500">
                        {o.doctor?.fullName} · {(o.items || []).map((it: any) => localizeDentalLabel(it.titleSnapshot || '')).join(', ')}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
                        <span className={cn(dueInfo.tone === 'danger' && 'text-rose-500 font-bold', dueInfo.tone === 'warn' && 'text-amber-500 font-semibold')}>
                          {dueInfo.text}
                        </span>
                        {!isDoctor && orderTechnicianNames(o) && (
                          <span>{orderTechnicians(o).length > 1 ? 'Техніки' : 'Технік'}: {orderTechnicianNames(o)}</span>
                        )}
                        {canSeeFinancials && !isPending && Number(o.totalTechPay) > 0 && (
                          <span className="font-bold text-slate-700 dark:text-slate-200">
                            {formatMoney(o.totalTechPay, o.currency || currency)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="min-w-0">
                      <OrderToothSummary items={o.items} teeth={o.teeth} connections={o.toothConnections} />
                    </div>

                    <div className="flex items-center gap-2 justify-end shrink-0">
                      {isPending && canViewAllOrders && can(PERMISSIONS.ORDERS_EDIT) ? (
                        <Button
                          type="button"
                          size="sm"
                          pill
                          onClick={(e) => openApproveModal(e, o)}
                          className="!bg-emerald-600 hover:!bg-emerald-700 !text-white"
                        >
                          <Check className="w-3.5 h-3.5" /> Схвалити
                        </Button>
                      ) : isUnpaidReady && canPayout ? (
                        <Button
                          type="button"
                          size="sm"
                          pill
                          onClick={(e) => openPayoutModal(e, o)}
                          className="!bg-emerald-600 hover:!bg-emerald-700 !text-white"
                        >
                          <Wallet className="w-3.5 h-3.5" /> Виплатити
                        </Button>
                      ) : !isPending && !isDone && can(PERMISSIONS.ORDERS_CHANGE_STATUS) ? (
                        <Button
                          type="button"
                          size="sm"
                          pill
                          onClick={(e) => handleMarkDone(e, o.id)}
                          className="!bg-emerald-600 hover:!bg-emerald-700 !text-white"
                        >
                          <Check className="w-3.5 h-3.5" /> Виконано
                        </Button>
                      ) : null}
                      {can(PERMISSIONS.ORDERS_EDIT) && (
                        <IconCircleButton
                          size="sm"
                          title="Редагувати наряд"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/orders/${o.id}/edit`);
                          }}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </IconCircleButton>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      ) : viewMode === 'cards' ? (
        /* ================================================================= */
        /* SHELL 1 (workspace / Студія — Luminous Hero Cards Grouped by Doc) */
        /* ================================================================= */
        <div className="orders-card-layout">
          <div className="order-groups space-y-6 min-w-0">
          {groupedByDoctor.map((group) => {
            const isCollapsed = Boolean(collapsedDoctors[group.doctorId]);
            const countWord =
              group.items.length === 1
                ? 'наряд'
                : group.items.length >= 2 && group.items.length <= 4
                  ? 'наряди'
                  : 'нарядів';

            return (
              <section key={group.doctorId} id={`order-group-${group.doctorId}`} className="order-group space-y-3">
                <div className="order-group-heading w-full flex items-center justify-between gap-3 pb-2 border-b border-slate-200/80 dark:border-slate-800/80">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => group.doctorId !== 'unknown' && navigate(`/doctors/${group.doctorId}`)}
                      className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-white hover:accent-text truncate cursor-pointer transition text-left"
                      title="Відкрити сторінку лікаря та всі його наряди"
                    >
                      {group.doctorName}
                    </button>
                    {group.clinicName && (
                      <span className="text-xs sm:text-sm text-slate-400 truncate">
                        {group.clinicName}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() =>
                      setCollapsedDoctors((m) => ({ ...m, [group.doctorId]: !m[group.doctorId] }))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold primary-soft-bg primary-text dark:bg-white/10 dark:text-slate-200 shrink-0 cursor-pointer"
                  >
                    <span>
                      {group.items.length} {countWord}
                    </span>
                    <ChevronDown
                      className={cn(
                        'w-3.5 h-3.5 transition-transform',
                        isCollapsed ? 'rotate-0' : 'rotate-180',
                      )}
                    />
                  </button>
                </div>

                {/* Order Cards Grid */}
                {!isCollapsed && (
                  <div className="order-card-grid grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                    {group.items.map((o) => {
                      const isPending = o.approvalStatus === 'pending';
                      const isDone = !isPending && Boolean(o.status?.isFinal || o.status?.isCancelled);
                      const isPaid = isDone && o.techPayoutStatus === 'paid';
                      const isUnpaidReady = isDone && !o.status?.isCancelled && o.techPayoutStatus !== 'paid';
                      const dueInfo = formatDueBadge(o.dueDate, isDone);

                      return (
                        <div
                          key={o.id}
                          onClick={() => setOpenOrderId(o.id)}
                          className={cn(
                            'order-hero-card p-4.5 sm:p-5 cursor-pointer transition-all duration-200 flex flex-col justify-between gap-3.5 relative group min-w-0',
                            isPending && 'ring-2 ring-amber-400/90 shadow-amber-500/20',
                          )}
                        >
                          {/* Top Row: Patient Name + Order # + Status Dot */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <button type="button" className="order-card-patient block max-w-full text-left font-display font-extrabold text-lg leading-snug truncate cursor-pointer" onClick={(event) => {
                                event.stopPropagation();
                                setOpenOrderId(o.id);
                              }}>
                                {o.patientName}
                              </button>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-xs opacity-75 font-mono-num">
                                <span className="whitespace-nowrap">№{o.orderNumber}</span>
                                {o.toothShade && (
                                  <ShadeBadge shade={o.toothShade} />
                                )}
                                {o.priority === 'urgent' && (
                                  <span className="px-1.5 py-0.2 rounded bg-rose-500 text-white font-sans font-bold text-[10px] whitespace-nowrap">
                                    ТЕРМІНОВО
                                  </span>
                                )}
                                {canSeeFinancials && isPaid && (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-white font-sans font-bold text-[10px] whitespace-nowrap inline-flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" /> Оплачено
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold opacity-95">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{
                                    backgroundColor: isPending ? '#F59E0B' : o.status?.color || '#60A5FA',
                                  }}
                                />
                                <span>{isPending ? 'Очікує підтвердження' : o.status?.name}</span>
                              </span>
                              {can(PERMISSIONS.ORDERS_EDIT) && (
                                <button
                                  type="button"
                                  title="Редагувати наряд"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    navigate(`/orders/${o.id}/edit`);
                                  }}
                                  className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/25 flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {isPending && can(PERMISSIONS.ORDERS_DELETE) && (
                                <button
                                  type="button"
                                  title="Видалити наряд"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDeleteTarget(o);
                                  }}
                                  className="w-7 h-7 rounded-full bg-rose-500/20 hover:bg-rose-500/40 text-white flex items-center justify-center opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="order-card-divider h-px" />

                          {/* Miniature Dental Formula + Works List */}
                          <div className="space-y-2.5">
                            <OrderToothSummary items={o.items} teeth={o.teeth} connections={o.toothConnections} />

                            <div className="space-y-1 min-w-0">
                              {(o.items || []).slice(0, 3).map((it: any) => {
                                const pay = it.manualTechPay ?? it.metadata?.manualTechPay ?? null;
                                return (
                                  <div
                                    key={it.id}
                                    className="flex items-baseline justify-between gap-2 text-xs sm:text-sm"
                                  >
                                    <span className="opacity-90 truncate">
                                      {localizeDentalLabel(it.titleSnapshot || '')}
                                    </span>
                                    {!isDoctor && !hiddenBlocks.has('card_prices') && pay != null && pay > 0 && (
                                      <span className="font-display font-extrabold tabular-nums shrink-0 text-xs sm:text-sm">
                                        {formatMoney(pay, o.currency || currency)}
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                              {(o.items?.length || 0) > 3 && (
                                <div className="text-[11px] opacity-65">
                                  ще {o.items.length - 3} констр.
                                </div>
                              )}
                            </div>

                            {!isDoctor && orderTechnicians(o).length > 0 && (
                              <div className="text-[11px] opacity-75 truncate" title={orderTechnicianNames(o)}>
                                {orderTechnicians(o).length > 1 ? 'Техніки' : 'Технік'}:{' '}
                                <span className="font-semibold">{orderTechnicianNames(o)}</span>
                              </div>
                            )}

                            {/* Total payout strip on Unpaid tab / ready orders */}
                            {canSeeFinancials && !isPending && (quickTab === 'unpaid' || Number(o.totalTechPay) > 0) && (
                              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/15">
                                <div className="text-xs">
                                  <span className="opacity-75">
                                    {isPaid ? 'Виплачено:' : 'До виплати:'}
                                  </span>{' '}
                                  <strong className="font-display font-extrabold text-sm tabular-nums">
                                    {Number(o.totalTechPay) > 0
                                      ? formatMoney(o.totalTechPay, o.currency || currency)
                                      : 'Не вказано'}
                                  </strong>
                                </div>
                                {isUnpaidReady && (
                                  canPayout ? (
                                    <button
                                      type="button"
                                      onClick={(e) => openPayoutModal(e, o)}
                                      className="px-3 py-1 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-sm active:scale-95 transition cursor-pointer"
                                    >
                                      <Wallet className="w-3 h-3" /> Виплатити
                                    </button>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold opacity-75">
                                      <Lock className="w-3 h-3" /> Лише власник
                                    </span>
                                  )
                                )}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                                <span className="opacity-70 tabular-nums">
                                  {isPending ? 'Від лікаря:' : 'Видача:'} {formatDate(isPending ? o.submittedAt || o.createdAt : o.issuedDate || o.createdAt)}
                                </span>
                                <span
                                  className={cn(
                                    'inline-flex items-center gap-1 font-semibold tabular-nums',
                                    dueInfo.tone === 'danger'
                                      ? 'order-due-danger'
                                      : dueInfo.tone === 'warn'
                                        ? 'order-due-warn'
                                        : 'opacity-80',
                                  )}
                                >
                                  <Clock className="w-3.5 h-3.5 shrink-0" />
                                  <span>{dueInfo.text}</span>
                                </span>
                              </div>

                              <div className="flex items-center gap-2">
                                {isPending && canViewAllOrders && can(PERMISSIONS.ORDERS_EDIT) ? (
                                  <button
                                    type="button"
                                    onClick={(e) => openApproveModal(e, o)}
                                    className="px-3 py-1 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-sm active:scale-95 transition cursor-pointer"
                                  >
                                    <Check className="w-3 h-3" /> Схвалити
                                  </button>
                                ) : !isPending && !isDone && can(PERMISSIONS.ORDERS_CHANGE_STATUS) ? (
                                  <button
                                    type="button"
                                    onClick={(e) => handleMarkDone(e, o.id)}
                                    className="px-3 py-1 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-sm active:scale-95 transition cursor-pointer"
                                  >
                                    <Check className="w-3 h-3" /> Виконано
                                  </button>
                                ) : null}
                                {o._count?.attachments > 0 && (
                                  <span className="inline-flex items-center gap-0.5 opacity-75">
                                    <Paperclip className="w-3 h-3" /> {o._count.attachments}
                                  </span>
                                )}
                                {o._count?.comments > 0 && (
                                  <span className="inline-flex items-center gap-0.5 opacity-75">
                                    <MessageSquare className="w-3 h-3" /> {o._count.comments}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
          </div>
        </div>
      ) : viewMode === 'table' ? (
        /* CLEAN TABLE VIEW WITH DIRECT EDIT BUTTON */
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/90 dark:bg-slate-950/70 border-b border-slate-200/80 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  {visibleCols.includes('orderNumber') && (
                    <th className="table-cell-density text-left font-semibold">№ Наряду</th>
                  )}
                  {visibleCols.includes('patient') && (
                    <th className="table-cell-density text-left font-semibold">Пацієнт</th>
                  )}
                  {visibleCols.includes('doctor') && (
                    <th className="table-cell-density text-left font-semibold">Лікар</th>
                  )}
                  {visibleCols.includes('teeth') && (
                    <th className="table-cell-density text-left font-semibold">Зуби</th>
                  )}
                  {visibleCols.includes('works') && (
                    <th className="table-cell-density text-left font-semibold">Роботи</th>
                  )}
                  {visibleCols.includes('technician') && (
                    <th className="table-cell-density text-left font-semibold">Технік</th>
                  )}
                  {visibleCols.includes('status') && (
                    <th className="table-cell-density text-left font-semibold">Статус</th>
                  )}
                  {visibleCols.includes('issuedDate') && (
                    <th className="table-cell-density text-left font-semibold">Дата видачі</th>
                  )}
                  {visibleCols.includes('dueDate') && (
                    <th className="table-cell-density text-left font-semibold">Дедлайн</th>
                  )}
                  {visibleCols.includes('doctorPrice') && (
                    <th className="table-cell-density text-right font-semibold">Сума</th>
                  )}
                  {can(PERMISSIONS.ORDERS_EDIT) && <th className="table-cell-density w-10" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {displayedOrders.map((o) => {
                  const isOverdue = !o.status.isFinal && !o.status.isCancelled && new Date(o.dueDate) < now;
                  return (
                    <tr
                      key={o.id}
                      onClick={() => setOpenOrderId(o.id)}
                      className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition cursor-pointer"
                    >
                      {visibleCols.includes('orderNumber') && (
                        <td className="table-cell-density whitespace-nowrap">
                          <div className="font-mono-num font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                            {o.orderNumber}
                            {o.priority === 'urgent' && (
                              <span className="w-2 h-2 rounded-full bg-rose-500" title="Терміновий" />
                            )}
                          </div>
                        </td>
                      )}
                      {visibleCols.includes('patient') && (
                        <td className="table-cell-density">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {o.patientName}
                          </div>
                          {o.toothShade && (
                            <ShadeBadge shade={o.toothShade} className="mt-0.5" />
                          )}
                        </td>
                      )}
                      {visibleCols.includes('doctor') && (
                        <td
                          className="table-cell-density"
                          onClick={(e) => {
                            if (o.doctor?.id) {
                              e.stopPropagation();
                              navigate(`/doctors/${o.doctor.id}`);
                            }
                          }}
                        >
                          <div className="text-slate-700 dark:text-slate-300 hover:accent-text font-medium">
                            {o.doctor?.fullName}
                          </div>
                          <div className="text-[11px] text-slate-400">{o.doctor?.clinicName}</div>
                        </td>
                      )}
                      {visibleCols.includes('teeth') && (
                        <td className="table-cell-density font-mono-num text-xs text-slate-500 max-w-[130px] truncate">
                          {(o.teeth || []).map((t: any) => t.toothCode).join(', ') || '—'}
                        </td>
                      )}
                      {visibleCols.includes('works') && (
                        <td className="table-cell-density max-w-[200px] truncate text-xs text-slate-600 dark:text-slate-300">
                          {(o.items || []).map((i: any) => `${i.titleSnapshot} ×${i.quantity}`).join(', ')}
                        </td>
                      )}
                      {visibleCols.includes('technician') && (
                        <td className="table-cell-density text-xs text-slate-600 dark:text-slate-300">
                          {orderTechnicianNames(o) || (
                            <span className="text-slate-400 italic">Не призначено</span>
                          )}
                        </td>
                      )}
                      {visibleCols.includes('status') && (
                        <td className="table-cell-density" onClick={(e) => e.stopPropagation()}>
                          {o.approvalStatus === 'pending' ? (
                            <Badge color="#D97706">Очікує підтвердження</Badge>
                          ) : can(PERMISSIONS.ORDERS_CHANGE_STATUS) ? (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <select
                                value={o.statusId}
                                onChange={(e) => handleQuickStatus(o.id, e.target.value)}
                                style={{
                                  backgroundColor: `${o.status.color}1C`,
                                  color: o.status.color,
                                  borderColor: `${o.status.color}40`,
                                }}
                                className="h-7 px-2 rounded-full text-xs font-bold border cursor-pointer focus:outline-none"
                              >
                                {(statuses as any[]).map((st) => (
                                  <option key={st.id} value={st.id} className="text-slate-900 bg-white">
                                    {st.name}
                                  </option>
                                ))}
                              </select>
                              {canSeeFinancials && o.status?.isFinal && o.techPayoutStatus === 'paid' && (
                                <Badge color="#10B981" className="text-[10px]">Оплачено</Badge>
                              )}
                            </div>
                          ) : (
                            <Badge color={o.status.color}>{o.status.name}</Badge>
                          )}
                        </td>
                      )}
                      {visibleCols.includes('issuedDate') && (
                        <td className="table-cell-density text-xs tabular-nums whitespace-nowrap text-slate-500">
                          {formatDate(o.issuedDate || o.createdAt)}
                        </td>
                      )}
                      {visibleCols.includes('dueDate') && (
                        <td
                          className={cn(
                            'table-cell-density text-xs tabular-nums whitespace-nowrap font-medium',
                            isOverdue && 'text-rose-600 font-bold',
                          )}
                        >
                          {formatDate(o.dueDate)}
                        </td>
                      )}
                      {visibleCols.includes('doctorPrice') && (
                        <td className="table-cell-density text-right text-xs tabular-nums" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-2">
                            <span className="font-semibold">
                              {canSeeFinancials && Number(o.totalTechPay) > 0
                                ? formatMoney(o.totalTechPay, o.currency || currency)
                                : (o.items || []).filter((it: any) => (it.manualTechPay ?? 0) > 0).length > 0
                                  ? (o.items || [])
                                      .filter((it: any) => (it.manualTechPay ?? 0) > 0)
                                      .map((it: any) => formatMoney(it.manualTechPay, o.currency || currency))
                                      .join(' · ')
                                  : '—'}
                            </span>
                            {canPayout &&
                              o.approvalStatus !== 'pending' &&
                              o.status?.isFinal &&
                              !o.status?.isCancelled &&
                              o.techPayoutStatus !== 'paid' && (
                                <Button
                                  size="sm"
                                  pill
                                  onClick={(e) => openPayoutModal(e, o)}
                                  className="!h-7 !px-2.5 !text-[11px] !bg-emerald-600 hover:!bg-emerald-700 !text-white"
                                >
                                  Виплатити
                                </Button>
                              )}
                            {isIncomingMode && canViewAllOrders && can(PERMISSIONS.ORDERS_EDIT) && (
                              <Button
                                size="sm"
                                pill
                                onClick={(e) => openApproveModal(e, o)}
                                className="!h-7 !px-2.5 !text-[11px] !bg-emerald-600 hover:!bg-emerald-700 !text-white"
                              >
                                Схвалити
                              </Button>
                            )}
                          </div>
                        </td>
                      )}
                      {can(PERMISSIONS.ORDERS_EDIT) && (
                        <td className="table-cell-density text-right" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => navigate(`/orders/${o.id}/edit`)}
                            title="Редагувати"
                            className="p-1.5 rounded-full text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        /* KANBAN BOARD */
        <div className="orders-board flex gap-3.5 overflow-x-auto pb-4" aria-label="Наряди за статусами" tabIndex={0}>
          {(statuses as any[]).map((st) => {
            const colOrders = displayedOrders.filter((o) => o.statusId === st.id);
            return (
              <div
                key={st.id}
                className="orders-board-lane w-72 shrink-0 surface-card border border-slate-200/70 dark:border-slate-800 flex flex-col max-h-[74vh]"
              >
                <div className="p-3.5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: st.color }} />
                    <span className="font-bold text-xs text-slate-800 dark:text-slate-100">
                      {st.name}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-slate-400 tabular-nums">
                    {colOrders.length}
                  </span>
                </div>
                <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                  {colOrders.map((o) => {
                    const isOverdue = !st.isFinal && !st.isCancelled && new Date(o.dueDate) < now;
                    return (
                      <div
                        key={o.id}
                        onClick={() => setOpenOrderId(o.id)}
                        className="orders-board-card p-3.5 radius-control bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800 hover:border-[var(--accent)] cursor-pointer space-y-2 transition"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono-num text-[11px] font-bold text-slate-500">
                            {o.orderNumber}
                          </span>
                          {o.priority === 'urgent' && <Badge color="#EF4444">ТЕРМІНОВО</Badge>}
                        </div>
                        <div className="flex items-start justify-between gap-2">
                          <button type="button" className="text-left font-bold text-sm text-slate-900 dark:text-white leading-snug cursor-pointer" onClick={(event) => {
                            event.stopPropagation();
                            setOpenOrderId(o.id);
                          }}>
                            {o.patientName}
                          </button>
                          {can(PERMISSIONS.ORDERS_EDIT) && (
                            <button type="button" title="Редагувати наряд" className="p-1 shrink-0 cursor-pointer" onClick={(event) => {
                              event.stopPropagation();
                              navigate(`/orders/${o.id}/edit`);
                            }}>
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">{o.doctor?.fullName}</div>
                        <OrderToothSummary items={o.items} teeth={o.teeth} connections={o.toothConnections} />
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-800 text-xs">
                          <span
                            className={cn(
                              'tabular-nums',
                              isOverdue ? 'text-rose-600 font-bold' : 'text-slate-400',
                            )}
                          >
                            {formatDate(o.dueDate)}
                          </span>
                          {!st.isFinal && can(PERMISSIONS.ORDERS_CHANGE_STATUS) ? (
                            <button
                              type="button"
                              onClick={(e) => handleMarkDone(e, o.id)}
                              className="px-2.5 py-0.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3 h-3" /> Виконано
                            </button>
                          ) : (
                            <span className="font-bold tabular-nums text-slate-600 dark:text-slate-300">
                              {(o.items || []).length > 0 ? `${o.items.length} констр.` : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* DentBridge Floating Order-Created Pill Toast Banner with Liquid Countdown Bar */}
      {createdBanner && (
        <div
          key={`${createdBanner.id}-${createdBanner.nonce}`}
          className={cn(
            'fixed bottom-24 lg:bottom-6 inset-x-3 lg:left-auto lg:right-6 z-40 flex justify-center lg:justify-end pointer-events-none',
            bannerClosing ? 'toast-banner-exit' : 'animate-slideUp',
          )}
        >
          <div className="pointer-events-auto w-full max-w-md surface-card rounded-[24px] border border-slate-200/80 dark:border-slate-700 shadow-[0_14px_40px_rgba(15,23,42,0.22)] overflow-hidden">
            <div className="px-3.5 sm:px-4 py-3 flex items-center justify-between gap-2.5 sm:gap-3">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                    {createdBanner.patientName}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    Наряд {createdBanner.orderNumber} створено
                  </div>
                </div>
              </div>

              <button
                onClick={() => {
                  const id = createdBanner.id;
                  setBannerClosing(false);
                  setCreatedBanner(null);
                  setOpenOrderId(id);
                }}
                className="px-3.5 sm:px-4 py-2 rounded-full primary-bg text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer hover:opacity-95 active:scale-[0.98] transition"
              >
                <span>Відкрити</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="toast-liquid-track" aria-hidden="true">
              <div
                className="toast-liquid-fill"
                style={{ '--toast-duration': `${TOAST_DURATION_MS}ms` } as React.CSSProperties}
                onAnimationEnd={(e) => {
                  if (e.animationName === 'toastLiquidDrain') {
                    setBannerClosing(true);
                  }
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Order Detail Drawer */}
      <OrderDetailDrawer
        orderId={openOrderId}
        onClose={() => {
          setOpenOrderId(null);
          if (searchParams.has('open')) {
            searchParams.delete('open');
            setSearchParams(searchParams, { replace: true });
          }
        }}
        onEdit={(order) => {
          setOpenOrderId(null);
          navigate(`/orders/${order.id}/edit`);
        }}
      />

      <Modal
        open={saveFilterOpen}
        onClose={() => setSaveFilterOpen(false)}
        title="Зберегти поточний фільтр"
        size="sm"
        footer={
          <>
            <Button variant="outline" pill onClick={() => setSaveFilterOpen(false)}>
              Скасувати
            </Button>
            <Button pill onClick={handleSaveFilter}>
              Зберегти
            </Button>
          </>
        }
      >
        <Input
          label="Назва фільтра"
          value={filterName}
          onChange={(e) => setFilterName(e.target.value)}
          placeholder="Напр.: Термінові наряди в роботі"
        />
      </Modal>

      <Modal
        open={columnsOpen}
        onClose={() => setColumnsOpen(false)}
        title="Колонки таблиці"
        size="sm"
      >
        <div className="space-y-2">
          {ALL_COLUMNS.map((c) => (
            <label
              key={c.key}
              className="flex items-center justify-between p-2.5 radius-control bg-slate-50 dark:bg-slate-950 cursor-pointer"
            >
              <span className="text-sm font-medium">{c.label}</span>
              <input
                type="checkbox"
                checked={visibleCols.includes(c.key)}
                onChange={() => toggleColumn(c.key)}
              />
            </label>
          ))}
        </div>
      </Modal>

      {/* Payout Confirmation Modal (Owner only) */}
      <Modal
        open={Boolean(payoutOrder)}
        onClose={() => !payingOrder && setPayoutOrder(null)}
        title="Виплатити наряд"
        subtitle={payoutOrder ? `${payoutOrder.orderNumber} · ${payoutOrder.patientName}` : ''}
        size="sm"
        footer={
          <>
            <Button variant="outline" pill onClick={() => setPayoutOrder(null)} disabled={payingOrder}>
              Скасувати
            </Button>
            <Button
              pill
              onClick={submitPayout}
              disabled={payingOrder}
              className="!bg-emerald-600 hover:!bg-emerald-700 !text-white"
            >
              <Wallet className="w-4 h-4" />
              {payingOrder ? 'Виплата...' : 'Підтвердити виплату'}
            </Button>
          </>
        }
      >
        {payoutOrder && (
          <div className="space-y-3">
            {Number(payoutOrder.totalTechPay || 0) > 0 ? (
              <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800">
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Сума до виплати
                </div>
                <div className="font-display font-extrabold text-2xl tabular-nums text-emerald-800 dark:text-emerald-200 mt-0.5">
                  {formatMoney(payoutOrder.totalTechPay, payoutOrder.currency || currency)}
                </div>
                {orderTechnicianNames(payoutOrder) && (
                  <div className="text-xs text-emerald-700/80 dark:text-emerald-300/80 mt-1">
                    Технік(и): {orderTechnicianNames(payoutOrder)}
                  </div>
                )}
              </div>
            ) : (
              <Input
                label={`Сума до виплати (${currencyLabel}) *`}
                type="number"
                min={0.01}
                step="any"
                value={payoutAmount}
                onChange={(e) => setPayoutAmount(e.target.value)}
                placeholder="Наприклад, 500"
                required
              />
            )}
            <Select label="Спосіб виплати" value={payoutMethod} onChange={(e) => setPayoutMethod(e.target.value)}>
              <option value="cash">Готівка</option>
              <option value="card">На картку</option>
              <option value="bank_transfer">Банківський переказ</option>
              <option value="other">Інше</option>
            </Select>
            <Input
              label="Коментар (необов’язково)"
              value={payoutComment}
              onChange={(e) => setPayoutComment(e.target.value)}
              placeholder="Наприклад, виплачено повністю"
            />
          </div>
        )}
      </Modal>

      {/* Payout History Modal */}
      <Modal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="Історія виплат за нарядами"
        subtitle={
          payoutHistory?.summary
            ? `Усього виплат: ${payoutHistory.summary.count} · Сума: ${formatMoney(payoutHistory.summary.totalPaid, currency)}`
            : 'Журнал проведених виплат технікам'
        }
        size="lg"
      >
        {(payoutHistory?.items || []).length === 0 ? (
          <EmptyState
            icon={<History className="w-6 h-6" />}
            title="Виплат ще немає"
            description="Після оплати готових нарядів у вкладці «Невиплачені» записи з’являться тут."
          />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[60vh] overflow-y-auto">
            {(payoutHistory?.items || []).map((p: any) => (
              <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono-num font-bold text-xs text-slate-500">
                      №{p.orderNumberSnapshot}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setHistoryOpen(false);
                        setOpenOrderId(p.orderId);
                      }}
                      className="font-bold text-slate-900 dark:text-white hover:accent-text cursor-pointer"
                    >
                      {p.patientNameSnapshot}
                    </button>
                    <Badge color="#10B981" className="text-[10px]">
                      {PAYOUT_METHOD_LABELS[p.paymentMethod] || p.paymentMethod}
                    </Badge>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                    <span>Лікар: {p.doctorNameSnapshot}</span>
                    {p.technicianNamesSnapshot && <span>· Технік(и): {p.technicianNamesSnapshot}</span>}
                    <span>· {formatDateTime(p.paidAt)}</span>
                    {p.paidBy?.fullName && <span>· Виплатив: {p.paidBy.fullName}</span>}
                  </div>
                  {p.comment && <div className="text-xs text-slate-400 mt-0.5">{p.comment}</div>}
                </div>
                <div className="font-display font-extrabold text-base tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
                  {formatMoney(p.amount, p.currency || currency)}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Approve Doctor Order Modal */}
      <Modal
        open={Boolean(approveOrder)}
        onClose={() => !approvingOrder && setApproveOrder(null)}
        title="Схвалити наряд від лікаря"
        subtitle={approveOrder ? `${approveOrder.orderNumber} · ${approveOrder.patientName}` : ''}
        size="sm"
        footer={
          <>
            <Button variant="outline" pill onClick={() => setApproveOrder(null)} disabled={approvingOrder}>
              Скасувати
            </Button>
            <Button
              pill
              onClick={submitApprove}
              disabled={approvingOrder}
              className="!bg-emerald-600 hover:!bg-emerald-700 !text-white"
            >
              <Check className="w-4 h-4" />
              {approvingOrder ? 'Схвалення...' : 'Схвалити наряд'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-slate-500">
            Після схвалення наряд стане звичайним робочим нарядом і з’явиться у розділі «Наряди» зі статусом «В роботі».
          </p>
          <Input
            label={`Загальна вартість роботи (${currencyLabel})`}
            type="number"
            min={0}
            step="any"
            value={approveAmount}
            onChange={(e) => setApproveAmount(e.target.value)}
            placeholder="Необов’язково (наприклад, 500)"
          />
          {approveOrder && can(PERMISSIONS.ORDERS_EDIT) && (
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => {
                const id = approveOrder.id;
                setApproveOrder(null);
                navigate(`/orders/${id}/edit`);
              }}
            >
              <Edit3 className="w-3.5 h-3.5" /> Спочатку відредагувати деталі наряду
            </Button>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => !deletingOrder && setDeleteTarget(null)}
        onConfirm={confirmDeleteOrder}
        loading={deletingOrder}
        title="Видалити наряд від лікаря?"
        description={`Наряд ${deleteTarget?.orderNumber || ''} (${deleteTarget?.patientName || ''}) буде видалено.`}
        confirmLabel="Видалити"
      />
    </div>
  );
};
