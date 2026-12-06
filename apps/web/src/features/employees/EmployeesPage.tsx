import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Printer,
  Wallet,
  Award,
  Edit3,
  Shield,
} from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { apiRequest, buildDownloadUrl } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { formatDate, formatMoney } from '@/lib/format';
import { Badge, Button, Card, Drawer, Input, Modal, Select } from '@/components/ui/Primitives';
import { toast } from 'sonner';

export const EmployeesPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { activeLaboratory, can } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';
  const canManage = can(PERMISSIONS.EMPLOYEES_MANAGE);
  const canPay = can(PERMISSIONS.SALARIES_PAYOUT);
  const canAccrue = can(PERMISSIONS.SALARIES_MANAGE);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [empModal, setEmpModal] = useState<{ open: boolean; editing: any | null }>({ open: false, editing: null });
  const [empForm, setEmpForm] = useState({
    fullName: '',
    login: '',
    email: '',
    phone: '',
    password: '',
    roleId: '',
    position: '',
    status: 'active',
    salaryMode: 'piecework',
    salaryPercent: '35',
    fixedMonthly: '0',
  });

  const [accrualModal, setAccrualModal] = useState(false);
  const [accrualForm, setAccrualForm] = useState({ kind: 'bonus', amount: '', description: '' });

  const [payoutModal, setPayoutModal] = useState(false);
  const [payoutForm, setPayoutForm] = useState({ amount: '', kind: 'salary', paymentMethod: 'cash', comment: '' });

  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => apiRequest('/employees'),
  });
  const { data: rolesData } = useQuery({
    queryKey: ['roles'],
    queryFn: () => apiRequest('/roles'),
    enabled: canManage,
  });
  const { data: detail } = useQuery({
    queryKey: ['employee', selectedId],
    queryFn: () => apiRequest(`/employees/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  const openModal = (emp: any | null) => {
    if (emp) {
      setEmpForm({
        fullName: emp.user.fullName,
        login: emp.user.login,
        email: emp.user.email,
        phone: emp.user.phone || '',
        password: '',
        roleId: emp.role.id,
        position: emp.position || '',
        status: emp.status || 'active',
        salaryMode: emp.salaryConfig?.mode || 'piecework',
        salaryPercent: String(emp.salaryConfig?.percent ?? 35),
        fixedMonthly: String(emp.salaryConfig?.fixedMonthly ?? 0),
      });
    } else {
      const techRole = (rolesData?.roles || []).find((r: any) => r.code === 'TECHNICIAN');
      setEmpForm({
        fullName: '',
        login: '',
        email: '',
        phone: '',
        password: '',
        roleId: techRole?.id || rolesData?.roles?.[0]?.id || '',
        position: '',
        status: 'active',
        salaryMode: 'piecework',
        salaryPercent: '35',
        fixedMonthly: '0',
      });
    }
    setEmpModal({ open: true, editing: emp });
  };

  const saveEmployee = async () => {
    try {
      const payload: any = {
        fullName: empForm.fullName,
        phone: empForm.phone,
        email: empForm.email,
        roleId: empForm.roleId,
        position: empForm.position,
        status: empForm.status,
        salaryConfig: {
          mode: empForm.salaryMode,
          percent: Number(empForm.salaryPercent) || 0,
          fixedMonthly: Number(empForm.fixedMonthly) || 0,
        },
      };
      if (empModal.editing) {
        if (empForm.password) payload.newPassword = empForm.password;
        await apiRequest(`/employees/${empModal.editing.id}`, { method: 'PATCH', body: payload });
      } else {
        payload.login = empForm.login;
        payload.password = empForm.password;
        await apiRequest('/employees', { method: 'POST', body: payload });
      }
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      if (selectedId) queryClient.invalidateQueries({ queryKey: ['employee', selectedId] });
      setEmpModal({ open: false, editing: null });
      toast.success('Співробітника збережено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-2xl tracking-tight text-slate-900 dark:text-white">
            Співробітники, ролі та зарплати
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Управління командою, нарахуваннями за нарядами, бонусами, авансами та виплатами
          </p>
        </div>
        {canManage && (
          <Button size="sm" onClick={() => openModal(null)}>
            <Plus className="w-4 h-4" /> Додати співробітника
          </Button>
        )}
      </div>

      <Card padding="none" className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="table-cell-density text-left">Співробітник</th>
                <th className="table-cell-density text-left">Роль / Посада</th>
                <th className="table-cell-density text-center">Наряди (Акт / Викон)</th>
                <th className="table-cell-density text-right">Нараховано ЗП</th>
                <th className="table-cell-density text-right">Виплачено</th>
                <th className="table-cell-density text-right">До виплати</th>
                <th className="table-cell-density text-center">Статус</th>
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
                    <div className="font-semibold text-slate-900 dark:text-white">{e.user.fullName}</div>
                    <div className="text-xs text-slate-400">@{e.user.login} • {e.user.phone || e.user.email}</div>
                  </td>
                  <td className="table-cell-density">
                    <Badge color={e.role.code === 'OWNER' ? '#0D9488' : e.role.code === 'ADMIN' ? '#2563EB' : '#7C3AED'}>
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Employee Detail Drawer */}
      <Drawer
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title={detail?.user?.fullName || 'Картка співробітника'}
        subtitle={detail ? `${detail.role?.name} • ${detail.position || ''}` : ''}
        width="lg"
        headerActions={
          detail && (
            <div className="flex items-center gap-1.5">
              {can(PERMISSIONS.DOCUMENTS_PRINT) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => window.open(buildDownloadUrl(`/documents/payslip/${detail.id}/pdf`), '_blank')}
                >
                  <Printer className="w-3.5 h-3.5" /> Лист PDF
                </Button>
              )}
              {canAccrue && (
                <Button size="sm" variant="secondary" onClick={() => setAccrualModal(true)}>
                  <Award className="w-3.5 h-3.5" /> Бонус / Штраф
                </Button>
              )}
              {canPay && (
                <Button
                  size="sm"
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
                <Button size="sm" variant="ghost" onClick={() => openModal(detail)}>
                  <Edit3 className="w-3.5 h-3.5" />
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
                  <div className="text-xs text-slate-400">Нараховано всього</div>
                  <div className="font-display font-extrabold text-lg tabular-nums">
                    {formatMoney(detail.payrollSummary.totalAccrued, currency)}
                  </div>
                </Card>
                <Card padding="sm">
                  <div className="text-xs text-slate-400">Виплачено / Аванси</div>
                  <div className="font-display font-extrabold text-lg tabular-nums text-emerald-600">
                    {formatMoney(detail.payrollSummary.totalPaidOut, currency)}
                  </div>
                </Card>
                <Card padding="sm">
                  <div className="text-xs text-slate-400">Борг лабораторії техніку</div>
                  <div className="font-display font-extrabold text-lg tabular-nums text-blue-600 dark:text-blue-400">
                    {formatMoney(detail.payrollSummary.balanceOwed, currency)}
                  </div>
                </Card>
              </div>
            )}

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                Нарахування ({detail.salaryAccruals?.length || 0})
              </h4>
              <div className="space-y-1.5 max-h-56 overflow-y-auto">
                {(detail.salaryAccruals || []).map((a: any) => (
                  <div key={a.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 text-xs">
                    <div>
                      <span className="font-semibold">{formatDate(a.createdAt)}</span> • {a.description || a.kind}
                    </div>
                    <span className={`font-bold tabular-nums ${a.amount >= 0 ? 'text-blue-600' : 'text-rose-600'}`}>
                      {a.amount >= 0 ? '+' : ''}
                      {formatMoney(a.amount, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                Історія виплат ({detail.salaryPayouts?.length || 0})
              </h4>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {(detail.salaryPayouts || []).map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 text-xs">
                    <div>
                      <span className="font-semibold">{formatDate(p.paidAt)}</span> • {p.kind} ({p.paymentMethod}) {p.comment || ''}
                    </div>
                    <span className="font-bold tabular-nums text-emerald-600">-{formatMoney(p.amount, p.currency)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {/* Create/Edit Employee Modal */}
      <Modal
        open={empModal.open}
        onClose={() => setEmpModal({ open: false, editing: null })}
        title={empModal.editing ? 'Редагувати співробітника' : 'Новий співробітник'}
        footer={
          <>
            <Button variant="outline" onClick={() => setEmpModal({ open: false, editing: null })}>Скасувати</Button>
            <Button onClick={saveEmployee}>Зберегти</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="ПІБ *" value={empForm.fullName} onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })} />
            <Input label="Посада" value={empForm.position} onChange={(e) => setEmpForm({ ...empForm, position: e.target.value })} placeholder="Кераміст / CAD-CAM" />
            <Input label="Логін *" value={empForm.login} disabled={Boolean(empModal.editing)} onChange={(e) => setEmpForm({ ...empForm, login: e.target.value })} />
            <Input
              label={empModal.editing ? 'Новий пароль (залиште порожнім)' : 'Пароль (мін. 6 символів) *'}
              type="password"
              value={empForm.password}
              onChange={(e) => setEmpForm({ ...empForm, password: e.target.value })}
            />
            <Input label="Email" value={empForm.email} onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })} />
            <Input label="Телефон" value={empForm.phone} onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select label="Роль доступу" value={empForm.roleId} onChange={(e) => setEmpForm({ ...empForm, roleId: e.target.value })}>
              {(rolesData?.roles || []).map((r: any) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </Select>
            <Select label="Схема зарплати" value={empForm.salaryMode} onChange={(e) => setEmpForm({ ...empForm, salaryMode: e.target.value })}>
              <option value="piecework">Відрядна (за кожну одиницю роботи)</option>
              <option value="percent">Відсоток від суми нарядів (%)</option>
              <option value="fixed">Фіксований оклад на місяць</option>
            </Select>
          </div>
          {empForm.salaryMode === 'percent' && (
            <Input label="Відсоток техніку (%)" type="number" value={empForm.salaryPercent} onChange={(e) => setEmpForm({ ...empForm, salaryPercent: e.target.value })} />
          )}
          {empForm.salaryMode === 'fixed' && (
            <Input label={`Оклад на місяць (${currency})`} type="number" value={empForm.fixedMonthly} onChange={(e) => setEmpForm({ ...empForm, fixedMonthly: e.target.value })} />
          )}
        </div>
      </Modal>

      {/* Bonus / Deduction Modal */}
      <Modal
        open={accrualModal}
        onClose={() => setAccrualModal(false)}
        title="Нарахування / Бонус / Утримання"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setAccrualModal(false)}>Скасувати</Button>
            <Button onClick={submitAccrual}>Застосувати</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select label="Тип" value={accrualForm.kind} onChange={(e) => setAccrualForm({ ...accrualForm, kind: e.target.value })}>
            <option value="bonus">Премія / Бонус (+)</option>
            <option value="fixed_base">Фіксована ставка (+)</option>
            <option value="manual_adjustment">Ручне коригування (+ / -)</option>
            <option value="deduction">Утримання / Штраф (-)</option>
          </Select>
          <Input label={`Сума (${currency})`} type="number" value={accrualForm.amount} onChange={(e) => setAccrualForm({ ...accrualForm, amount: e.target.value })} />
          <Input label="Підстава / Коментар" value={accrualForm.description} onChange={(e) => setAccrualForm({ ...accrualForm, description: e.target.value })} />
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
            <Button variant="outline" onClick={() => setPayoutModal(false)}>Скасувати</Button>
            <Button onClick={submitPayout}>Провести виплату</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label={`Сума (${currency})`} type="number" value={payoutForm.amount} onChange={(e) => setPayoutForm({ ...payoutForm, amount: e.target.value })} />
          <Select label="Тип виплати" value={payoutForm.kind} onChange={(e) => setPayoutForm({ ...payoutForm, kind: e.target.value })}>
            <option value="salary">Зарплата</option>
            <option value="advance">Аванс</option>
            <option value="bonus">Премія</option>
          </Select>
          <Select label="Спосіб виплати" value={payoutForm.paymentMethod} onChange={(e) => setPayoutForm({ ...payoutForm, paymentMethod: e.target.value })}>
            <option value="cash">Готівка</option>
            <option value="card">На картку</option>
            <option value="bank_transfer">Банківський переказ</option>
          </Select>
          <Input label="Коментар" value={payoutForm.comment} onChange={(e) => setPayoutForm({ ...payoutForm, comment: e.target.value })} />
        </div>
      </Modal>
    </div>
  );
};
