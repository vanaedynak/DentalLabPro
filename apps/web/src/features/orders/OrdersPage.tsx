import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  LayoutGrid,
  Table as TableIcon,
  Search,
  Bookmark,
  Download,
  Paperclip,
  MessageSquare,
  AlertCircle,
  Columns3,
  Trash2,
} from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { apiRequest, buildDownloadUrl } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn, formatDate, formatMoney } from '@/lib/format';
import { Badge, Button, Card, EmptyState, Modal, Input } from '@/components/ui/Primitives';
import { OrderFormModal } from './OrderFormModal';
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
  { key: 'dueDate', label: 'Термін' },
  { key: 'doctorPrice', label: 'Вартість' },
  { key: 'payment', label: 'Оплата' },
];

export const OrdersPage: React.FC = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeLaboratory, can, preferences, setPreferences } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';

  const [viewMode, setViewMode] = useState<'table' | 'kanban'>('table');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [doctorFilter, setDoctorFilter] = useState('all');
  const [techFilter, setTechFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [overdueOnly, setOverdueOnly] = useState(searchParams.get('overdue') === 'true');

  const [formOpen, setFormOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<any | null>(null);
  const [openOrderId, setOpenOrderId] = useState<string | null>(searchParams.get('open'));
  const [saveFilterOpen, setSaveFilterOpen] = useState(false);
  const [filterName, setFilterName] = useState('');
  const [columnsOpen, setColumnsOpen] = useState(false);

  const visibleCols: string[] =
    preferences.tableColumns?.orders?.length
      ? preferences.tableColumns.orders
      : ALL_COLUMNS.map((c) => c.key);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setEditingOrder(null);
      setFormOpen(true);
      searchParams.delete('new');
      setSearchParams(searchParams, { replace: true });
    }
    const openParam = searchParams.get('open');
    if (openParam) {
      setOpenOrderId(openParam);
    }
  }, [searchParams]);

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

  const toggleColumn = async (key: string) => {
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
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-2xl tracking-tight text-slate-900 dark:text-white">
            {t('orders.title')}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Знайдено нарядів: <strong className="tabular-nums">{orders.length}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-1">
            <button
              onClick={() => setViewMode('table')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer',
                viewMode === 'table' ? 'accent-bg text-white' : 'text-slate-500',
              )}
            >
              <TableIcon className="w-3.5 h-3.5" /> {t('orders.tableView')}
            </button>
            <button
              onClick={() => setViewMode('kanban')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer',
                viewMode === 'kanban' ? 'accent-bg text-white' : 'text-slate-500',
              )}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> {t('orders.kanbanView')}
            </button>
          </div>

          <Button variant="outline" size="sm" onClick={() => setColumnsOpen(true)}>
            <Columns3 className="w-4 h-4" /> Колонки
          </Button>

          {can(PERMISSIONS.FINANCE_EXPORT) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.open(buildDownloadUrl('/documents/orders/excel'), '_blank')}
            >
              <Download className="w-4 h-4" /> Excel
            </Button>
          )}

          {can(PERMISSIONS.ORDERS_CREATE) && (
            <Button
              size="sm"
              onClick={() => {
                setEditingOrder(null);
                setFormOpen(true);
              }}
            >
              <Plus className="w-4 h-4" /> {t('app.newOrder')}
            </Button>
          )}
        </div>
      </div>

      {/* Filters & Saved Filters Bar */}
      <Card padding="sm" className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[210px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="№ наряду, пацієнт, лікар, зуб (напр. 11)..."
              className="w-full h-9 pl-9 pr-3 rounded-xl text-xs sm:text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
          >
            <option value="all">Усі статуси</option>
            {(statuses as any[]).map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>

          <select
            value={doctorFilter}
            onChange={(e) => setDoctorFilter(e.target.value)}
            className="h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
          >
            <option value="all">Усі лікарі</option>
            {(doctors as any[]).map((d) => (
              <option key={d.id} value={d.id}>{d.fullName}</option>
            ))}
          </select>

          <select
            value={techFilter}
            onChange={(e) => setTechFilter(e.target.value)}
            className="h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
          >
            <option value="all">Усі техніки</option>
            {(employees as any[]).map((e) => (
              <option key={e.id} value={e.id}>{e.user.fullName}</option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
          >
            <option value="all">Усі пріоритети</option>
            <option value="urgent">Терміновий</option>
            <option value="high">Високий</option>
            <option value="normal">Звичайний</option>
            <option value="low">Низький</option>
          </select>

          <button
            onClick={() => setOverdueOnly((v) => !v)}
            className={cn(
              'h-9 px-3 rounded-xl text-xs font-semibold border transition cursor-pointer inline-flex items-center gap-1',
              overdueOnly
                ? 'bg-rose-500 text-white border-rose-500'
                : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300',
            )}
          >
            <AlertCircle className="w-3.5 h-3.5" /> Прострочені
          </button>

          <Button variant="ghost" size="sm" onClick={() => setSaveFilterOpen(true)}>
            <Bookmark className="w-3.5 h-3.5" /> Зберегти фільтр
          </Button>
        </div>

        {(savedFilters as any[]).length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
            <span className="text-[11px] text-slate-400 font-semibold">Збережені:</span>
            {(savedFilters as any[]).map((sf) => (
              <span
                key={sf.id}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs bg-slate-100 dark:bg-slate-800"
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

      {/* Main Content: Table OR Kanban */}
      {isLoading ? (
        <Card className="py-12 text-center text-sm text-slate-400">Завантаження нарядів...</Card>
      ) : orders.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Search className="w-6 h-6" />}
            title="Нарядів не знайдено"
            description="Спробуйте змінити фільтри або створіть новий наряд"
            action={
              can(PERMISSIONS.ORDERS_CREATE) && (
                <Button onClick={() => setFormOpen(true)}>
                  <Plus className="w-4 h-4" /> Створити наряд
                </Button>
              )
            }
          />
        </Card>
      ) : viewMode === 'table' ? (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/90 dark:bg-slate-950/80 border-b border-slate-200/80 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  {visibleCols.includes('orderNumber') && <th className="table-cell-density text-left font-semibold">№ Наряду</th>}
                  {visibleCols.includes('patient') && <th className="table-cell-density text-left font-semibold">Пацієнт</th>}
                  {visibleCols.includes('doctor') && <th className="table-cell-density text-left font-semibold">Лікар</th>}
                  {visibleCols.includes('teeth') && <th className="table-cell-density text-left font-semibold">Зуби</th>}
                  {visibleCols.includes('works') && <th className="table-cell-density text-left font-semibold">Роботи</th>}
                  {visibleCols.includes('technician') && <th className="table-cell-density text-left font-semibold">Технік</th>}
                  {visibleCols.includes('status') && <th className="table-cell-density text-left font-semibold">Статус</th>}
                  {visibleCols.includes('dueDate') && <th className="table-cell-density text-left font-semibold">Термін</th>}
                  {visibleCols.includes('doctorPrice') && <th className="table-cell-density text-right font-semibold">Сума</th>}
                  {visibleCols.includes('payment') && <th className="table-cell-density text-center font-semibold">Оплата</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(orders as any[]).map((o) => {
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
                            {o.priority === 'urgent' && <span className="w-2 h-2 rounded-full bg-rose-500" title="Терміновий" />}
                          </div>
                          <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5">
                            {o._count?.attachments > 0 && (
                              <span className="inline-flex items-center gap-0.5">
                                <Paperclip className="w-2.5 h-2.5" /> {o._count.attachments}
                              </span>
                            )}
                            {o._count?.comments > 0 && (
                              <span className="inline-flex items-center gap-0.5">
                                <MessageSquare className="w-2.5 h-2.5" /> {o._count.comments}
                              </span>
                            )}
                          </div>
                        </td>
                      )}
                      {visibleCols.includes('patient') && (
                        <td className="table-cell-density">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{o.patientName}</div>
                          {o.toothShade && <div className="text-[11px] text-slate-400">Відтінок: {o.toothShade}</div>}
                        </td>
                      )}
                      {visibleCols.includes('doctor') && (
                        <td className="table-cell-density">
                          <div className="text-slate-700 dark:text-slate-300">{o.doctor?.fullName}</div>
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
                          {o.technician?.user?.fullName || <span className="text-slate-400 italic">Не призначено</span>}
                        </td>
                      )}
                      {visibleCols.includes('status') && (
                        <td className="table-cell-density" onClick={(e) => e.stopPropagation()}>
                          {can(PERMISSIONS.ORDERS_CHANGE_STATUS) ? (
                            <select
                              value={o.statusId}
                              onChange={(e) => handleQuickStatus(o.id, e.target.value)}
                              style={{ backgroundColor: `${o.status.color}1C`, color: o.status.color, borderColor: `${o.status.color}40` }}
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
                      {visibleCols.includes('dueDate') && (
                        <td className={cn('table-cell-density text-xs tabular-nums whitespace-nowrap font-medium', isOverdue && 'text-rose-600 font-bold')}>
                          {formatDate(o.dueDate)}
                        </td>
                      )}
                      {visibleCols.includes('doctorPrice') && (
                        <td className="table-cell-density text-right font-semibold tabular-nums whitespace-nowrap">
                          {o.totalDoctorPrice != null
                            ? formatMoney(o.totalDoctorPrice, o.currency || currency)
                            : o.totalTechPay != null
                              ? formatMoney(o.totalTechPay, o.currency || currency)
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
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        /* Kanban Board */
        <div className="flex gap-3.5 overflow-x-auto pb-4">
          {(statuses as any[]).map((st) => {
            const colOrders = (orders as any[]).filter((o) => o.statusId === st.id);
            return (
              <div
                key={st.id}
                className="w-72 shrink-0 rounded-2xl bg-slate-100/80 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 flex flex-col max-h-[74vh]"
              >
                <div className="p-3 flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: st.color }} />
                    <span className="font-bold text-xs text-slate-800 dark:text-slate-100">{st.name}</span>
                  </div>
                  <span className="text-xs font-bold text-slate-400 tabular-nums">{colOrders.length}</span>
                </div>
                <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                  {colOrders.map((o) => {
                    const isOverdue = !st.isFinal && !st.isCancelled && new Date(o.dueDate) < now;
                    return (
                      <div
                        key={o.id}
                        onClick={() => setOpenOrderId(o.id)}
                        className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-[var(--accent)] shadow-xs cursor-pointer space-y-2 transition"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono-num text-[11px] font-bold text-slate-500">{o.orderNumber}</span>
                          {o.priority === 'urgent' && <Badge color="#EF4444">ТЕРМІНОВО</Badge>}
                        </div>
                        <div className="font-semibold text-sm text-slate-900 dark:text-white leading-snug">
                          {o.patientName}
                        </div>
                        <div className="text-xs text-slate-500">{o.doctor?.fullName}</div>
                        {o.teeth?.length > 0 && (
                          <div className="text-[11px] font-mono-num accent-text truncate">
                            Зуби: {o.teeth.map((x: any) => x.toothCode).join(', ')}
                          </div>
                        )}
                        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                          <span className={cn('tabular-nums', isOverdue ? 'text-rose-600 font-bold' : 'text-slate-400')}>
                            {formatDate(o.dueDate)}
                          </span>
                          <span className="font-bold tabular-nums">
                            {o.totalDoctorPrice != null ? formatMoney(o.totalDoctorPrice, o.currency) : ''}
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

      {/* Modals & Drawers */}
      <OrderFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingOrder(null);
        }}
        editingOrder={editingOrder}
      />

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
          setEditingOrder(order);
          setFormOpen(true);
        }}
      />

      <Modal
        open={saveFilterOpen}
        onClose={() => setSaveFilterOpen(false)}
        title="Зберегти поточний фільтр"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setSaveFilterOpen(false)}>Скасувати</Button>
            <Button onClick={handleSaveFilter}>Зберегти</Button>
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
        title="Відображувані колонки таблиці"
        size="sm"
      >
        <div className="space-y-2">
          {ALL_COLUMNS.map((c) => (
            <label
              key={c.key}
              className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 cursor-pointer"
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
