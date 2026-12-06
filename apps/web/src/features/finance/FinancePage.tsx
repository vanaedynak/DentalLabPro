import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Download,
  Printer,
  Trash2,
  TrendingUp,
  Banknote,
  CreditCard,
  Users,
  Wallet,
} from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { apiRequest, buildDownloadUrl } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn, formatDate, formatMoney } from '@/lib/format';
import { Badge, Button, Card, Input, Modal, Select } from '@/components/ui/Primitives';
import { toast } from 'sonner';

const EXPENSE_CATEGORIES: Record<string, string> = {
  materials: 'Матеріали',
  rent: 'Оренда',
  utilities: 'Комунальні / Електрика',
  equipment: 'Обладнання та сервіс',
  logistics: 'Логістика / Кур’єр',
  marketing: 'Маркетинг',
  taxes: 'Податки та бухоблік',
  other: 'Інші витрати',
};

export const FinancePage: React.FC = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { activeLaboratory, can } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';

  const [tab, setTab] = useState<'overview' | 'payments' | 'expenses' | 'payroll'>('overview');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const [payModal, setPayModal] = useState(false);
  const [payForm, setPayForm] = useState({ doctorId: '', amount: '', paymentMethod: 'cash', kind: 'payment', currency, comment: '' });

  const [expModal, setExpModal] = useState(false);
  const [expForm, setExpForm] = useState({ category: 'materials', title: '', amount: '', paymentMethod: 'bank_transfer', supplier: '', comment: '' });

  const dateQs = new URLSearchParams();
  if (from) dateQs.set('from', from);
  if (to) dateQs.set('to', to);

  const { data: summary } = useQuery({
    queryKey: ['finance', 'summary', dateQs.toString()],
    queryFn: () => apiRequest(`/finance/summary?${dateQs.toString()}`),
  });
  const { data: payments = [] } = useQuery({
    queryKey: ['finance', 'payments'],
    queryFn: () => apiRequest('/finance/payments'),
  });
  const { data: expenses = [] } = useQuery({
    queryKey: ['finance', 'expenses', dateQs.toString()],
    queryFn: () => apiRequest(`/finance/expenses?${dateQs.toString()}`),
  });
  const { data: payroll } = useQuery({
    queryKey: ['finance', 'payroll'],
    queryFn: () => apiRequest('/finance/payroll'),
    enabled: tab === 'payroll' && can(PERMISSIONS.SALARIES_VIEW_ALL),
  });
  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors'],
    queryFn: () => apiRequest('/doctors'),
    enabled: payModal,
  });

  const savePayment = async () => {
    try {
      await apiRequest('/finance/payments', {
        method: 'POST',
        body: { ...payForm, amount: Number(payForm.amount) },
      });
      queryClient.invalidateQueries({ queryKey: ['finance'] });
      queryClient.invalidateQueries({ queryKey: ['doctors'] });
      setPayModal(false);
      toast.success('Оплату лікаря проведено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const saveExpense = async () => {
    try {
      await apiRequest('/finance/expenses', {
        method: 'POST',
        body: { ...expForm, amount: Number(expForm.amount), currency },
      });
      queryClient.invalidateQueries({ queryKey: ['finance'] });
      setExpModal(false);
      setExpForm({ category: 'materials', title: '', amount: '', paymentMethod: 'bank_transfer', supplier: '', comment: '' });
      toast.success('Витрату зафіксовано');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const s = summary || {};

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-2xl tracking-tight text-slate-900 dark:text-white">
            {t('finance.title')}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">{t('finance.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 px-2.5 rounded-xl text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 px-2.5 rounded-xl text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
          <Button variant="outline" size="sm" onClick={() => window.open(buildDownloadUrl(`/documents/finance/pdf?${dateQs.toString()}`), '_blank')}>
            <Printer className="w-4 h-4" /> Звіт PDF
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.open(buildDownloadUrl('/documents/finance/excel'), '_blank')}>
            <Download className="w-4 h-4" /> Excel
          </Button>
          {can(PERMISSIONS.FINANCE_RECEIVE_PAYMENT) && (
            <Button size="sm" onClick={() => setPayModal(true)}>
              <Plus className="w-4 h-4" /> {t('finance.recordPayment')}
            </Button>
          )}
          {can(PERMISSIONS.FINANCE_MANAGE_EXPENSES) && (
            <Button size="sm" variant="secondary" onClick={() => setExpModal(true)}>
              <Plus className="w-4 h-4" /> {t('finance.addExpense')}
            </Button>
          )}
        </div>
      </div>

      {/* 5 Core Financial Contours — NEVER Mixing Accrual vs Cash */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3.5">
        <Card className="border-l-4 border-l-rose-500">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>1. {t('finance.doctorDebt')}</span>
            <CreditCard className="w-4 h-4 text-rose-500" />
          </div>
          <div className="font-display font-extrabold text-xl tabular-nums text-rose-600 mt-2">
            {formatMoney(s.doctorDebtTotal, currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Дебіторка за всіма нарядами</div>
        </Card>

        <Card className="border-l-4 border-l-blue-500">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>2. {t('finance.techPayable')}</span>
            <Users className="w-4 h-4 text-blue-500" />
          </div>
          <div className="font-display font-extrabold text-xl tabular-nums text-blue-600 dark:text-blue-400 mt-2">
            {formatMoney(s.technicianPayableTotal, currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Залишок нарахованої ЗП</div>
        </Card>

        <Card className="border-l-4 border-l-emerald-500">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>3. {t('finance.accruedProfit')}</span>
            <TrendingUp className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="font-display font-extrabold text-xl tabular-nums text-emerald-600 mt-2">
            {formatMoney(s.accruedNetProfit, currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Виручка {formatMoney(s.accruedRevenue, currency)} (P&L)
          </div>
        </Card>

        <Card className="border-l-4 border-l-teal-500">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>4. {t('finance.cashIn')}</span>
            <Banknote className="w-4 h-4 text-teal-500" />
          </div>
          <div className="font-display font-extrabold text-xl tabular-nums text-teal-700 dark:text-teal-400 mt-2">
            {formatMoney(s.actualCashIn, currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Реальні оплати в касу/банк</div>
        </Card>

        <Card className="border-l-4 border-l-violet-500">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>5. {t('finance.payrollOut')}</span>
            <Wallet className="w-4 h-4 text-violet-500" />
          </div>
          <div className="font-display font-extrabold text-xl tabular-nums text-violet-600 dark:text-violet-400 mt-2">
            {formatMoney(s.actualPayrollOut, currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Грошовий потік: {formatMoney(s.actualCashNetFlow, currency)}
          </div>
        </Card>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 w-fit">
        {[
          { id: 'overview', label: 'P&L vs Каса' },
          { id: 'payments', label: `Оплати лікарів (${payments.length})` },
          { id: 'expenses', label: `Витрати (${expenses.length})` },
          { id: 'payroll', label: 'Зарплатна відомість' },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id as any)}
            className={cn(
              'px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition',
              tab === item.id ? 'accent-bg text-white' : 'text-slate-500 hover:text-slate-900 dark:hover:text-white',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="space-y-3">
            <h3 className="font-display font-bold text-base">{t('finance.accrualBlock')}</h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-500">Нарахована виручка ({s.ordersCountInPeriod || 0} нарядів)</span>
                <span className="font-bold tabular-nums">{formatMoney(s.accruedRevenue, currency)}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-500">Нарахована оплата технікам</span>
                <span className="font-semibold tabular-nums text-rose-600">-{formatMoney(s.accruedTechCost, currency)}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-500">Собівартість матеріалів у нарядах</span>
                <span className="font-semibold tabular-nums text-amber-600">-{formatMoney(s.accruedMaterialCost, currency)}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-500">Операційні витрати лабораторії</span>
                <span className="font-semibold tabular-nums text-rose-600">-{formatMoney(s.labExpensesTotal, currency)}</span>
              </div>
              <div className="py-3 flex justify-between text-base">
                <span className="font-bold">Чистий нарахований прибуток</span>
                <span className="font-display font-extrabold tabular-nums text-emerald-600">
                  {formatMoney(s.accruedNetProfit, currency)}
                </span>
              </div>
            </div>
          </Card>

          <Card className="space-y-3">
            <h3 className="font-display font-bold text-base">{t('finance.cashBlock')}</h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-500">Фактичні надходження від лікарів</span>
                <span className="font-bold tabular-nums text-emerald-600">+{formatMoney(s.actualCashIn, currency)}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-500">Операційні витрати оплачені</span>
                <span className="font-semibold tabular-nums text-rose-600">-{formatMoney(s.labExpensesTotal, currency)}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-500">Фактичні виплати співробітникам (ЗП/Аванси)</span>
                <span className="font-semibold tabular-nums text-rose-600">-{formatMoney(s.actualPayrollOut, currency)}</span>
              </div>
              <div className="py-3 flex justify-between text-base">
                <span className="font-bold">Чистий грошовий потік (Cash Flow)</span>
                <span className={`font-display font-extrabold tabular-nums ${(s.actualCashNetFlow ?? 0) < 0 ? 'text-rose-600' : 'accent-text'}`}>
                  {formatMoney(s.actualCashNetFlow, currency)}
                </span>
              </div>
            </div>
          </Card>
        </div>
      )}

      {tab === 'payments' && (
        <Card padding="none" className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="table-cell-density text-left">Дата</th>
                <th className="table-cell-density text-left">Лікар</th>
                <th className="table-cell-density text-left">Наряд</th>
                <th className="table-cell-density text-left">Спосіб / Тип</th>
                <th className="table-cell-density text-left">Коментар</th>
                <th className="table-cell-density text-right">Сума</th>
                <th className="table-cell-density w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(payments as any[]).map((p) => (
                <tr key={p.id}>
                  <td className="table-cell-density text-xs text-slate-500">{formatDate(p.paidAt)}</td>
                  <td className="table-cell-density font-semibold">{p.doctor.fullName}</td>
                  <td className="table-cell-density font-mono-num text-xs">{p.order?.orderNumber || 'Аванс / Заг.'}</td>
                  <td className="table-cell-density text-xs">
                    <Badge color={p.kind === 'refund' ? '#EF4444' : '#10B981'}>{p.kind}</Badge>{' '}
                    <span className="text-slate-400">{p.paymentMethod}</span>
                  </td>
                  <td className="table-cell-density text-xs text-slate-500">{p.comment || '—'}</td>
                  <td className="table-cell-density text-right font-bold tabular-nums text-emerald-600">
                    {p.kind === 'refund' ? '-' : '+'}
                    {formatMoney(p.amount, p.currency)}
                  </td>
                  <td className="table-cell-density text-right">
                    <button
                      onClick={async () => {
                        await apiRequest(`/finance/payments/${p.id}`, { method: 'DELETE' });
                        queryClient.invalidateQueries({ queryKey: ['finance'] });
                        toast.success('Платіж видалено');
                      }}
                      className="text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'expenses' && (
        <Card padding="none" className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="table-cell-density text-left">Дата</th>
                <th className="table-cell-density text-left">Категорія</th>
                <th className="table-cell-density text-left">Назва</th>
                <th className="table-cell-density text-left">Постачальник</th>
                <th className="table-cell-density text-right">Сума</th>
                <th className="table-cell-density w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(expenses as any[]).map((e) => (
                <tr key={e.id}>
                  <td className="table-cell-density text-xs text-slate-500">{formatDate(e.expenseDate)}</td>
                  <td className="table-cell-density"><Badge>{EXPENSE_CATEGORIES[e.category] || e.category}</Badge></td>
                  <td className="table-cell-density font-semibold">{e.title}</td>
                  <td className="table-cell-density text-xs text-slate-500">{e.supplier || '—'}</td>
                  <td className="table-cell-density text-right font-bold tabular-nums text-rose-600">
                    -{formatMoney(e.amount, e.currency)}
                  </td>
                  <td className="table-cell-density text-right">
                    <button
                      onClick={async () => {
                        await apiRequest(`/finance/expenses/${e.id}`, { method: 'DELETE' });
                        queryClient.invalidateQueries({ queryKey: ['finance'] });
                        toast.success('Витрату видалено');
                      }}
                      className="text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'payroll' && payroll && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <h3 className="font-bold text-sm mb-3">Останні нарахування технікам</h3>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {(payroll.accruals || []).map((a: any) => (
                <div key={a.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 text-xs">
                  <div>
                    <div className="font-semibold">{a.member.user.fullName}</div>
                    <div className="text-slate-500">{a.description || a.kind}</div>
                  </div>
                  <div className="font-bold tabular-nums text-blue-600">{formatMoney(a.amount, currency)}</div>
                </div>
              ))}
            </div>
          </Card>
          <Card>
            <h3 className="font-bold text-sm mb-3">Останні виплати співробітникам</h3>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {(payroll.payouts || []).map((p: any) => (
                <div key={p.id} className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 text-xs">
                  <div>
                    <div className="font-semibold">{p.member.user.fullName}</div>
                    <div className="text-slate-500">{formatDate(p.paidAt)} • {p.kind} ({p.paymentMethod})</div>
                  </div>
                  <div className="font-bold tabular-nums text-emerald-600">{formatMoney(p.amount, p.currency)}</div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Payment Modal */}
      <Modal
        open={payModal}
        onClose={() => setPayModal(false)}
        title="Прийняти оплату від лікаря"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setPayModal(false)}>Скасувати</Button>
            <Button onClick={savePayment}>Зберегти оплату</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select label="Лікар *" value={payForm.doctorId} onChange={(e) => setPayForm({ ...payForm, doctorId: e.target.value })}>
            <option value="">— Оберіть лікаря —</option>
            {(doctors as any[]).map((d) => (
              <option key={d.id} value={d.id}>{d.fullName} (Борг: {d.debt} {currency})</option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Сума *" type="number" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
            <Select label="Валюта" value={payForm.currency} onChange={(e) => setPayForm({ ...payForm, currency: e.target.value })}>
              <option value="UAH">UAH (₴)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="PLN">PLN (zł)</option>
            </Select>
          </div>
          <Select label="Спосіб оплати" value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}>
            <option value="cash">Готівка</option>
            <option value="card">Картка</option>
            <option value="bank_transfer">Рахунок IBAN</option>
          </Select>
          <Select label="Тип" value={payForm.kind} onChange={(e) => setPayForm({ ...payForm, kind: e.target.value })}>
            <option value="payment">Оплата</option>
            <option value="prepayment">Передоплата / Аванс</option>
            <option value="refund">Повернення</option>
          </Select>
          <Input label="Коментар" value={payForm.comment} onChange={(e) => setPayForm({ ...payForm, comment: e.target.value })} />
        </div>
      </Modal>

      {/* Expense Modal */}
      <Modal
        open={expModal}
        onClose={() => setExpModal(false)}
        title="Додати витрату лабораторії"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setExpModal(false)}>Скасувати</Button>
            <Button onClick={saveExpense}>Зберегти витрату</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select label="Категорія" value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}>
            {Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Input label="Назва витрати *" value={expForm.title} onChange={(e) => setExpForm({ ...expForm, title: e.target.value })} placeholder="Оренда / Диски цирконію..." />
          <Input label={`Сума (${currency}) *`} type="number" value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} />
          <Input label="Постачальник" value={expForm.supplier} onChange={(e) => setExpForm({ ...expForm, supplier: e.target.value })} />
          <Input label="Коментар" value={expForm.comment} onChange={(e) => setExpForm({ ...expForm, comment: e.target.value })} />
        </div>
      </Modal>
    </div>
  );
};
