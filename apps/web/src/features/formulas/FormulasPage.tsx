import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Calculator,
  Sparkles,
  Trash2,
  Edit3,
  Play,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { formatMoney } from '@/lib/format';
import { Badge, Button, Card, Input, Modal, Select, Switch } from '@/components/ui/Primitives';
import { toast } from 'sonner';

const SCOPE_LABELS: Record<string, string> = {
  ITEM_DOCTOR_PRICE: 'Ціна позиції лікарю',
  ITEM_TECH_PAY: 'Оплата позиції техніку',
  ITEM_MATERIAL_COST: 'Собівартість матеріалів позиції',
  ORDER_DOCTOR_TOTAL: 'Загальна вартість наряду лікарю',
  ORDER_TECH_TOTAL: 'Загальна зарплата техніку по наряду',
};

const ACTION_LABELS: Record<string, string> = {
  SET_FIXED: 'Встановити фіксовану суму',
  ADD_FIXED: 'Додати фіксовану суму (+/-)',
  ADD_PERCENT: 'Націнка / Знижка у відсотках (%)',
  MULTIPLY: 'Помножити на коефіцієнт',
  EXPRESSION: 'Власна математична формула',
};

const FORMULA_VARS = [
  'doctor_price',
  'tech_pay',
  'material_cost',
  'qty',
  'teeth_count',
  'is_urgent',
  'subtotal_doctor',
  'subtotal_tech',
  'round()',
];

export const FormulasPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { activeLaboratory, can } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';
  const canManage = can(PERMISSIONS.FORMULAS_MANAGE);

  const { data: rules = [] } = useQuery({
    queryKey: ['formulas'],
    queryFn: () => apiRequest('/formulas'),
  });
  const { data: catalog = [] } = useQuery({
    queryKey: ['catalog'],
    queryFn: () => apiRequest('/catalog'),
  });
  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors'],
    queryFn: () => apiRequest('/doctors'),
  });
  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => apiRequest('/employees'),
  });

  const allWorks = useMemo(
    () => (catalog as any[]).flatMap((c) => (c.workItems || []).map((w: any) => ({ ...w, categoryName: c.name }))),
    [catalog],
  );

  // Rule Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<any | null>(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    scope: 'ITEM_TECH_PAY',
    priority: '10',
    isActive: true,
    actionType: 'SET_FIXED',
    value: '500',
    formulaExpression: 'tech_pay + (is_urgent ? 150 : 0)',
    categoryId: '',
    workItemId: '',
    doctorId: '',
    technicianId: '',
    isUrgent: false,
    minQuantity: '',
  });
  const [exprCheck, setExprCheck] = useState<{ valid: boolean; sampleResult?: number; error?: string } | null>(null);

  // Live Simulator state
  const [simWorkId, setSimWorkId] = useState('');
  const [simQty, setSimQty] = useState(3);
  const [simDoctorId, setSimDoctorId] = useState('');
  const [simTechId, setSimTechId] = useState('');
  const [simPriority, setSimPriority] = useState<'normal' | 'urgent'>('urgent');
  const [simResult, setSimResult] = useState<any>(null);

  useEffect(() => {
    if (!simWorkId && allWorks.length > 0) setSimWorkId(allWorks[0].id);
  }, [allWorks, simWorkId]);

  const runSimulation = async () => {
    if (!simWorkId) return;
    try {
      const res = await apiRequest('/formulas/simulate', {
        method: 'POST',
        body: {
          doctorId: simDoctorId || null,
          technicianId: simTechId || null,
          priority: simPriority,
          items: [{ workItemId: simWorkId, quantity: Number(simQty) || 1, teethCount: Number(simQty) || 1 }],
        },
      });
      setSimResult(res);
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  useEffect(() => {
    if (simWorkId) runSimulation();
  }, [simWorkId, simQty, simDoctorId, simTechId, simPriority, rules]);

  const openModal = (rule: any | null) => {
    setExprCheck(null);
    if (rule) {
      const cond = rule.conditions || {};
      setEditingRule(rule);
      setForm({
        name: rule.name,
        description: rule.description || '',
        scope: rule.scope,
        priority: String(rule.priority),
        isActive: rule.isActive,
        actionType: rule.actionType,
        value: String(rule.value),
        formulaExpression: rule.formulaExpression || '',
        categoryId: cond.categoryId || '',
        workItemId: cond.workItemId || '',
        doctorId: cond.doctorId || '',
        technicianId: cond.technicianId || '',
        isUrgent: Boolean(cond.isUrgent),
        minQuantity: cond.minQuantity != null ? String(cond.minQuantity) : '',
      });
    } else {
      setEditingRule(null);
      setForm({
        name: '',
        description: '',
        scope: 'ITEM_TECH_PAY',
        priority: '10',
        isActive: true,
        actionType: 'SET_FIXED',
        value: '500',
        formulaExpression: 'tech_pay + (is_urgent ? 150 : 0)',
        categoryId: '',
        workItemId: '',
        doctorId: '',
        technicianId: '',
        isUrgent: false,
        minQuantity: '',
      });
    }
    setModalOpen(true);
  };

  const validateFormula = async (expr: string) => {
    const res = await apiRequest('/formulas/validate', { method: 'POST', body: { expression: expr } });
    setExprCheck(res);
  };

  const saveRule = async () => {
    if (!form.name.trim()) {
      toast.error('Введіть назву правила');
      return;
    }
    const conditions: any = {};
    if (form.categoryId) conditions.categoryId = form.categoryId;
    if (form.workItemId) conditions.workItemId = form.workItemId;
    if (form.doctorId) conditions.doctorId = form.doctorId;
    if (form.technicianId) conditions.technicianId = form.technicianId;
    if (form.isUrgent) conditions.isUrgent = true;
    if (form.minQuantity !== '') conditions.minQuantity = Number(form.minQuantity);

    const payload = {
      name: form.name.trim(),
      description: form.description,
      scope: form.scope,
      priority: Number(form.priority) || 10,
      isActive: form.isActive,
      actionType: form.actionType,
      value: Number(form.value) || 0,
      formulaExpression: form.actionType === 'EXPRESSION' ? form.formulaExpression : null,
      conditions,
    };

    try {
      if (editingRule) {
        await apiRequest(`/formulas/${editingRule.id}`, { method: 'PATCH', body: payload });
      } else {
        await apiRequest('/formulas', { method: 'POST', body: payload });
      }
      queryClient.invalidateQueries({ queryKey: ['formulas'] });
      setModalOpen(false);
      toast.success('Правило розрахунку збережено!');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const toggleRule = async (rule: any) => {
    try {
      await apiRequest(`/formulas/${rule.id}`, {
        method: 'PATCH',
        body: { isActive: !rule.isActive },
      });
      queryClient.invalidateQueries({ queryKey: ['formulas'] });
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-2xl tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Calculator className="w-6 h-6 accent-text" /> Конструктор формул і розрахунків
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Налаштовуйте власні правила зарплат, націнок за терміновість, бонусів і формул без участі програміста
          </p>
        </div>
        {canManage && (
          <Button size="sm" onClick={() => openModal(null)}>
            <Plus className="w-4 h-4" /> Створити правило / формулу
          </Button>
        )}
      </div>

      <div className="grid grid-cols-12 gap-5">
        {/* Left: Rules List */}
        <div className="col-span-12 xl:col-span-7 space-y-3">
          {(rules as any[]).map((rule) => (
            <Card key={rule.id} className="space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-slate-900 dark:text-white">{rule.name}</span>
                    <Badge color={rule.isActive ? '#10B981' : '#94A3B8'}>
                      {rule.isActive ? 'Активне' : 'Вимкнено'}
                    </Badge>
                    <Badge color="#6366F1">{SCOPE_LABELS[rule.scope] || rule.scope}</Badge>
                  </div>
                  {rule.description && <p className="text-xs text-slate-500">{rule.description}</p>}
                </div>

                {canManage && (
                  <div className="flex items-center gap-2 shrink-0">
                    <Switch checked={rule.isActive} onChange={() => toggleRule(rule)} />
                    <button
                      onClick={() => openModal(rule)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={async () => {
                        await apiRequest(`/formulas/${rule.id}`, { method: 'DELETE' });
                        queryClient.invalidateQueries({ queryKey: ['formulas'] });
                        toast.success('Правило видалено');
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="space-x-2">
                  <span className="font-semibold text-slate-500">Дія:</span>
                  <span className="font-mono-num font-bold accent-text">
                    {rule.actionType === 'EXPRESSION'
                      ? rule.formulaExpression
                      : rule.actionType === 'ADD_PERCENT'
                        ? `${rule.value >= 0 ? '+' : ''}${rule.value}%`
                        : rule.actionType === 'SET_FIXED'
                          ? `= ${formatMoney(rule.value, currency)}`
                          : rule.actionType === 'ADD_FIXED'
                            ? `${rule.value >= 0 ? '+' : ''}${formatMoney(rule.value, currency)}`
                            : `× ${rule.value}`}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">
                  Пріоритет: #{rule.priority}
                  {rule.conditions?.isUrgent ? ' • Лише термінові' : ''}
                  {rule.conditions?.minQuantity ? ` • Від ${rule.conditions.minQuantity} од.` : ''}
                </div>
              </div>
            </Card>
          ))}
        </div>

        {/* Right: Live Formula Simulator */}
        <Card className="col-span-12 xl:col-span-5 h-fit sticky top-20 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base flex items-center gap-2">
              <Sparkles className="w-4.5 h-4.5 accent-text" /> Живий симулятор розрахунку
            </h3>
            <Button size="sm" variant="secondary" onClick={runSimulation}>
              <Play className="w-3.5 h-3.5" /> Перерахувати
            </Button>
          </div>

          <div className="space-y-3">
            <Select label="Вид роботи" value={simWorkId} onChange={(e) => setSimWorkId(e.target.value)}>
              {allWorks.map((w: any) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.doctorPrice} / {w.technicianPay} {currency})
                </option>
              ))}
            </Select>

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Кількість зубів / од."
                type="number"
                min={1}
                value={simQty}
                onChange={(e) => setSimQty(Number(e.target.value) || 1)}
              />
              <Select label="Пріоритет" value={simPriority} onChange={(e) => setSimPriority(e.target.value as any)}>
                <option value="normal">Звичайний</option>
                <option value="urgent">⚡ Терміновий</option>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Select label="Лікар (індив. прайс)" value={simDoctorId} onChange={(e) => setSimDoctorId(e.target.value)}>
                <option value="">Загальний прайс</option>
                {(doctors as any[]).map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
              </Select>
              <Select label="Технік (індив. ставка)" value={simTechId} onChange={(e) => setSimTechId(e.target.value)}>
                <option value="">Базова ставка</option>
                {(employees as any[]).map((e) => <option key={e.id} value={e.id}>{e.user.fullName}</option>)}
              </Select>
            </div>
          </div>

          {simResult && (
            <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950">
                  <div className="text-[11px] text-slate-400">Ціна лікарю</div>
                  <div className="font-display font-extrabold text-lg tabular-nums">
                    {formatMoney(simResult.totalDoctorPrice, currency)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30">
                  <div className="text-[11px] text-blue-600 dark:text-blue-400">Зарплата техніку</div>
                  <div className="font-display font-extrabold text-lg tabular-nums text-blue-700 dark:text-blue-300">
                    {formatMoney(simResult.totalTechPay, currency)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30">
                  <div className="text-[11px] text-amber-600 dark:text-amber-400">Матеріали</div>
                  <div className="font-display font-bold text-base tabular-nums text-amber-700 dark:text-amber-300">
                    {formatMoney(simResult.totalMaterialCost, currency)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40">
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400">Чистий прибуток</div>
                  <div className="font-display font-extrabold text-lg tabular-nums text-emerald-700 dark:text-emerald-300">
                    {formatMoney(simResult.labProfit, currency)}
                  </div>
                </div>
              </div>

              {/* Trace of Applied Rules */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Покрокова деталізація формул
                </div>
                {[...(simResult.items?.[0]?.appliedRules || []), ...(simResult.orderLevelRules || [])].length === 0 ? (
                  <div className="text-xs text-slate-400">
                    Застосовано базові ставки прайсу (додаткові правила не спрацювали)
                  </div>
                ) : (
                  [...(simResult.items?.[0]?.appliedRules || []), ...(simResult.orderLevelRules || [])].map(
                    (tr: any, i: number) => (
                      <div
                        key={i}
                        className="flex items-center justify-between text-xs p-2 rounded-lg bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/60 dark:border-violet-900"
                      >
                        <span className="font-medium text-violet-900 dark:text-violet-200">{tr.ruleName}</span>
                        <span className="font-mono-num font-bold text-violet-700 dark:text-violet-300">
                          {tr.before} → {tr.after} ({tr.delta >= 0 ? '+' : ''}
                          {tr.delta})
                        </span>
                      </div>
                    ),
                  )
                )}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Create / Edit Rule Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingRule ? 'Редагувати правило розрахунку' : 'Нове правило / формула'}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>Скасувати</Button>
            <Button onClick={saveRule}>Зберегти правило</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Input label="Назва правила *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Напр.: Цирконій — 500 грн техніку" />
            </div>
            <Input label="Пріоритет порядку" type="number" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} />
          </div>

          <Input label="Опис" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Коли і для чого застосовується правило" />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select label="На що впливає (Область)" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}>
              {Object.entries(SCOPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </Select>
            <Select label="Тип дії" value={form.actionType} onChange={(e) => setForm({ ...form, actionType: e.target.value })}>
              {Object.entries(ACTION_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </Select>
          </div>

          {form.actionType !== 'EXPRESSION' ? (
            <Input
              label={
                form.actionType === 'ADD_PERCENT'
                  ? 'Відсоток (% — напр. 20 для +20% або -10 для знижки)'
                  : form.actionType === 'MULTIPLY'
                    ? 'Коефіцієнт множення (напр. 1.25)'
                    : `Сума (${currency})`
              }
              type="number"
              step="0.01"
              value={form.value}
              onChange={(e) => setForm({ ...form, value: e.target.value })}
            />
          ) : (
            <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold">Формула розрахунку</label>
                <Button size="sm" variant="secondary" onClick={() => validateFormula(form.formulaExpression)}>
                  Перевірити синтаксис
                </Button>
              </div>
              <input
                value={form.formulaExpression}
                onChange={(e) => setForm({ ...form, formulaExpression: e.target.value })}
                className="w-full h-10 px-3 rounded-xl font-mono-num text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
              />
              <div className="flex flex-wrap gap-1.5">
                {FORMULA_VARS.map((v) => (
                  <button
                    type="button"
                    key={v}
                    onClick={() => setForm({ ...form, formulaExpression: `${form.formulaExpression} ${v}`.trim() })}
                    className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono-num text-[11px] hover:border-[var(--accent)] cursor-pointer"
                  >
                    + {v}
                  </button>
                ))}
              </div>
              {exprCheck && (
                <div className={`text-xs flex items-center gap-1.5 ${exprCheck.valid ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {exprCheck.valid ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" /> Формула коректна! Тестовий результат: <strong>{exprCheck.sampleResult}</strong>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-4 h-4" /> {exprCheck.error}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Conditions */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Умови спрацювання (ЕСЛИ — залиште порожнім, щоб діяло для всіх)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select label="Категорія робіт" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                <option value="">Будь-яка категорія</option>
                {(catalog as any[]).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              <Select label="Конкретна робота" value={form.workItemId} onChange={(e) => setForm({ ...form, workItemId: e.target.value })}>
                <option value="">Будь-яка робота</option>
                {allWorks.map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </Select>
              <Select label="Конкретний лікар" value={form.doctorId} onChange={(e) => setForm({ ...form, doctorId: e.target.value })}>
                <option value="">Усі лікарі</option>
                {(doctors as any[]).map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
              </Select>
              <Input
                label="Мінімальна к-сть одиниць / зубів"
                type="number"
                value={form.minQuantity}
                onChange={(e) => setForm({ ...form, minQuantity: e.target.value })}
                placeholder="Напр. 4 (для мостів)"
              />
            </div>
            <Switch
              checked={form.isUrgent}
              onChange={(v) => setForm({ ...form, isUrgent: v })}
              label="Спрацьовує лише для ТЕРМІНОВИХ нарядів"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};
