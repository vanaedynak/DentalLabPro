import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Search,
  Phone,
  Building2,
  CreditCard,
  KeyRound,
  Edit3,
  Trash2,
} from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { formatDate, formatMoney } from '@/lib/format';
import { Badge, Button, Card, Drawer, Input, Modal, Select, Textarea } from '@/components/ui/Primitives';
import { toast } from 'sonner';

export const DoctorsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { activeLaboratory, can } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';
  const canManage = can(PERMISSIONS.DOCTORS_MANAGE);

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formModal, setFormModal] = useState<{ open: boolean; editing: any | null }>({ open: false, editing: null });
  const [form, setForm] = useState({
    fullName: '',
    clinicName: '',
    phone: '',
    email: '',
    address: '',
    defaultDiscountPct: '0',
    creditLimit: '',
    notes: '',
  });
  const [payModal, setPayModal] = useState<{ open: boolean; doctor: any | null }>({ open: false, doctor: null });
  const [payForm, setPayForm] = useState({ amount: '', paymentMethod: 'cash', kind: 'payment', comment: '' });
  const [portalModal, setPortalModal] = useState<{ open: boolean; doctor: any | null }>({ open: false, doctor: null });
  const [portalForm, setPortalForm] = useState({ login: '', password: '' });

  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors', search],
    queryFn: () => apiRequest(`/doctors${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  });

  const { data: detail } = useQuery({
    queryKey: ['doctor', selectedId],
    queryFn: () => apiRequest(`/doctors/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  const openDoctorModal = (d: any | null) => {
    if (d) {
      setForm({
        fullName: d.fullName || '',
        clinicName: d.clinicName || '',
        phone: d.phone || '',
        email: d.email || '',
        address: d.address || '',
        defaultDiscountPct: String(d.defaultDiscountPct || 0),
        creditLimit: d.creditLimit != null ? String(d.creditLimit) : '',
        notes: d.notes || '',
      });
    } else {
      setForm({ fullName: '', clinicName: '', phone: '', email: '', address: '', defaultDiscountPct: '0', creditLimit: '', notes: '' });
    }
    setFormModal({ open: true, editing: d });
  };

  const saveDoctor = async () => {
    try {
      const payload = {
        ...form,
        defaultDiscountPct: Number(form.defaultDiscountPct) || 0,
        creditLimit: form.creditLimit !== '' ? Number(form.creditLimit) : null,
      };
      if (formModal.editing) {
        await apiRequest(`/doctors/${formModal.editing.id}`, { method: 'PATCH', body: payload });
      } else {
        await apiRequest('/doctors', { method: 'POST', body: payload });
      }
      queryClient.invalidateQueries({ queryKey: ['doctors'] });
      if (selectedId) queryClient.invalidateQueries({ queryKey: ['doctor', selectedId] });
      setFormModal({ open: false, editing: null });
      toast.success('Дані лікаря збережено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const savePayment = async () => {
    if (!payModal.doctor) return;
    try {
      await apiRequest('/finance/payments', {
        method: 'POST',
        body: {
          doctorId: payModal.doctor.id,
          amount: Number(payForm.amount),
          paymentMethod: payForm.paymentMethod,
          kind: payForm.kind,
          comment: payForm.comment,
        },
      });
      queryClient.invalidateQueries({ queryKey: ['doctors'] });
      queryClient.invalidateQueries({ queryKey: ['doctor', payModal.doctor.id] });
      queryClient.invalidateQueries({ queryKey: ['finance'] });
      setPayModal({ open: false, doctor: null });
      toast.success('Оплату лікаря зараховано');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const enablePortal = async () => {
    if (!portalModal.doctor) return;
    try {
      await apiRequest(`/doctors/${portalModal.doctor.id}/portal-account`, {
        method: 'POST',
        body: portalForm,
      });
      queryClient.invalidateQueries({ queryKey: ['doctors'] });
      queryClient.invalidateQueries({ queryKey: ['doctor', portalModal.doctor.id] });
      setPortalModal({ open: false, doctor: null });
      toast.success(`Портал лікаря активовано (логін: ${portalForm.login})`);
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const totalDebtAll = (doctors as any[]).reduce((s, d) => s + Math.max(0, Number(d.debt) || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-2xl tracking-tight text-slate-900 dark:text-white">
            Лікарі та стоматологічні клініки
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Всього клієнтів: <strong>{doctors.length}</strong> • Загальна заборгованість:{' '}
            <strong className="text-rose-600 tabular-nums">{formatMoney(totalDebtAll, currency)}</strong>
          </p>
        </div>
        {canManage && (
          <Button size="sm" onClick={() => openDoctorModal(null)}>
            <Plus className="w-4 h-4" /> Додати лікаря
          </Button>
        )}
      </div>

      <Card padding="sm">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Пошук лікаря за ПІБ, клінікою або телефоном..."
            className="w-full h-9 pl-9 pr-3 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {(doctors as any[]).map((d) => (
          <Card
            key={d.id}
            onClick={() => setSelectedId(d.id)}
            className="hover:border-[var(--accent)] hover:shadow-md transition cursor-pointer flex flex-col justify-between space-y-4"
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">{d.fullName}</h3>
                  {d.clinicName && (
                    <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                      <Building2 className="w-3.5 h-3.5" /> {d.clinicName}
                    </div>
                  )}
                </div>
                {d.portalAccount && <Badge color="#0D9488">Портал активний</Badge>}
              </div>

              {d.phone && (
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5" /> {d.phone}
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                <Badge color="#3B82F6">Нарядів: {d.ordersCount}</Badge>
                {d.defaultDiscountPct > 0 && <Badge color="#7C3AED">Знижка {d.defaultDiscountPct}%</Badge>}
                {d.customPricesCount > 0 && <Badge color="#0891B2">Свій прайс ({d.customPricesCount})</Badge>}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 text-xs">
              <div>
                <div className="text-slate-400">Замовлень</div>
                <div className="font-bold tabular-nums">{formatMoney(d.totalOrdersAmount, currency)}</div>
              </div>
              <div>
                <div className="text-slate-400">Оплачено</div>
                <div className="font-bold tabular-nums text-emerald-600">{formatMoney(d.totalPaid, currency)}</div>
              </div>
              <div>
                <div className="text-slate-400">Борг</div>
                <div className={`font-extrabold tabular-nums ${d.debt > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {formatMoney(d.debt, currency)}
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Doctor Detail Drawer */}
      <Drawer
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title={detail?.fullName || 'Картка лікаря'}
        subtitle={detail?.clinicName || detail?.phone || ''}
        width="lg"
        headerActions={
          detail && (
            <div className="flex items-center gap-1.5">
              {can(PERMISSIONS.FINANCE_RECEIVE_PAYMENT) && (
                <Button
                  size="sm"
                  onClick={() => {
                    setPayForm({ amount: String(Math.max(0, detail.debt || 0)), paymentMethod: 'cash', kind: 'payment', comment: '' });
                    setPayModal({ open: true, doctor: detail });
                  }}
                >
                  <CreditCard className="w-3.5 h-3.5" /> Оплата
                </Button>
              )}
              {canManage && !detail.user && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setPortalForm({ login: '', password: '' });
                    setPortalModal({ open: true, doctor: detail });
                  }}
                >
                  <KeyRound className="w-3.5 h-3.5" /> Портал
                </Button>
              )}
              {canManage && (
                <Button size="sm" variant="secondary" onClick={() => openDoctorModal(detail)}>
                  <Edit3 className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>
          )
        }
      >
        {detail && (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-3">
              <Card padding="sm">
                <div className="text-xs text-slate-400">Усього нарядів</div>
                <div className="font-display font-extrabold text-lg tabular-nums">{formatMoney(detail.totalOrdersAmount, currency)}</div>
              </Card>
              <Card padding="sm">
                <div className="text-xs text-slate-400">Фактично оплачено</div>
                <div className="font-display font-extrabold text-lg tabular-nums text-emerald-600">{formatMoney(detail.totalPaid, currency)}</div>
              </Card>
              <Card padding="sm">
                <div className="text-xs text-slate-400">Поточна заборгованість</div>
                <div className={`font-display font-extrabold text-lg tabular-nums ${detail.debt > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {formatMoney(detail.debt, currency)}
                </div>
              </Card>
            </div>

            {detail.notes && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 text-xs text-slate-600 dark:text-slate-300">
                <strong>Нотатка:</strong> {detail.notes}
              </div>
            )}

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                Історія нарядів ({detail.orders?.length || 0})
              </h4>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                    <tr>
                      <th className="p-2.5 text-left">Наряд</th>
                      <th className="p-2.5 text-left">Пацієнт</th>
                      <th className="p-2.5 text-left">Статус</th>
                      <th className="p-2.5 text-right">Сума</th>
                      <th className="p-2.5 text-right">Оплачено</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(detail.orders || []).map((o: any) => (
                      <tr key={o.id}>
                        <td className="p-2.5 font-mono-num font-bold">{o.orderNumber}</td>
                        <td className="p-2.5">{o.patientName}</td>
                        <td className="p-2.5"><Badge color={o.status.color}>{o.status.name}</Badge></td>
                        <td className="p-2.5 text-right tabular-nums font-semibold">{formatMoney(o.totalDoctorPrice, currency)}</td>
                        <td className="p-2.5 text-right tabular-nums text-emerald-600">{formatMoney(o.paidAmount, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                Історія оплат ({detail.payments?.length || 0})
              </h4>
              <div className="space-y-1.5">
                {(detail.payments || []).map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 text-xs">
                    <div>
                      <span className="font-semibold">{formatDate(p.paidAt)}</span> • {p.paymentMethod} • {p.comment || p.kind}
                    </div>
                    <span className="font-bold tabular-nums text-emerald-600">+{formatMoney(p.amount, p.currency)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {/* Doctor Form Modal */}
      <Modal
        open={formModal.open}
        onClose={() => setFormModal({ open: false, editing: null })}
        title={formModal.editing ? 'Редагувати лікаря' : 'Новий лікар / клініка'}
        footer={
          <>
            <Button variant="outline" onClick={() => setFormModal({ open: false, editing: null })}>Скасувати</Button>
            <Button onClick={saveDoctor}>Зберегти</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="ПІБ лікаря *" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
            <Input label="Назва клініки" value={form.clinicName} onChange={(e) => setForm({ ...form, clinicName: e.target.value })} />
            <Input label="Телефон" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Input label="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <Input label="Адреса доставки" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Базова знижка (%)" type="number" value={form.defaultDiscountPct} onChange={(e) => setForm({ ...form, defaultDiscountPct: e.target.value })} />
            <Input label={`Кредитний ліміт (${currency})`} type="number" value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: e.target.value })} />
          </div>
          <Textarea label="Коментарі" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
      </Modal>

      {/* Doctor Payment Modal */}
      <Modal
        open={payModal.open}
        onClose={() => setPayModal({ open: false, doctor: null })}
        title={`Оплата від ${payModal.doctor?.fullName || ''}`}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setPayModal({ open: false, doctor: null })}>Скасувати</Button>
            <Button onClick={savePayment}>Прийняти оплату</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label={`Сума (${currency})`} type="number" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
          <Select label="Тип операції" value={payForm.kind} onChange={(e) => setPayForm({ ...payForm, kind: e.target.value })}>
            <option value="payment">Оплата заборгованості</option>
            <option value="prepayment">Аванс / Передоплата</option>
            <option value="refund">Повернення коштів</option>
          </Select>
          <Select label="Спосіб оплати" value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}>
            <option value="cash">Готівка</option>
            <option value="card">Банківська картка</option>
            <option value="bank_transfer">Рахунок IBAN</option>
          </Select>
          <Input label="Коментар" value={payForm.comment} onChange={(e) => setPayForm({ ...payForm, comment: e.target.value })} />
        </div>
      </Modal>

      {/* Doctor Portal Modal */}
      <Modal
        open={portalModal.open}
        onClose={() => setPortalModal({ open: false, doctor: null })}
        title="Увімкнути портал лікаря"
        subtitle="Лікар зможе створювати наряди та бачити власну заборгованість"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setPortalModal({ open: false, doctor: null })}>Скасувати</Button>
            <Button onClick={enablePortal}>Створити доступ</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label="Логін для входу *" value={portalForm.login} onChange={(e) => setPortalForm({ ...portalForm, login: e.target.value })} />
          <Input label="Пароль (мін. 6 символів) *" type="password" value={portalForm.password} onChange={(e) => setPortalForm({ ...portalForm, password: e.target.value })} />
        </div>
      </Modal>
    </div>
  );
};
