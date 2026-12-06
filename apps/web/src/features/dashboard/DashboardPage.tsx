import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  ClipboardList,
  Sparkles,
  CheckCircle2,
  AlertOctagon,
  TrendingUp,
  TrendingDown,
  Wallet,
  CreditCard,
  Users,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Clock,
} from 'lucide-react';
import {
  DEFAULT_DASHBOARD_WIDGETS,
  PERMISSIONS,
  type DashboardWidgetConfig,
} from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn, formatDate, formatMoney } from '@/lib/format';
import { Badge, Button, Card, Modal } from '@/components/ui/Primitives';
import { toast } from 'sonner';

const SPAN_CLASSES: Record<number, string> = {
  1: 'col-span-12 sm:col-span-6 xl:col-span-3',
  2: 'col-span-12 lg:col-span-6',
  3: 'col-span-12 xl:col-span-9',
  4: 'col-span-12',
};

export const DashboardPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { activeLaboratory, preferences, setPreferences, can } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';

  const [period, setPeriod] = useState<'week' | 'month' | 'quarter' | 'year'>('month');
  const [customizeOpen, setCustomizeOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard', period],
    queryFn: () => apiRequest(`/dashboard?period=${period}`),
  });

  const widgets: DashboardWidgetConfig[] = (
    preferences.dashboardWidgets?.length
      ? preferences.dashboardWidgets
      : DEFAULT_DASHBOARD_WIDGETS
  )
    .slice()
    .sort((a, b) => a.order - b.order);

  const [draftWidgets, setDraftWidgets] = useState<DashboardWidgetConfig[]>(widgets);

  const openCustomize = () => {
    setDraftWidgets(widgets);
    setCustomizeOpen(true);
  };

  const saveLayout = async () => {
    const normalized = draftWidgets.map((w, idx) => ({ ...w, order: idx }));
    const nextPrefs = { ...preferences, dashboardWidgets: normalized };
    setPreferences(nextPrefs);
    setCustomizeOpen(false);
    try {
      await apiRequest('/settings/preferences', {
        method: 'PATCH',
        body: { dashboardWidgets: normalized },
      });
      toast.success('Налаштування головної панелі збережено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const moveDraft = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= draftWidgets.length) return;
    const copy = [...draftWidgets];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    setDraftWidgets(copy);
  };

  const canSeeFin = can(PERMISSIONS.DASHBOARD_VIEW_FINANCE_KPIS);
  const k = data?.kpis || {};
  const charts = data?.charts || { timeline: [], technicianProductivity: [], topWorks: [] };

  const widgetLabels: Record<string, string> = {
    kpi_active_orders: t('dashboard.activeOrders'),
    kpi_new_orders: t('dashboard.newOrders'),
    kpi_completed_orders: t('dashboard.completedOrders'),
    kpi_overdue_orders: t('dashboard.overdueOrders'),
    kpi_revenue: t('dashboard.revenue'),
    kpi_expenses: t('dashboard.expenses'),
    kpi_net_profit: t('dashboard.netProfit'),
    kpi_doctor_debt: t('dashboard.doctorDebt'),
    kpi_tech_payroll: t('dashboard.techPayroll'),
    chart_revenue_expense_profit: t('dashboard.chartFinance'),
    chart_orders_count: t('dashboard.chartOrders'),
    chart_tech_productivity: t('dashboard.chartTech'),
    chart_top_works: t('dashboard.chartTopWorks'),
    list_urgent_orders: t('dashboard.urgentOrders'),
  };

  const renderKpi = (
    title: string,
    value: string | number,
    icon: React.ReactNode,
    tone: string,
    sub?: string,
    onClick?: () => void,
  ) => (
    <Card
      onClick={onClick}
      className={cn(
        'h-full flex flex-col justify-between transition hover:shadow-md',
        onClick && 'cursor-pointer hover:border-[var(--accent)]/50',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{title}</span>
        <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', tone)}>
          {icon}
        </div>
      </div>
      <div className="mt-3">
        <div className="font-display font-extrabold text-2xl tracking-tight tabular-nums text-slate-900 dark:text-white">
          {isLoading ? '…' : value}
        </div>
        {sub && <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{sub}</div>}
      </div>
    </Card>
  );

  const renderWidget = (w: DashboardWidgetConfig) => {
    switch (w.type) {
      case 'kpi_active_orders':
        return renderKpi(
          t('dashboard.activeOrders'),
          k.activeOrders ?? 0,
          <ClipboardList className="w-4.5 h-4.5 text-teal-600 dark:text-teal-400" />,
          'bg-teal-500/12',
          'У виробництві зараз',
          () => navigate('/orders'),
        );
      case 'kpi_new_orders':
        return renderKpi(
          t('dashboard.newOrders'),
          k.newOrders ?? 0,
          <Sparkles className="w-4.5 h-4.5 text-indigo-600 dark:text-indigo-400" />,
          'bg-indigo-500/12',
          'Потребують прийняття',
          () => navigate('/orders'),
        );
      case 'kpi_completed_orders':
        return renderKpi(
          t('dashboard.completedOrders'),
          k.completedOrders ?? 0,
          <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 dark:text-emerald-400" />,
          'bg-emerald-500/12',
          'Готові та видані за період',
          () => navigate('/orders'),
        );
      case 'kpi_overdue_orders':
        return renderKpi(
          t('dashboard.overdueOrders'),
          k.overdueOrders ?? 0,
          <AlertOctagon className="w-4.5 h-4.5 text-rose-600 dark:text-rose-400" />,
          'bg-rose-500/12',
          k.overdueOrders > 0 ? 'Термінова увага!' : 'Все в графіку',
          () => navigate('/orders?overdue=true'),
        );
      case 'kpi_revenue':
        if (!canSeeFin) return null;
        return renderKpi(
          t('dashboard.revenue'),
          formatMoney(k.revenue, currency),
          <TrendingUp className="w-4.5 h-4.5 text-blue-600 dark:text-blue-400" />,
          'bg-blue-500/12',
          `Каса за період: ${formatMoney(k.cashIn, currency)}`,
          () => navigate('/finance'),
        );
      case 'kpi_expenses':
        if (!canSeeFin) return null;
        return renderKpi(
          t('dashboard.expenses'),
          formatMoney(k.expenses, currency),
          <TrendingDown className="w-4.5 h-4.5 text-amber-600 dark:text-amber-400" />,
          'bg-amber-500/12',
          'ЗП техніків + матеріали + оренда',
          () => navigate('/finance'),
        );
      case 'kpi_net_profit':
        if (!canSeeFin) return null;
        return renderKpi(
          t('dashboard.netProfit'),
          formatMoney(k.netProfit, currency),
          <Wallet className="w-4.5 h-4.5 text-emerald-600 dark:text-emerald-400" />,
          'bg-emerald-500/12',
          'Нарахований P&L за період',
          () => navigate('/finance'),
        );
      case 'kpi_doctor_debt':
        if (!canSeeFin) return null;
        return renderKpi(
          t('dashboard.doctorDebt'),
          formatMoney(k.doctorDebt, currency),
          <CreditCard className="w-4.5 h-4.5 text-rose-600 dark:text-rose-400" />,
          'bg-rose-500/12',
          'Загальна дебіторка клінік',
          () => navigate('/doctors'),
        );
      case 'kpi_tech_payroll':
        if (!canSeeFin) return null;
        return renderKpi(
          t('dashboard.techPayroll'),
          formatMoney(k.techPayroll, currency),
          <Users className="w-4.5 h-4.5 text-violet-600 dark:text-violet-400" />,
          'bg-violet-500/12',
          `Залишок до виплати технікам: ${formatMoney(k.techPayable, currency)}`,
          () => navigate('/employees'),
        );
      case 'chart_revenue_expense_profit':
        if (!canSeeFin) return null;
        return (
          <Card className="h-full">
            <h3 className="font-display font-bold text-sm text-slate-800 dark:text-slate-100 mb-4">
              {t('dashboard.chartFinance')}
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={charts.timeline}>
                  <defs>
                    <linearGradient id="gRev" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0D9488" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#0D9488" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gProf" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563EB" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Area type="monotone" dataKey="revenue" name="Дохід" stroke="#0D9488" fill="url(#gRev)" strokeWidth={2} />
                  <Area type="monotone" dataKey="expenses" name="Витрати" stroke="#F59E0B" fill="transparent" strokeWidth={2} />
                  <Area type="monotone" dataKey="profit" name="Прибуток" stroke="#2563EB" fill="url(#gProf)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>
        );
      case 'chart_orders_count':
        return (
          <Card className="h-full">
            <h3 className="font-display font-bold text-sm text-slate-800 dark:text-slate-100 mb-4">
              {t('dashboard.chartOrders')}
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="orders" name="Наряди" fill="var(--accent)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        );
      case 'chart_tech_productivity':
        return (
          <Card className="h-full">
            <h3 className="font-display font-bold text-sm text-slate-800 dark:text-slate-100 mb-4">
              {t('dashboard.chartTech')}
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.technicianProductivity} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="name" type="category" width={120} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="unitsCount" name="Одиниць робіт" fill="#0D9488" radius={[0, 6, 6, 0]} />
                  <Bar dataKey="ordersCount" name="Нарядів" fill="#6366F1" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        );
      case 'chart_top_works':
        return (
          <Card className="h-full">
            <h3 className="font-display font-bold text-sm text-slate-800 dark:text-slate-100 mb-4">
              {t('dashboard.chartTopWorks')}
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.topWorks} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis
                    dataKey="name"
                    type="category"
                    width={150}
                    tick={{ fontSize: 10 }}
                    tickFormatter={(v) => (v.length > 22 ? `${v.slice(0, 22)}…` : v)}
                  />
                  <Tooltip />
                  <Bar dataKey="count" name="Кількість" fill="#2563EB" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        );
      case 'list_urgent_orders':
        return (
          <Card className="h-full">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <Clock className="w-4 h-4 text-rose-500" />
                {t('dashboard.urgentOrders')}
              </h3>
              <Button variant="ghost" size="sm" onClick={() => navigate('/orders')}>
                Усі наряди →
              </Button>
            </div>
            {(data?.urgentOrders || []).length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-400">
                Прострочених або термінових нарядів немає 🎉
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-slate-400 border-b border-slate-100 dark:border-slate-800">
                      <th className="pb-2.5 font-semibold">Наряд</th>
                      <th className="pb-2.5 font-semibold">Пацієнт</th>
                      <th className="pb-2.5 font-semibold">Лікар</th>
                      <th className="pb-2.5 font-semibold">Технік</th>
                      <th className="pb-2.5 font-semibold">Статус</th>
                      <th className="pb-2.5 font-semibold">Термін</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {data.urgentOrders.map((o: any) => (
                      <tr
                        key={o.id}
                        onClick={() => navigate(`/orders?open=${o.id}`)}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                      >
                        <td className="py-2.5 font-mono-num font-semibold text-xs">
                          {o.orderNumber}
                          {o.priority === 'urgent' && (
                            <Badge color="#EF4444" className="ml-1.5">
                              ТЕРМІНОВО
                            </Badge>
                          )}
                        </td>
                        <td className="py-2.5 font-medium">{o.patientName}</td>
                        <td className="py-2.5 text-slate-500">{o.doctorName}</td>
                        <td className="py-2.5 text-slate-500">{o.technicianName || '—'}</td>
                        <td className="py-2.5">
                          <Badge color={o.status.color}>{o.status.name}</Badge>
                        </td>
                        <td
                          className={cn(
                            'py-2.5 text-xs font-semibold tabular-nums',
                            o.isOverdue ? 'text-rose-600' : 'text-slate-600 dark:text-slate-300',
                          )}
                        >
                          {formatDate(o.dueDate)} {o.isOverdue ? '(Прострочено)' : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-slate-900 dark:text-white">
            {t('dashboard.title')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {activeLaboratory?.name} · Оперативна статистика
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center surface-card border border-slate-200/70 dark:border-slate-800 rounded-full p-1">
            {(['week', 'month', 'quarter', 'year'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={cn(
                  'px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer',
                  period === p
                    ? 'primary-bg shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white',
                )}
              >
                {t(`dashboard.${p}`)}
              </button>
            ))}
          </div>

          <Button variant="outline" size="sm" pill onClick={openCustomize}>
            <SlidersHorizontal className="w-4 h-4" />
            <span className="hidden sm:inline">{t('dashboard.customize')}</span>
          </Button>
        </div>
      </div>

      {/* Customizable 12-col Widget Grid */}
      <div className="grid grid-cols-12 gap-4">
        {widgets
          .filter((w) => w.visible)
          .map((w) => {
            const content = renderWidget(w);
            if (!content) return null;
            return (
              <div key={w.id} className={SPAN_CLASSES[w.span] || SPAN_CLASSES[1]}>
                {content}
              </div>
            );
          })}
      </div>

      {/* Dashboard Widget Customizer Modal */}
      <Modal
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title="Налаштування карток і графіків головної панелі"
        subtitle="Обирайте потрібні віджети, змінюйте їх порядок і ширину. Зміни синхронізуються між пристроями."
        size="lg"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setDraftWidgets(DEFAULT_DASHBOARD_WIDGETS)}
            >
              Скинути за замовчуванням
            </Button>
            <Button variant="outline" onClick={() => setCustomizeOpen(false)}>
              Скасувати
            </Button>
            <Button onClick={saveLayout}>Зберегти розкладку</Button>
          </>
        }
      >
        <div className="space-y-2">
          {draftWidgets.map((w, idx) => (
            <div
              key={w.id}
              className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60"
            >
              <div className="flex items-center gap-3 min-w-0">
                <button
                  onClick={() =>
                    setDraftWidgets((arr) =>
                      arr.map((x) => (x.id === w.id ? { ...x, visible: !x.visible } : x)),
                    )
                  }
                  className={cn(
                    'p-1.5 rounded-lg cursor-pointer',
                    w.visible ? 'accent-soft-bg accent-text' : 'bg-slate-200 dark:bg-slate-800 text-slate-400',
                  )}
                >
                  {w.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                </button>
                <span className={cn('text-sm font-medium truncate', !w.visible && 'line-through text-slate-400')}>
                  {widgetLabels[w.type] || w.type}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <select
                  value={w.span}
                  onChange={(e) =>
                    setDraftWidgets((arr) =>
                      arr.map((x) =>
                        x.id === w.id ? { ...x, span: Number(e.target.value) as 1 | 2 | 3 | 4 } : x,
                      ),
                    )
                  }
                  className="h-8 px-2 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  <option value={1}>1/4 ширини</option>
                  <option value={2}>1/2 ширини</option>
                  <option value={3}>3/4 ширини</option>
                  <option value={4}>Повна ширина</option>
                </select>
                <button
                  onClick={() => moveDraft(idx, -1)}
                  disabled={idx === 0}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-30 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => moveDraft(idx, 1)}
                  disabled={idx === draftWidgets.length - 1}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-30 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
};
