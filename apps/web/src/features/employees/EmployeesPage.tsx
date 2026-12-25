import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Printer,
  Wallet,
  Award,
  Edit3,
  Shield,
  LayoutGrid,
  Table as TableIcon,
  Trash2,
} from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { apiRequest, buildDownloadUrl } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn, formatDate, formatMoney, localizeDentalLabel } from '@/lib/format';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Drawer,
  GroupedSection,
  Input,
  Modal,
  Select,
} from '@/components/ui/Primitives';
import { EmployeeFormModal } from '@/components/forms/EmployeeFormModal';
import { toast } from 'sonner';

export const EmployeesPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { activeLaboratory, can, activeMembership } = useAuthStore();
  const isDoctor = activeMembership?.roleCode === 'DOCTOR';
  const currency = activeLaboratory?.defaultCurrency || 'UAH';
  const canManage = can(PERMISSIONS.EMPLOYEES_MANAGE);
  const canPay = can(PERMISSIONS.SALARIES_PAYOUT);
  const canAccrue = can(PERMISSIONS.SALARIES_MANAGE);

  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [empModal, setEmpModal] = useState<{ open: boolean; editing: any | null }>({
    open: false,
    editing: null,
  });

  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);
  const currentMember = useAuthStore((st) => st.activeMembership);
  const canDelete = (e: any) => canManage && e.role?.code !== 'OWNER' && e.id !== currentMember?.id;

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/employees/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success(`${deleteTarget.user?.fullName || 'Співробітника'} видалено`);
      if (selectedId === deleteTarget.id) setSelectedId(null);
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['doctors'] });
    } catch (err: any) {
      toast.error(err?.message || 'Не вдалося видалити');
    } finally {
      setDeleting(false);
    }
  };

  const [accrualModal, setAccrualModal] = useState(false);
  const [accrualForm, setAccrualForm] = useState({ kind: 'bonus', amount: '', description: '' });

  const [payoutModal, setPayoutModal] = useState(false);
  const [payoutForm, setPayoutForm] = useState({
    amount: '',
    kind: 'salary',
    paymentMethod: 'cash',
    comment: '',
  });

  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => apiRequest('/employees'),
    enabled: !isDoctor,
  });

  const { data: detail } = useQuery({
    queryKey: ['employee', selectedId],
    queryFn: () => apiRequest(`/employees/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  const submitAccrual = async () => {
    if (!selectedId) return;
    try {
      await apiRequest(`/employees/${selectedId}/accruals`, {
        method: 'POST',
        body: {
          kind: accrualForm.kind,
          amount: Number(accrualForm.amount),
          description: accrualForm.description,
        },
      });
      queryClient.invalidateQueries({ queryKey: ['employee', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['finance'] });
      setAccrualModal(false);
      setAccrualForm({ kind: 'bonus', amount: '', description: '' });
      toast.success('Нарахування / коригування додано');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const submitPayout = async () => {
    if (!selectedId) return;
    try {
      await apiRequest(`/employees/${selectedId}/payouts`, {
        method: 'POST',
        body: {
          amount: Number(payoutForm.amount),
          kind: payoutForm.kind,
          paymentMethod: payoutForm.paymentMethod,
          comment: payoutForm.comment,
        },
      });
      queryClient.invalidateQueries({ queryKey: ['employee', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['finance'] });
      setPayoutModal(false);
      setPayoutForm({ amount: '', kind: 'salary', paymentMethod: 'cash', comment: '' });
      toast.success('Виплату співробітнику проведено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-slate-900 dark:text-white">
            Персонал та техніки
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Команда лабораторії, ролі, нарахування та виплати зарплат
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden sm:inline-flex surface-card p-1 rounded-full border border-slate-200/70 dark:border-slate-800">
            <button
              onClick={() => setViewMode('cards')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer',
                viewMode === 'cards' ? 'primary-bg' : 'text-slate-500',
              )}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Картки
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer',
                viewMode === 'table' ? 'primary-bg' : 'text-slate-500',
              )}
            >
              <TableIcon className="w-3.5 h-3.5" /> Таблиця
            </button>
          </div>

          {canManage && (
            <Button pill size="md" onClick={() => setEmpModal({ open: true, editing: null })}>
              <Plus className="w-4 h-4" /> Додати техніка
            </Button>
          )}
        </div>
      </div>

      {viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {(employees as any[]).map((e) => (
            <Card
              key={e.id}
              onClick={() => setSelectedId(e.id)}
              className="hover:border-[var(--accent)] hover:shadow-md transition cursor-pointer flex flex-col justify-between gap-3.5"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11.5 h-11.5 rounded-full primary-soft-bg primary-text dark:bg-white/10 dark:text-white flex items-center justify-center font-display font-extrabold text-sm shrink-0">
                    {e.user.fullName?.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display font-bold text-base text-slate-900 dark:text-white truncate">
                      {e.user.fullName}
                    </h3>
                    <div className="text-xs text-slate-500 truncate">
                      {e.position || e.role.name}
                    </div>
                  </div>
                </div>

                {/* Direct 1-click Edit button right on the card! */}
                {canManage && (
                  <button
                    type="button"
                    title="Редагувати"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setEmpModal({ open: true, editing: e });
                    }}
                    className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                )}
                {canDelete(e) && (
                  <button
                    type="button"
                    title="Видалити"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setDeleteTarget(e);
                    }}
                    className="w-8 h-8 -ml-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-500/15 text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer shrink-0 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Badge
                  color={
                    e.role.code === 'OWNER'
                      ? '#243B64'
                      : e.role.code === 'ADMIN'
                        ? '#2563EB'
                        : '#7C3AED'
                  }
                >
                  <Shield className="w-3 h-3" /> {e.role.name}
                </Badge>
                <Badge color={e.status === 'active' ? '#10B981' : '#94A3B8'}>
                  {e.status === 'active' ? 'Активний' : e.status}
                </Badge>
                <Badge>
                  В роботі: {e.stats.activeOrdersCount} · Вик: {e.stats.completedOrdersCount}
                </Badge>
              </div>

              {e.payroll && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <div className="text-slate-400">Нараховано</div>
                    <div className="font-bold tabular-nums">
                      {formatMoney(e.payroll.totalAccrued, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Виплачено</div>
                    <div className="font-bold tabular-nums text-emerald-600">
                      {formatMoney(e.payroll.totalPaidOut, currency)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-slate-400">До виплати</div>
                    <div className="font-extrabold tabular-nums text-blue-600 dark:text-blue-400">
                      {formatMoney(e.payroll.balanceOwed, currency)}
                    </div>
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/90 dark:bg-slate-950/70 text-xs text-slate-500 border-b border-slate-200/80 dark:border-slate-800">
                <tr>
                  <th className="table-cell-density text-left">Співробітник</th>
                  <th className="table-cell-density text-left">Роль / Посада</th>
                  <th className="table-cell-density text-center">Наряди (Акт / Вик)</th>
                  <th className="table-cell-density text-right">Нараховано ЗП</th>
                  <th className="table-cell-density text-right">Виплачено</th>
                  <th className="table-cell-density text-right">До виплати</th>
                  <th className="table-cell-density text-center">Статус</th>
                  {canManage && <th className="table-cell-density w-20" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(employees as any[]).map((e) => (
                  <tr
                    key={e.id}
                    onClick={() => setSelectedId(e.id)}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer"
                  >
                    <td className="table-cell-density">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {e.user.fullName}
                      </div>
                      <div className="text-xs text-slate-400">
                        @{e.user.login} · {e.user.phone || e.user.email}
                      </div>
                    </td>
                    <td className="table-cell-density">
                      <Badge
                        color={
                          e.role.code === 'OWNER'
                            ? '#243B64'
                            : e.role.code === 'ADMIN'
                              ? '#2563EB'
                              : '#7C3AED'
                        }
                      >
                        <Shield className="w-3 h-3" /> {e.role.name}
                      </Badge>
                      <div className="text-xs text-slate-500 mt-0.5">{e.position}</div>
                    </td>
                    <td className="table-cell-density text-center tabular-nums font-medium">
                      {e.stats.activeOrdersCount} / {e.stats.completedOrdersCount}
                    </td>
                    <td className="table-cell-density text-right tabular-nums font-semibold">
                      {e.payroll ? formatMoney(e.payroll.totalAccrued, currency) : '—'}
                    </td>
                    <td className="table-cell-density text-right tabular-nums text-emerald-600">
                      {e.payroll ? formatMoney(e.payroll.totalPaidOut, currency) : '—'}
                    </td>
                    <td className="table-cell-density text-right tabular-nums font-extrabold text-blue-600 dark:text-blue-400">
                      {e.payroll ? formatMoney(e.payroll.balanceOwed, currency) : '—'}
                    </td>
                    <td className="table-cell-density text-center">
                      <Badge color={e.status === 'active' ? '#10B981' : '#94A3B8'}>
                        {e.status === 'active' ? 'Активний' : e.status}
                      </Badge>
                    </td>
                    {canManage && (
                      <td
                        className="table-cell-density text-right"
                        onClick={(ev) => ev.stopPropagation()}
                      >
                        <button
                          onClick={() => setEmpModal({ open: true, editing: e })}
                          title="Редагувати"
                          className="p-1.5 rounded-full text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {canDelete(e) && (
                          <button
                            onClick={() => setDeleteTarget(e)}
                            title="Видалити"
                            className="p-1.5 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Employee Detail Drawer */}
      <Drawer
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title={detail?.user?.fullName || 'Картка співробітника'}
        subtitle={detail ? `${detail.role?.name} · ${detail.position || ''}` : ''}
        width="lg"
        headerActions={
          detail && (
            <div className="flex items-center gap-1.5">
              {can(PERMISSIONS.DOCUMENTS_PRINT) && (
                <Button
                  size="sm"
                  variant="outline"
                  pill
                  onClick={() =>
                    window.open(buildDownloadUrl(`/documents/payslip/${detail.id}/pdf`), '_blank')
                  }
                >
                  <Printer className="w-3.5 h-3.5" /> PDF
                </Button>
              )}
              {canAccrue && (
                <Button size="sm" variant="secondary" pill onClick={() => setAccrualModal(true)}>
                  <Award className="w-3.5 h-3.5" /> Бонус
                </Button>
              )}
              {canPay && (
                <Button
                  size="sm"
                  pill
                  onClick={() => {
                    setPayoutForm({
                      amount: String(Math.max(0, detail.payrollSummary?.balanceOwed || 0)),
                      kind: 'salary',
                      paymentMethod: 'cash',
                      comment: '',
                    });
                    setPayoutModal(true);
                  }}
                >
                  <Wallet className="w-3.5 h-3.5" /> Виплатити
                </Button>
              )}
              {canManage && (
                <Button
                  size="sm"
                  variant="ghost"
                  pill
                  onClick={() => setEmpModal({ open: true, editing: detail })}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </Button>
              )}
              {canDelete(detail) && (
                <Button size="sm" variant="ghost" pill title="Видалити" onClick={() => setDeleteTarget(detail)}>
                  <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                </Button>
              )}
            </div>
          )
        }
      >
        {detail && (
          <div className="space-y-5">
            {detail.payrollSummary && (
              <div className="grid grid-cols-3 gap-3">
                <Card padding="sm">
                  <div className="text-xs text-slate-400">Нараховано</div>
                  <div className="font-display font-extrabold text-lg tabular-nums">
                    {formatMoney(detail.payrollSummary.totalAccrued, currency)}
                  </div>
                </Card>
                <Card padding="sm">
                  <div className="text-xs text-slate-400">Виплачено</div>
                  <div className="font-display font-extrabold text-lg tabular-nums text-emerald-600">
                    {formatMoney(detail.payrollSummary.totalPaidOut, currency)}
                  </div>
                </Card>
                <Card padding="sm">
                  <div className="text-xs text-slate-400">До виплати</div>
                  <div className="font-display font-extrabold text-lg tabular-nums text-blue-600 dark:text-blue-400">
                    {formatMoney(detail.payrollSummary.balanceOwed, currency)}
                  </div>
                </Card>
              </div>
            )}

            {/* Per-Work Manual Technician Pay from Orders (NO auto-summing, exact work amounts!) */}
            <GroupedSection
              title={`Роботи в нарядах і оплата (${detail.assignedWorkItems?.length || 0})`}
            >
              <div className="divide-y divide-slate-100 dark:divide-white/10 max-h-72 overflow-y-auto">
                {(detail.assignedWorkItems || []).length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-400">
                    Призначених робіт ще немає
                  </div>
                ) : (
                  (detail.assignedWorkItems || []).map((wi: any) => (
                    <div
                      key={wi.id}
                      className="flex items-start justify-between gap-3 p-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: wi.metadata?.color || '#16A34A' }}
                          />
                          <span>{wi.titleSnapshot}</span>
                          {wi.toothCodes?.length > 0 && (
                            <span className="font-mono-num text-[11px] text-slate-500">
                              ({wi.toothCodes.join(', ')})
                            </span>
                          )}
                        </div>
                        <div className="text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono-num">{wi.orderNumber}</span>
                          <span>· {wi.patientName}</span>
                          {wi.status && (
                            <Badge color={wi.status.color} className="text-[10px]">
                              {wi.status.name}
                            </Badge>
                          )}
                        </div>
                      </div>
                      <span className="font-display font-extrabold text-sm tabular-nums text-blue-600 dark:text-blue-400 shrink-0">
                        {wi.manualTechPay != null && wi.manualTechPay > 0
                          ? formatMoney(wi.manualTechPay, wi.currency || currency)
                          : '—'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </GroupedSection>

            <GroupedSection title={`Нарахування (${detail.salaryAccruals?.length || 0})`}>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
                {(detail.salaryAccruals || []).length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-400">Нарахувань ще немає</div>
                ) : (
                  (detail.salaryAccruals || []).map((a: any) => (
                    <div key={a.id} className="flex items-center justify-between p-3 text-xs">
                      <div>
                        <span className="font-semibold">{formatDate(a.createdAt)}</span> ·{' '}
                        {a.description || a.kind}
                      </div>
                      <span
                        className={`font-bold tabular-nums ${
                          a.amount >= 0 ? 'text-blue-600' : 'text-rose-600'
                        }`}
                      >
                        {a.amount >= 0 ? '+' : ''}
                        {formatMoney(a.amount, currency)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </GroupedSection>

            <GroupedSection title={`Історія виплат (${detail.salaryPayouts?.length || 0})`}>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
                {(detail.salaryPayouts || []).length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-400">Виплат ще немає</div>
                ) : (
                  (detail.salaryPayouts || []).map((p: any) => (
                    <div key={p.id} className="flex items-center justify-between p-3 text-xs">
                      <div>
                        <span className="font-semibold">{formatDate(p.paidAt)}</span> · {p.kind} (
                        {p.paymentMethod}) {p.comment || ''}
                      </div>
                      <span className="font-bold tabular-nums text-emerald-600">
                        -{formatMoney(p.amount, p.currency)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </GroupedSection>
          </div>
        )}
      </Drawer>

      {/* Unified Single-Form Employee / Technician Modal */}
      <EmployeeFormModal
        open={empModal.open}
        onClose={() => setEmpModal({ open: false, editing: null })}
        editing={empModal.editing}
      />

      {/* Bonus / Deduction Modal */}
      <Modal
        open={accrualModal}
        onClose={() => setAccrualModal(false)}
        title="Нарахування / Бонус / Утримання"
        size="sm"
        footer={
          <>
            <Button variant="outline" pill onClick={() => setAccrualModal(false)}>
              Скасувати
            </Button>
            <Button pill onClick={submitAccrual}>
              Застосувати
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select
            label="Тип"
            value={accrualForm.kind}
            onChange={(e) => setAccrualForm({ ...accrualForm, kind: e.target.value })}
          >
            <option value="bonus">Премія / Бонус (+)</option>
            <option value="fixed_base">Фіксована ставка (+)</option>
            <option value="manual_adjustment">Ручне коригування (+ / -)</option>
            <option value="deduction">Утримання / Штраф (-)</option>
          </Select>
          <Input
            label={`Сума (${currency})`}
            type="number"
            value={accrualForm.amount}
            onChange={(e) => setAccrualForm({ ...accrualForm, amount: e.target.value })}
          />
          <Input
            label="Підстава / Коментар"
            value={accrualForm.description}
            onChange={(e) => setAccrualForm({ ...accrualForm, description: e.target.value })}
          />
        </div>
      </Modal>

      {/* Payout Modal */}
      <Modal
        open={payoutModal}
        onClose={() => setPayoutModal(false)}
        title="Виплата співробітнику"
        size="sm"
        footer={
          <>
            <Button variant="outline" pill onClick={() => setPayoutModal(false)}>
              Скасувати
            </Button>
            <Button pill onClick={submitPayout}>
              Провести виплату
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label={`Сума (${currency})`}
            type="number"
            value={payoutForm.amount}
            onChange={(e) => setPayoutForm({ ...payoutForm, amount: e.target.value })}
          />
          <Select
            label="Тип виплати"
            value={payoutForm.kind}
            onChange={(e) => setPayoutForm({ ...payoutForm, kind: e.target.value })}
          >
            <option value="salary">Зарплата</option>
            <option value="advance">Аванс</option>
            <option value="bonus">Премія</option>
          </Select>
          <Select
            label="Спосіб виплати"
            value={payoutForm.paymentMethod}
            onChange={(e) => setPayoutForm({ ...payoutForm, paymentMethod: e.target.value })}
          >
            <option value="cash">Готівка</option>
            <option value="card">На картку</option>
            <option value="bank_transfer">Банківський переказ</option>
          </Select>
          <Input
            label="Коментар"
            value={payoutForm.comment}
            onChange={(e) => setPayoutForm({ ...payoutForm, comment: e.target.value })}
          />
        </div>
      </Modal>
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title={`Видалити ${deleteTarget?.user?.fullName || 'співробітника'}?`}
        description={
          deleteTarget?.role?.code === 'DOCTOR'
            ? 'Лікар зникне з персоналу та зі списку лікарів, а його вхід у портал буде закрито. Вже створені наряди залишаться в історії.'
            : 'Співробітник зникне з персоналу і більше не зможе увійти. Вже створені наряди та історія зарплати залишаться.'
        }
        confirmLabel="Видалити"
      />
    </div>
  );
};
