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
  CheckCircle2,
  ArrowRight,
  Edit3,
  X,
} from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { apiRequest, buildDownloadUrl } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn, formatDate, formatMoney } from '@/lib/format';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  IconCircleButton,
  Input,
  Modal,
  SegmentedControl,
} from '@/components/ui/Primitives';
import { OrderDetailDrawer } from './OrderDetailDrawer';
import { toast } from 'sonner';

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
  { key: 'payment', label: 'Оплата' },
];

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

export const OrdersPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeLaboratory, can, preferences, setPreferences } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';
  const hiddenBlocks = new Set(preferences.hiddenBlocks || []);

  // Default to the gorgeous DentBridge Card view (grouped by doctor)!
  const [viewMode, setViewMode] = useState<'cards' | 'table' | 'kanban'>('cards');
  const [quickTab, setQuickTab] = useState<'all' | 'in_progress' | 'debt'>('all');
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

  // DentBridge floating "Order Created" confirmation banner (Screenshot #2/#3)
  const [createdBanner, setCreatedBanner] = useState<{
    id: string;
    orderNumber: string;
    patientName: string;
  } | null>(null);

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
      setCreatedBanner({
        id: createdId,
        orderNumber: searchParams.get('createdNum') || '',
        patientName: searchParams.get('createdPatient') || 'Новий наряд',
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
    const timer = setTimeout(() => setCreatedBanner(null), 6500);
    return () => clearTimeout(timer);
  }, [createdBanner]);

  const qs = new URLSearchParams();
  if (search.trim()) qs.set('search', search.trim());
  if (statusFilter !== 'all') qs.set('statusId', statusFilter);
  if (doctorFilter !== 'all') qs.set('doctorId', doctorFilter);
  if (techFilter !== 'all') qs.set('technicianId', techFilter);
  if (priorityFilter !== 'all') qs.set('priority', priorityFilter);
  if (overdueOnly) qs.set('overdue', 'true');

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ['orders', qs.toString()],
    queryFn: () => apiRequest(`/orders?${qs.toString()}`),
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
  });
  const { data: savedFilters = [] } = useQuery({
    queryKey: ['saved-filters', 'orders'],
    queryFn: () => apiRequest('/search/filters?module=orders'),
  });

  // Compute DentBridge tab buckets (All / In Progress / Debt)
  const counts = useMemo(() => {
    const list = orders as any[];
    const inProgress = list.filter((o) => !o.status?.isFinal && !o.status?.isCancelled);
    const debt = list.filter(
      (o) => !o.status?.isCancelled && (o.paymentStatus === 'unpaid' || o.paymentStatus === 'partial'),
    );
    return { all: list.length, inProgress: inProgress.length, debt: debt.length };
  }, [orders]);

  const displayedOrders = useMemo(() => {
    const list = orders as any[];
    if (quickTab === 'in_progress') {
      return list.filter((o) => !o.status?.isFinal && !o.status?.isCancelled);
    }
    if (quickTab === 'debt') {
      return list.filter(
        (o) => !o.status?.isCancelled && (o.paymentStatus === 'unpaid' || o.paymentStatus === 'partial'),
      );
    }
    return list;
  }, [orders, quickTab]);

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

  const now = new Date();

  return (
    <div className="space-y-4">
      {/* DentBridge Clean Header (Title + Circular Search & Filter Buttons) */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-slate-900 dark:text-white">
            {t('nav.orders')}
          </h1>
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

          {can(PERMISSIONS.ORDERS_CREATE) && (
            <Button
              pill
              size="md"
              onClick={() => navigate('/orders/new')}
              className="hidden sm:inline-flex"
            >
              <Plus className="w-4 h-4" />
              <span>{t('app.newOrder')}</span>
            </Button>
          )}
        </div>
      </div>

      {/* DentBridge Segmented Pill Tabs: Всі | В роботі | Борг */}
      <SegmentedControl
        className="w-full sm:w-auto sm:min-w-[360px]"
        value={quickTab}
        onChange={(v) => setQuickTab(v as any)}
        options={[
          { id: 'all', label: 'Всі', count: counts.all },
          { id: 'in_progress', label: 'В роботі', count: counts.inProgress },
          { id: 'debt', label: 'Борг', count: counts.debt > 0 ? counts.debt : undefined },
        ]}
      />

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
              {can(PERMISSIONS.FINANCE_EXPORT) && (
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
              value={techFilter}
              onChange={(e) => setTechFilter(e.target.value)}
              className="h-9.5 px-3 radius-control text-xs font-medium bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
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
            title="Нарядів не знайдено"
            description="Змініть вкладку або створіть новий наряд в один клік"
            action={
              can(PERMISSIONS.ORDERS_CREATE) && (
                <Button pill onClick={() => navigate('/orders/new')}>
                  <Plus className="w-4 h-4" /> Створити наряд
                </Button>
              )
            }
          />
        </Card>
      ) : viewMode === 'cards' ? (
        /* DENTBRIDGE DOCTOR-GROUPED HERO NAVY CARDS (directly inspired by Screenshots #2 & #3!) */
        <div className="space-y-6">
          {groupedByDoctor.map((group) => {
            const isCollapsed = Boolean(collapsedDoctors[group.doctorId]);
            const countWord =
              group.items.length === 1
                ? 'наряд'
                : group.items.length >= 2 && group.items.length <= 4
                  ? 'наряди'
                  : 'нарядів';

            return (
              <section key={group.doctorId} className="space-y-3">
                {/* Doctor Group Header Row */}
                <div className="w-full flex items-center justify-between gap-3 pb-2 border-b border-slate-200/80 dark:border-slate-800/80">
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
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                    {group.items.map((o) => {
                      const isDone = Boolean(o.status?.isFinal || o.status?.isCancelled);
                      const dueInfo = formatDueBadge(o.dueDate, isDone);

                      return (
                        <div
                          key={o.id}
                          onClick={() => setOpenOrderId(o.id)}
                          className="order-hero-card p-4.5 sm:p-5 cursor-pointer transition-all duration-200 flex flex-col justify-between gap-3.5 relative group"
                        >
                          {/* Top Row: Patient Name + Order # + Status Dot */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-display font-extrabold text-lg leading-snug truncate">
                                {o.patientName}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-xs opacity-75 font-mono-num">
                                <span className="whitespace-nowrap">№{o.orderNumber}</span>
                                {o.toothShade && (
                                  <span className="px-1.5 py-0.2 rounded bg-white/15 font-sans font-bold text-[10px] whitespace-nowrap">
                                    {o.toothShade}
                                  </span>
                                )}
                                {o.priority === 'urgent' && (
                                  <span className="px-1.5 py-0.2 rounded bg-rose-500 text-white font-sans font-bold text-[10px] whitespace-nowrap">
                                    ТЕРМІНОВО
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold opacity-95">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: o.status?.color || '#60A5FA' }}
                                />
                                <span>{o.status?.name}</span>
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
                            </div>
                          </div>

                          {/* Hairline Divider (like Screenshot #2) */}
                          <div className="h-px bg-white/14" />

                          {/* Individual Constructions + Manual Technician Pay (NO auto-summing!) */}
                          <div className="space-y-2">
                            <div className="space-y-1">
                              {(o.items || []).slice(0, 3).map((it: any) => {
                                const pay = it.manualTechPay ?? it.metadata?.manualTechPay ?? null;
                                return (
                                  <div
                                    key={it.id}
                                    className="flex items-baseline justify-between gap-2 text-xs sm:text-sm"
                                  >
                                    <span className="opacity-90 truncate">
                                      {it.titleSnapshot}
                                      {it.toothCodes?.length > 0 && (
                                        <span className="opacity-65 font-mono-num text-[11px]">
                                          {' '}
                                          ({it.toothCodes.join(', ')})
                                        </span>
                                      )}
                                    </span>
                                    {!hiddenBlocks.has('card_prices') && pay != null && pay > 0 && (
                                      <span className="font-display font-extrabold tabular-nums shrink-0 text-xs sm:text-sm">
                                        {formatMoney(pay, o.currency || currency)}
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                              {(o.items?.length || 0) > 3 && (
                                <div className="text-[11px] opacity-65">
                                  + ещё {o.items.length - 3} констр.
                                </div>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2 text-xs">
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                                <span className="opacity-70 tabular-nums">
                                  Видача: {formatDate(o.issuedDate || o.createdAt)}
                                </span>
                                <span
                                  className={cn(
                                    'inline-flex items-center gap-1 font-semibold tabular-nums',
                                    dueInfo.tone === 'danger'
                                      ? 'text-rose-300'
                                      : dueInfo.tone === 'warn'
                                        ? 'text-amber-300'
                                        : 'opacity-80',
                                  )}
                                >
                                  <Clock className="w-3.5 h-3.5 shrink-0" />
                                  <span>{dueInfo.text}</span>
                                </span>
                              </div>

                              <div className="flex items-center gap-2.5 opacity-75">
                                {o.technician?.user?.fullName && (
                                  <span className="truncate max-w-[110px]">
                                    {o.technician.user.fullName.split(' ')[0]}
                                  </span>
                                )}
                                {o._count?.attachments > 0 && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <Paperclip className="w-3 h-3" /> {o._count.attachments}
                                  </span>
                                )}
                                {o._count?.comments > 0 && (
                                  <span className="inline-flex items-center gap-0.5">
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
                  {visibleCols.includes('payment') && (
                    <th className="table-cell-density text-center font-semibold">Оплата</th>
                  )}
                  {can(PERMISSIONS.ORDERS_EDIT) && <th className="table-cell-density w-10" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {displayedOrders.map((o) => {
                  const isOverdue = !o.status.isFinal && !o.status.isCancelled && new Date(o.dueDate) < now;
                  const payColors: Record<string, string> = {
                    paid: '#10B981',
                    partial: '#F59E0B',
                    unpaid: '#EF4444',
                    overpaid: '#6366F1',
                  };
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
                            <div className="text-[11px] text-slate-400">VITA: {o.toothShade}</div>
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
                          {o.technician?.user?.fullName || (
                            <span className="text-slate-400 italic">Не призначено</span>
                          )}
                        </td>
                      )}
                      {visibleCols.includes('status') && (
                        <td className="table-cell-density" onClick={(e) => e.stopPropagation()}>
                          {can(PERMISSIONS.ORDERS_CHANGE_STATUS) ? (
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
                        <td className="table-cell-density text-right text-xs tabular-nums">
                          {(o.items || []).filter((it: any) => (it.manualTechPay ?? 0) > 0).length > 0
                            ? (o.items || [])
                                .filter((it: any) => (it.manualTechPay ?? 0) > 0)
                                .map((it: any) => formatMoney(it.manualTechPay, o.currency || currency))
                                .join(' · ')
                            : '—'}
                        </td>
                      )}
                      {visibleCols.includes('payment') && (
                        <td className="table-cell-density text-center">
                          <Badge color={payColors[o.paymentStatus] || '#64748B'}>
                            {t(`orders.paymentStatuses.${o.paymentStatus}`)}
                          </Badge>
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
        <div className="flex gap-3.5 overflow-x-auto pb-4">
          {(statuses as any[]).map((st) => {
            const colOrders = displayedOrders.filter((o) => o.statusId === st.id);
            return (
              <div
                key={st.id}
                className="w-72 shrink-0 surface-card border border-slate-200/70 dark:border-slate-800 flex flex-col max-h-[74vh]"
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
                        className="p-3.5 radius-control bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800 hover:border-[var(--accent)] cursor-pointer space-y-2 transition"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono-num text-[11px] font-bold text-slate-500">
                            {o.orderNumber}
                          </span>
                          {o.priority === 'urgent' && <Badge color="#EF4444">ТЕРМІНОВО</Badge>}
                        </div>
                        <div className="font-bold text-sm text-slate-900 dark:text-white leading-snug">
                          {o.patientName}
                        </div>
                        <div className="text-xs text-slate-500">{o.doctor?.fullName}</div>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-slate-800 text-xs">
                          <span
                            className={cn(
                              'tabular-nums',
                              isOverdue ? 'text-rose-600 font-bold' : 'text-slate-400',
                            )}
                          >
                            {formatDate(o.dueDate)}
                          </span>
                          <span className="font-bold tabular-nums text-slate-600 dark:text-slate-300">
                            {(o.items || []).length > 0 ? `${o.items.length} констр.` : ''}
                          </span>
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

      {/* DentBridge Floating Order-Created Pill Toast Banner (Screenshot #2/#3!) */}
      {createdBanner && (
        <div className="fixed bottom-22 lg:bottom-6 inset-x-3 lg:left-auto lg:right-6 z-40 flex justify-center lg:justify-end pointer-events-none animate-slideUp">
          <div className="pointer-events-auto w-full max-w-md surface-card rounded-[24px] border border-slate-200/80 dark:border-slate-700 shadow-[0_14px_40px_rgba(15,23,42,0.2)] overflow-hidden">
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                    {createdBanner.patientName}
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    Наряд {createdBanner.orderNumber} створено
                  </div>
                </div>
              </div>

              <button
                onClick={() => {
                  const id = createdBanner.id;
                  setCreatedBanner(null);
                  setOpenOrderId(id);
                }}
                className="px-4 py-2 rounded-full primary-bg text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer hover:opacity-95"
              >
                <span>Відкрити</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="h-1 bg-emerald-500 w-3/4" />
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
    </div>
  );
};
