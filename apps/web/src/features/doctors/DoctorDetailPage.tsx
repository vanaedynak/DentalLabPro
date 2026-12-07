import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft,
  Plus,
  CreditCard,
  Edit3,
  Phone,
  Mail,
  MapPin,
  Building2,
  Search,
  X,
  ArrowUpDown,
  AlertCircle,
  Clock,
  Calendar,
  FileText,
  Receipt,
  Camera,
  Tag,
} from 'lucide-react';
import { PERMISSIONS, formatToothRanges } from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn, formatDate, formatMoney } from '@/lib/format';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  GroupedSection,
  IconCircleButton,
  Input,
  Modal,
  SegmentedControl,
  Select,
} from '@/components/ui/Primitives';
import { PhotoManager, uploadEntityMedia, type MediaItem } from '@/components/ui/PhotoManager';
import { DoctorFormModal } from '@/components/forms/DoctorFormModal';
import { OrderDetailDrawer } from '@/features/orders/OrderDetailDrawer';
import { toast } from 'sonner';

const PAY_LABELS: Record<string, { label: string; color: string }> = {
  paid: { label: 'Оплачено', color: '#10B981' },
  partial: { label: 'Частково', color: '#F59E0B' },
  unpaid: { label: 'Не оплачено', color: '#EF4444' },
  overpaid: { label: 'Переплата', color: '#6366F1' },
};

type SortField = 'issuedDate' | 'dueDate' | 'totalDoctorPrice' | 'patientName' | 'orderNumber';

export const DoctorDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeLaboratory, can } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';
  const canManage = can(PERMISSIONS.DOCTORS_MANAGE);

  const [sectionTab, setSectionTab] = useState<'orders' | 'payments' | 'info'>('orders');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [techFilter, setTechFilter] = useState('all');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortField>('issuedDate');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');

  const [openOrderId, setOpenOrderId] = useState<string | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payForm, setPayForm] = useState({
    amount: '',
    paymentMethod: 'cash',
    kind: 'payment',
    comment: '',
  });

  const { data: doctor, isLoading } = useQuery({
    queryKey: ['doctor', id],
    queryFn: () => apiRequest(`/doctors/${id}`),
    enabled: Boolean(id),
  });

  const { data: statuses = [] } = useQuery({
    queryKey: ['statuses'],
    queryFn: () => apiRequest('/orders/statuses'),
  });

  const orders: any[] = doctor?.orders || [];

  const techniciansInOrders = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of orders) {
      if (o.technician?.id && o.technician?.user?.fullName) {
        map.set(o.technician.id, o.technician.user.fullName);
      }
    }
    return Array.from(map.entries()).map(([tid, name]) => ({ id: tid, name }));
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const nowMs = Date.now();
    const q = search.trim().toLowerCase();

    const list = orders.filter((o) => {
      if (statusFilter !== 'all' && o.statusId !== statusFilter) return false;
      if (paymentFilter !== 'all' && o.paymentStatus !== paymentFilter) return false;
      if (techFilter !== 'all' && (o.technicianId || 'unassigned') !== techFilter) return false;
      if (overdueOnly) {
        const isDone = Boolean(o.status?.isFinal || o.status?.isCancelled);
        if (isDone || new Date(o.dueDate).getTime() >= nowMs) return false;
      }
      if (q) {
        const worksText = (o.items || []).map((it: any) => it.titleSnapshot || '').join(' ').toLowerCase();
        const teethText = (o.teeth || []).map((t: any) => t.toothCode || '').join(' ');
        const techText = (o.technician?.user?.fullName || '').toLowerCase();
        const match =
          (o.orderNumber || '').toLowerCase().includes(q) ||
          (o.patientName || '').toLowerCase().includes(q) ||
          worksText.includes(q) ||
          teethText.includes(q) ||
          techText.includes(q);
        if (!match) return false;
      }
      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'issuedDate': {
          const da = new Date(a.issuedDate || a.createdAt).getTime();
          const db = new Date(b.issuedDate || b.createdAt).getTime();
          return (da - db) * dir;
        }
        case 'dueDate': {
          const da = new Date(a.dueDate).getTime();
          const db = new Date(b.dueDate).getTime();
          return (da - db) * dir;
        }
        case 'totalDoctorPrice':
          return ((Number(a.totalDoctorPrice) || 0) - (Number(b.totalDoctorPrice) || 0)) * dir;
        case 'patientName':
          return (a.patientName || '').localeCompare(b.patientName || '', 'uk') * dir;
        case 'orderNumber':
          return (a.orderNumber || '').localeCompare(b.orderNumber || '') * dir;
      }
    });
  }, [orders, search, statusFilter, paymentFilter, techFilter, overdueOnly, sortBy, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir('desc');
    }
  };

  const savePayment = async () => {
    if (!doctor) return;
    try {
      await apiRequest('/finance/payments', {
        method: 'POST',
        body: {
          doctorId: doctor.id,
          amount: Number(payForm.amount),
          paymentMethod: payForm.paymentMethod,
          kind: payForm.kind,
          comment: payForm.comment,
        },
      });
      queryClient.invalidateQueries({ queryKey: ['doctors'] });
      queryClient.invalidateQueries({ queryKey: ['doctor', doctor.id] });
      queryClient.invalidateQueries({ queryKey: ['finance'] });
      setPayModalOpen(false);
      toast.success('Оплату лікаря зараховано');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleUploadDoctorPhotos = async (files: File[]) => {
    if (!id) return;
    await uploadEntityMedia('doctor', id, files, { setAsAvatar: !doctor?.avatarUrl });
    queryClient.invalidateQueries({ queryKey: ['doctor', id] });
    queryClient.invalidateQueries({ queryKey: ['doctors'] });
    toast.success(`Додано фото: ${files.length}`);
  };

  const handleReplaceDoctorPhoto = async (item: MediaItem, newFile: File) => {
    const fd = new FormData();
    fd.append('file', newFile);
    await apiRequest(`/media/${item.id}`, { method: 'PATCH', body: fd, isFormData: true });
    queryClient.invalidateQueries({ queryKey: ['doctor', id] });
    queryClient.invalidateQueries({ queryKey: ['doctors'] });
  };

  const handleDeleteDoctorPhoto = async (item: MediaItem) => {
    await apiRequest(`/media/${item.id}`, { method: 'DELETE' });
    queryClient.invalidateQueries({ queryKey: ['doctor', id] });
    queryClient.invalidateQueries({ queryKey: ['doctors'] });
    toast.success('Фото видалено');
  };

  const activeFiltersCount = [
    statusFilter !== 'all',
    paymentFilter !== 'all',
    techFilter !== 'all',
    overdueOnly,
    Boolean(search.trim()),
  ].filter(Boolean).length;

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setPaymentFilter('all');
    setTechFilter('all');
    setOverdueOnly(false);
  };

  if (isLoading) {
    return <Card className="py-16 text-center text-sm text-slate-400">Завантаження картки лікаря...</Card>;
  }

  if (!doctor) {
    return (
      <Card>
        <EmptyState
          icon={<AlertCircle className="w-6 h-6" />}
          title="Лікаря не знайдено"
          action={
            <Button pill onClick={() => navigate('/doctors')}>
              Повернутись до списку лікарів
            </Button>
          }
        />
      </Card>
    );
  }

  const nowMs = Date.now();
  const inProgressCount = orders.filter((o) => !o.status?.isFinal && !o.status?.isCancelled).length;
  const overdueCount = orders.filter(
    (o) => !o.status?.isFinal && !o.status?.isCancelled && new Date(o.dueDate).getTime() < nowMs,
  ).length;

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <IconCircleButton onClick={() => navigate('/doctors')} title="Назад до лікарів">
            <ChevronLeft className="w-5 h-5" />
          </IconCircleButton>
          <div className="flex items-center gap-3 min-w-0">
            {doctor.avatarUrl ? (
              <img
                src={doctor.avatarUrl}
                alt={doctor.fullName}
                className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-full primary-bg flex items-center justify-center font-display font-extrabold text-sm shrink-0">
                {doctor.fullName?.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display font-extrabold text-xl sm:text-2xl tracking-tight text-slate-900 dark:text-white truncate">
                  {doctor.fullName}
                </h1>
                {doctor.defaultDiscountPct > 0 && (
                  <Badge color="#7C3AED">Знижка -{doctor.defaultDiscountPct}%</Badge>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                {doctor.clinicName && (
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5" /> {doctor.clinicName}
                  </span>
                )}
                {doctor.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5" /> {doctor.phone}
                  </span>
                )}
                {doctor.email && (
                  <span className="inline-flex items-center gap-1 hidden sm:inline-flex">
                    <Mail className="w-3.5 h-3.5" /> {doctor.email}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Direct Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {can(PERMISSIONS.ORDERS_CREATE) && (
            <Button
              pill
              size="md"
              onClick={() => navigate(`/orders/new?doctorId=${doctor.id}`)}
            >
              <Plus className="w-4 h-4" /> Створити наряд
            </Button>
          )}
          {can(PERMISSIONS.FINANCE_RECEIVE_PAYMENT) && (
            <Button
              variant="outline"
              pill
              size="md"
              onClick={() => {
                setPayForm({
                  amount: String(Math.max(0, doctor.debt || 0)),
                  paymentMethod: 'cash',
                  kind: 'payment',
                  comment: '',
                });
                setPayModalOpen(true);
              }}
            >
              <CreditCard className="w-4 h-4" /> Оплата
            </Button>
          )}
          {canManage && (
            <Button
              variant="secondary"
              pill
              size="md"
              onClick={() => setEditModalOpen(true)}
            >
              <Edit3 className="w-4 h-4" />
              <span className="hidden sm:inline">Редагувати</span>
            </Button>
          )}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card padding="sm">
          <div className="text-[11px] font-semibold text-slate-400">Усього нарядів</div>
          <div className="font-display font-extrabold text-xl tabular-nums mt-0.5">
            {orders.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            В роботі: <strong>{inProgressCount}</strong>
            {overdueCount > 0 && (
              <span className="text-rose-500 font-bold ml-1.5">· Простроч.: {overdueCount}</span>
            )}
          </div>
        </Card>
        <Card padding="sm">
          <div className="text-[11px] font-semibold text-slate-400">Загальна сума</div>
          <div className="font-display font-extrabold text-xl tabular-nums mt-0.5">
            {formatMoney(doctor.totalOrdersAmount, currency)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Нараховано по нарядах</div>
        </Card>
        <Card padding="sm">
          <div className="text-[11px] font-semibold text-slate-400">Оплачено</div>
          <div className="font-display font-extrabold text-xl tabular-nums text-emerald-600 mt-0.5">
            {formatMoney(doctor.totalPaid, currency)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Платежів: {doctor.payments?.length || 0}
          </div>
        </Card>
        <Card padding="sm">
          <div className="text-[11px] font-semibold text-slate-400">Баланс / Борг</div>
          <div
            className={cn(
              'font-display font-extrabold text-xl tabular-nums mt-0.5',
              doctor.debt > 0 ? 'text-rose-600' : 'text-emerald-600',
            )}
          >
            {formatMoney(doctor.debt, currency)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {doctor.debt > 0 ? 'Очікує оплати' : 'Без боргу'}
          </div>
        </Card>
        <Card padding="sm" className="col-span-2 lg:col-span-1">
          <div className="text-[11px] font-semibold text-slate-400">Інд. прайси</div>
          <div className="font-display font-extrabold text-xl tabular-nums mt-0.5">
            {doctor.priceOverrides?.length || 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {doctor.creditLimit ? `Ліміт: ${formatMoney(doctor.creditLimit, currency)}` : 'Особливі розцінки'}
          </div>
        </Card>
      </div>

      {/* Section Switcher */}
      <SegmentedControl
        className="w-full sm:w-auto"
        value={sectionTab}
        onChange={(v) => setSectionTab(v as any)}
        options={[
          { id: 'orders', label: 'Усі наряди', count: orders.length },
          { id: 'payments', label: 'Оплати', count: doctor.payments?.length || 0 },
          { id: 'info', label: 'Профіль, прайс та фото' },
        ]}
      />

      {/* TAB 1: ALL ORDERS OF THIS DOCTOR */}
      {sectionTab === 'orders' && (
        <div className="space-y-3.5">
          {/* Search + Filters + Sorting Toolbar */}
          <Card padding="sm" className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Пошук за № наряду, пацієнтом, роботою, зубом або техніком..."
                  className="w-full h-10 pl-10 pr-9 rounded-full text-sm bg-slate-100/80 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 focus:outline-none focus:border-[var(--accent)]"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-10 px-3 radius-control text-xs font-semibold bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
              >
                <option value="all">Усі статуси</option>
                {(statuses as any[]).map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>

              <select
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value)}
                className="h-10 px-3 radius-control text-xs font-semibold bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
              >
                <option value="all">Усі оплати</option>
                <option value="unpaid">Не оплачено</option>
                <option value="partial">Частково</option>
                <option value="paid">Оплачено</option>
              </select>

              <select
                value={techFilter}
                onChange={(e) => setTechFilter(e.target.value)}
                className="h-10 px-3 radius-control text-xs font-semibold bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
              >
                <option value="all">Усі техніки</option>
                <option value="unassigned">Не призначено</option>
                {techniciansInOrders.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setOverdueOnly((v) => !v)}
                className={cn(
                  'h-10 px-3.5 rounded-full text-xs font-semibold border transition cursor-pointer inline-flex items-center gap-1.5',
                  overdueOnly
                    ? 'bg-rose-500 text-white border-rose-500'
                    : 'bg-slate-100/80 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300',
                )}
              >
                <AlertCircle className="w-3.5 h-3.5" /> Прострочені
              </button>
            </div>

            {/* Sorting Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-slate-400 font-semibold inline-flex items-center gap-1 mr-1">
                  <ArrowUpDown className="w-3.5 h-3.5" /> Сортування:
                </span>
                {(
                  [
                    { id: 'issuedDate', label: 'Дата видачі' },
                    { id: 'dueDate', label: 'Дедлайн' },
                    { id: 'totalDoctorPrice', label: 'Вартість' },
                    { id: 'patientName', label: 'Пацієнт' },
                    { id: 'orderNumber', label: '№ Наряду' },
                  ] as Array<{ id: SortField; label: string }>
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleSort(s.id)}
                    className={cn(
                      'px-2.5 py-1 rounded-full font-semibold transition cursor-pointer',
                      sortBy === s.id
                        ? 'primary-bg'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700',
                    )}
                  >
                    {s.label} {sortBy === s.id ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-400">
                  Показано: <strong className="text-slate-700 dark:text-slate-200">{filteredOrders.length}</strong> з {orders.length}
                </span>
                {activeFiltersCount > 0 && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="text-rose-500 hover:underline font-semibold cursor-pointer"
                  >
                    Скинути фільтри
                  </button>
                )}
              </div>
            </div>
          </Card>

          {filteredOrders.length === 0 ? (
            <Card>
              <EmptyState
                icon={<FileText className="w-6 h-6" />}
                title="Нарядів не знайдено"
                description={
                  orders.length === 0
                    ? 'У цього лікаря ще немає нарядів. Створіть перший наряд прямо звідси.'
                    : 'Спробуйте змінити параметри пошуку або фільтрів.'
                }
                action={
                  can(PERMISSIONS.ORDERS_CREATE) && (
                    <Button pill onClick={() => navigate(`/orders/new?doctorId=${doctor.id}`)}>
                      <Plus className="w-4 h-4" /> Створити наряд для лікаря
                    </Button>
                  )
                }
              />
            </Card>
          ) : (
            <>
              {/* Desktop Full Table */}
              <Card padding="none" className="hidden md:block overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50/90 dark:bg-slate-950/70 border-b border-slate-200/80 dark:border-slate-800 text-xs text-slate-500">
                      <tr>
                        <th className="table-cell-density text-left font-semibold">№ Наряду</th>
                        <th className="table-cell-density text-left font-semibold">Пацієнт</th>
                        <th className="table-cell-density text-left font-semibold">Дата видачі</th>
                        <th className="table-cell-density text-left font-semibold">Дедлайн</th>
                        <th className="table-cell-density text-left font-semibold">Призначені роботи</th>
                        <th className="table-cell-density text-left font-semibold">Технік</th>
                        <th className="table-cell-density text-right font-semibold">Вартість</th>
                        <th className="table-cell-density text-left font-semibold">Статус</th>
                        <th className="table-cell-density text-center font-semibold">Оплата</th>
                        {can(PERMISSIONS.ORDERS_EDIT) && <th className="table-cell-density w-10" />}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {filteredOrders.map((o) => {
                        const isDone = Boolean(o.status?.isFinal || o.status?.isCancelled);
                        const isOverdue = !isDone && new Date(o.dueDate).getTime() < nowMs;
                        const payMeta = PAY_LABELS[o.paymentStatus] || PAY_LABELS.unpaid;
                        return (
                          <tr
                            key={o.id}
                            onClick={() => setOpenOrderId(o.id)}
                            className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition cursor-pointer"
                          >
                            <td className="table-cell-density whitespace-nowrap">
                              <div className="font-mono-num font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                                {o.orderNumber}
                                {o.priority === 'urgent' && (
                                  <span className="w-2 h-2 rounded-full bg-rose-500" title="Терміновий" />
                                )}
                              </div>
                            </td>
                            <td className="table-cell-density">
                              <div className="font-semibold text-slate-900 dark:text-white">
                                {o.patientName}
                              </div>
                              {o.toothShade && (
                                <div className="text-[11px] text-slate-400">VITA: {o.toothShade}</div>
                              )}
                            </td>
                            <td className="table-cell-density whitespace-nowrap text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                              {formatDate(o.issuedDate || o.createdAt)}
                            </td>
                            <td className="table-cell-density whitespace-nowrap text-xs tabular-nums">
                              <span
                                className={cn(
                                  'font-semibold',
                                  isOverdue ? 'text-rose-600 font-bold' : 'text-slate-700 dark:text-slate-300',
                                )}
                              >
                                {formatDate(o.dueDate)}
                              </span>
                            </td>
                            <td className="table-cell-density max-w-[260px]">
                              <div className="space-y-1">
                                {(o.items || []).slice(0, 3).map((it: any, idx: number) => (
                                  <div key={it.id || idx} className="text-xs flex items-center gap-1.5 truncate">
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: it.workItem?.defaultColor || '#3B82F6' }}
                                    />
                                    <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                                      {it.titleSnapshot}
                                    </span>
                                    <span className="text-slate-400 shrink-0 tabular-nums">×{it.quantity}</span>
                                    {it.toothCodes?.length > 0 && (
                                      <span className="font-mono-num text-[10px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 shrink-0">
                                        {formatToothRanges(it.toothCodes)}
                                      </span>
                                    )}
                                  </div>
                                ))}
                                {(o.items?.length || 0) > 3 && (
                                  <div className="text-[11px] text-slate-400">
                                    + ще {o.items.length - 3} робіт
                                  </div>
                                )}
                              </div>
                            </td>
                            <td className="table-cell-density text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {o.technician?.user?.fullName || (
                                <span className="text-slate-400">Не призначено</span>
                              )}
                            </td>
                            <td className="table-cell-density text-right whitespace-nowrap">
                              <div className="font-display font-extrabold tabular-nums text-slate-900 dark:text-white">
                                {formatMoney(o.totalDoctorPrice, o.currency || currency)}
                              </div>
                              {o.isManualTotalPrice && (
                                <div className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">
                                  Ручна (прайс: {formatMoney(o.autoDoctorPrice, o.currency || currency)})
                                </div>
                              )}
                            </td>
                            <td className="table-cell-density whitespace-nowrap">
                              <Badge color={o.status?.color}>{o.status?.name}</Badge>
                            </td>
                            <td className="table-cell-density text-center whitespace-nowrap">
                              <Badge color={payMeta.color}>{payMeta.label}</Badge>
                              {o.debtAmount > 0 && (
                                <div className="text-[10px] text-rose-500 font-semibold tabular-nums mt-0.5">
                                  Борг: {formatMoney(o.debtAmount, o.currency || currency)}
                                </div>
                              )}
                            </td>
                            {can(PERMISSIONS.ORDERS_EDIT) && (
                              <td className="table-cell-density text-right">
                                <button
                                  type="button"
                                  title="Редагувати наряд"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    navigate(`/orders/${o.id}/edit`);
                                  }}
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

              {/* Mobile / Android Touch Cards */}
              <div className="md:hidden space-y-3">
                {filteredOrders.map((o) => {
                  const isDone = Boolean(o.status?.isFinal || o.status?.isCancelled);
                  const isOverdue = !isDone && new Date(o.dueDate).getTime() < nowMs;
                  const payMeta = PAY_LABELS[o.paymentStatus] || PAY_LABELS.unpaid;
                  return (
                    <Card
                      key={o.id}
                      onClick={() => setOpenOrderId(o.id)}
                      className="space-y-3 cursor-pointer active:scale-[0.99] transition"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-display font-bold text-base text-slate-900 dark:text-white truncate">
                            {o.patientName}
                          </div>
                          <div className="text-xs font-mono-num text-slate-500 flex items-center gap-1.5 mt-0.5">
                            <span>{o.orderNumber}</span>
                            {o.toothShade && <Badge>{o.toothShade}</Badge>}
                          </div>
                        </div>
                        <Badge color={o.status?.color}>{o.status?.name}</Badge>
                      </div>

                      <div className="space-y-1">
                        {(o.items || []).map((it: any, idx: number) => (
                          <div key={it.id || idx} className="text-xs flex items-center justify-between gap-2">
                            <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                              • {it.titleSnapshot} ×{it.quantity}
                            </span>
                            {it.toothCodes?.length > 0 && (
                              <span className="font-mono-num text-[10px] text-slate-500 shrink-0">
                                {formatToothRanges(it.toothCodes)}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                        <div className="text-slate-500 flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          Видача: {formatDate(o.issuedDate || o.createdAt)}
                        </div>
                        <div
                          className={cn(
                            'flex items-center justify-end gap-1 font-semibold',
                            isOverdue ? 'text-rose-600' : 'text-slate-600 dark:text-slate-300',
                          )}
                        >
                          <Clock className="w-3.5 h-3.5" />
                          Дедлайн: {formatDate(o.dueDate)}
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                        <div className="text-xs text-slate-500 truncate">
                          Технік: <strong>{o.technician?.user?.fullName || '—'}</strong>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Badge color={payMeta.color}>{payMeta.label}</Badge>
                          <span className="font-display font-extrabold text-sm tabular-nums">
                            {formatMoney(o.totalDoctorPrice, o.currency || currency)}
                          </span>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: PAYMENTS HISTORY */}
      {sectionTab === 'payments' && (
        <GroupedSection
          title={`Історія оплат (${doctor.payments?.length || 0})`}
          action={
            can(PERMISSIONS.FINANCE_RECEIVE_PAYMENT) && (
              <button
                type="button"
                onClick={() => {
                  setPayForm({
                    amount: String(Math.max(0, doctor.debt || 0)),
                    paymentMethod: 'cash',
                    kind: 'payment',
                    comment: '',
                  });
                  setPayModalOpen(true);
                }}
                className="text-xs font-bold accent-text hover:underline cursor-pointer"
              >
                + Прийняти оплату
              </button>
            )
          }
        >
          {(doctor.payments || []).length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              <Receipt className="w-6 h-6 mx-auto mb-2 opacity-50" />
              Оплат від цього лікаря ще не зареєстровано
            </div>
          ) : (
            (doctor.payments || []).map((p: any) => (
              <div key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    {formatDate(p.paidAt)} · {p.paymentMethod}
                  </div>
                  <div className="text-xs text-slate-400">{p.comment || p.kind}</div>
                </div>
                <span
                  className={cn(
                    'font-display font-extrabold tabular-nums',
                    p.kind === 'refund' ? 'text-rose-600' : 'text-emerald-600',
                  )}
                >
                  {p.kind === 'refund' ? '-' : '+'}
                  {formatMoney(p.amount, p.currency || currency)}
                </span>
              </div>
            ))
          )}
        </GroupedSection>
      )}

      {/* TAB 3: PROFILE, INDIVIDUAL PRICES & PHOTOS */}
      {sectionTab === 'info' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <GroupedSection title="Контактна інформація та нотатки">
            <div className="p-4 space-y-2.5 text-sm">
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <Building2 className="w-4 h-4 text-slate-400" />
                <span>{doctor.clinicName || 'Клініка не вказана'}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <Phone className="w-4 h-4 text-slate-400" />
                <span>{doctor.phone || 'Телефон не вказаний'}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <Mail className="w-4 h-4 text-slate-400" />
                <span>{doctor.email || 'Email не вказаний'}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <MapPin className="w-4 h-4 text-slate-400" />
                <span>{doctor.address || 'Адреса не вказана'}</span>
              </div>
              {doctor.notes && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
                  <strong className="text-slate-700 dark:text-slate-300">Нотатка:</strong> {doctor.notes}
                </div>
              )}
            </div>
          </GroupedSection>

          <GroupedSection
            title={`Індивідуальні ціни лікаря (${doctor.priceOverrides?.length || 0})`}
            action={<Tag className="w-3.5 h-3.5 text-slate-400" />}
          >
            {(doctor.priceOverrides || []).length === 0 ? (
              <div className="p-5 text-center text-xs text-slate-400">
                Діє базовий прайс лабораторії
                {doctor.defaultDiscountPct > 0 ? ` зі знижкою ${doctor.defaultDiscountPct}%` : ''}.
              </div>
            ) : (
              (doctor.priceOverrides || []).map((po: any) => (
                <div key={po.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {po.workItem?.name}
                  </span>
                  <div className="flex items-center gap-2 tabular-nums">
                    <span className="text-slate-400 line-through">
                      {formatMoney(po.workItem?.doctorPrice, currency)}
                    </span>
                    <span className="font-bold accent-text">
                      {po.customPrice != null
                        ? formatMoney(po.customPrice, currency)
                        : `-${po.discountPct}%`}
                    </span>
                  </div>
                </div>
              ))
            )}
          </GroupedSection>

          <div className="lg:col-span-2">
            <GroupedSection
              title={`Фотографії картки лікаря (${doctor.attachments?.length || 0})`}
              action={<Camera className="w-3.5 h-3.5 text-slate-400" />}
            >
              <div className="p-4">
                <PhotoManager
                  items={doctor.attachments || []}
                  readOnly={!canManage}
                  emptyText="Додайте фото лікаря, клініки, візитки або договір"
                  onAddFiles={handleUploadDoctorPhotos}
                  onReplaceItem={handleReplaceDoctorPhoto}
                  onDeleteItem={handleDeleteDoctorPhoto}
                />
              </div>
            </GroupedSection>
          </div>
        </div>
      )}

      {/* Order Detail Drawer right on the Doctor page */}
      <OrderDetailDrawer
        orderId={openOrderId}
        onClose={() => setOpenOrderId(null)}
        onEdit={(o) => {
          setOpenOrderId(null);
          navigate(`/orders/${o.id}/edit`);
        }}
      />

      {/* Edit Doctor Modal */}
      <DoctorFormModal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        editing={doctor}
      />

      {/* Payment Modal */}
      <Modal
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title={`Оплата від ${doctor.fullName}`}
        size="sm"
        footer={
          <>
            <Button variant="outline" pill onClick={() => setPayModalOpen(false)}>
              Скасувати
            </Button>
            <Button pill onClick={savePayment}>
              Прийняти оплату
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label={`Сума (${currency})`}
            type="number"
            value={payForm.amount}
            onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
          />
          <Select
            label="Тип операції"
            value={payForm.kind}
            onChange={(e) => setPayForm({ ...payForm, kind: e.target.value })}
          >
            <option value="payment">Оплата заборгованості</option>
            <option value="prepayment">Аванс / Передоплата</option>
            <option value="refund">Повернення коштів</option>
          </Select>
          <Select
            label="Спосіб оплати"
            value={payForm.paymentMethod}
            onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
          >
            <option value="cash">Готівка</option>
            <option value="card">Банківська картка</option>
            <option value="bank_transfer">Рахунок IBAN</option>
          </Select>
          <Input
            label="Коментар"
            value={payForm.comment}
            onChange={(e) => setPayForm({ ...payForm, comment: e.target.value })}
          />
        </div>
      </Modal>
    </div>
  );
};
