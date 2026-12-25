import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Sparkles, Calculator, FileCode2 } from 'lucide-react';
import { PERMISSIONS, VITA_SHADES } from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { formatMoney, toInputDate } from '@/lib/format';
import { Badge, Button, Input, Modal, Select, Textarea } from '@/components/ui/Primitives';
import { DentalChart, type ToothAnnotation } from '@/features/tooth-chart/DentalChart';
import { toast } from 'sonner';
import { useCustomShades } from '@/lib/shades';

interface DraftOrderItem {
  key: string;
  workItemId: string;
  quantity: number;
  toothCodes: string[];
  manualDoctorPrice: string;
  manualTechPay: string;
  notes: string;
}

export const OrderFormModal: React.FC<{
  open: boolean;
  onClose: () => void;
  editingOrder?: any | null;
  onSaved?: (order: any) => void;
}> = ({ open, onClose, editingOrder, onSaved }) => {
  const queryClient = useQueryClient();
  const { activeLaboratory, can, activeMembership } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';
  const canOverridePrice = can(PERMISSIONS.ORDERS_OVERRIDE_PRICE);
  const canSeeFin = can(PERMISSIONS.ORDERS_VIEW_FINANCIALS);

  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors'],
    queryFn: () => apiRequest('/doctors'),
    enabled: open,
  });
  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => apiRequest('/employees'),
    enabled: open && activeMembership?.roleCode !== 'DOCTOR',
  });
  const { data: catalog = [] } = useQuery({
    queryKey: ['catalog'],
    queryFn: () => apiRequest('/catalog'),
    enabled: open,
  });
  const { data: statuses = [] } = useQuery({
    queryKey: ['statuses'],
    queryFn: () => apiRequest('/orders/statuses'),
    enabled: open,
  });
  const { data: templates = [] } = useQuery({
    queryKey: ['order-templates'],
    queryFn: () => apiRequest('/orders/templates'),
    enabled: open,
  });

  const allWorks = useMemo(
    () =>
      (catalog as any[]).flatMap((c) =>
        (c.workItems || []).map((w: any) => ({ ...w, categoryName: c.name, categoryColor: c.color })),
      ),
    [catalog],
  );
  const workMap = useMemo(() => new Map(allWorks.map((w: any) => [w.id, w])), [allWorks]);

  const [doctorId, setDoctorId] = useState('');
  const [patientName, setPatientName] = useState('');
  const [toothShade, setToothShade] = useState('A2');
  const customShades = useCustomShades();
  const [technicianId, setTechnicianId] = useState('');
  const [statusId, setStatusId] = useState('');
  const [priority, setPriority] = useState<'low' | 'normal' | 'high' | 'urgent'>('normal');
  const [dueDate, setDueDate] = useState(toInputDate(new Date(Date.now() + 5 * 86400000)));
  const [comment, setComment] = useState('');
  const [selectedTeeth, setSelectedTeeth] = useState<string[]>([]);
  const [annotations, setAnnotations] = useState<ToothAnnotation[]>([]);
  const [items, setItems] = useState<DraftOrderItem[]>([]);
  const [pickWorkId, setPickWorkId] = useState('');
  const [pricingPreview, setPricingPreview] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingOrder) {
      setDoctorId(editingOrder.doctorId || '');
      setPatientName(editingOrder.patientName || '');
      setToothShade(editingOrder.toothShade || 'A2');
      setTechnicianId(editingOrder.technicianId || '');
      setStatusId(editingOrder.statusId || '');
      setPriority(editingOrder.priority || 'normal');
      setDueDate(toInputDate(editingOrder.dueDate));
      setComment(editingOrder.comment || '');
      setAnnotations(
        (editingOrder.teeth || []).map((t: any) => ({
          toothCode: t.toothCode,
          dentition: t.dentition || 'permanent',
          state: t.state || 'present',
          colorHex: t.colorHex,
          comment: t.comment,
        })),
      );
      setSelectedTeeth([]);
      setItems(
        (editingOrder.items || []).map((it: any, idx: number) => ({
          key: `${it.id || idx}`,
          workItemId: it.workItemId || '',
          quantity: Number(it.quantity) || 1,
          toothCodes: Array.isArray(it.toothCodes) ? it.toothCodes : [],
          manualDoctorPrice: it.isManualPrice && it.unitDoctorPrice != null ? String(it.unitDoctorPrice) : '',
          manualTechPay: '',
          notes: it.notes || '',
        })),
      );
    } else {
      setDoctorId(doctors[0]?.id || '');
      setPatientName('');
      setToothShade('A2');
      setTechnicianId('');
      setStatusId(statuses.find((s: any) => s.isInitial)?.id || statuses[0]?.id || '');
      setPriority('normal');
      setDueDate(toInputDate(new Date(Date.now() + 5 * 86400000)));
      setComment('');
      setSelectedTeeth([]);
      setAnnotations([]);
      setItems([]);
      setPricingPreview(null);
    }
  }, [open, editingOrder, doctors.length, statuses.length]);

  // Live server Formula Engine calculation preview whenever works/doctor/tech/priority change
  useEffect(() => {
    if (!open || items.length === 0) {
      setPricingPreview(null);
      return;
    }
    const valid = items.filter((i) => i.workItemId);
    if (valid.length === 0) return;

    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest('/formulas/simulate', {
          method: 'POST',
          body: {
            doctorId: doctorId || null,
            technicianId: technicianId || null,
            priority,
            items: valid.map((it) => ({
              workItemId: it.workItemId,
              quantity: Number(it.quantity) || 1,
              teethCount: it.toothCodes.length || Number(it.quantity) || 1,
              manualDoctorPrice: it.manualDoctorPrice !== '' ? Number(it.manualDoctorPrice) : null,
              manualTechPay: it.manualTechPay !== '' ? Number(it.manualTechPay) : null,
            })),
          },
        });
        setPricingPreview(res);
      } catch {}
    }, 150);

    return () => clearTimeout(timer);
  }, [open, items, doctorId, technicianId, priority]);

  const workColorByTooth = useMemo(() => {
    const map: Record<string, string> = {};
    for (const it of items) {
      const w = workMap.get(it.workItemId);
      const col = w?.defaultColor || w?.categoryColor || '#0D9488';
      for (const tc of it.toothCodes) map[tc] = col;
    }
    return map;
  }, [items, workMap]);

  const addSelectedWork = () => {
    const wid = pickWorkId || allWorks[0]?.id;
    if (!wid) return;
    const assignedTeeth = [...selectedTeeth];
    const qty = assignedTeeth.length > 0 ? assignedTeeth.length : 1;
    setItems((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${Math.random()}`,
        workItemId: wid,
        quantity: qty,
        toothCodes: assignedTeeth,
        manualDoctorPrice: '',
        manualTechPay: '',
        notes: '',
      },
    ]);
    // Ensure teeth are added to annotations
    if (assignedTeeth.length > 0) {
      const w = workMap.get(wid);
      setAnnotations((prev) => {
        const m = new Map(prev.map((a) => [a.toothCode, a]));
        for (const tc of assignedTeeth) {
          if (!m.has(tc)) {
            m.set(tc, {
              toothCode: tc,
              dentition: Number(tc) >= 50 ? 'primary' : 'permanent',
              state: 'present',
              colorHex: w?.defaultColor || '#0D9488',
            });
          }
        }
        return Array.from(m.values());
      });
      setSelectedTeeth([]);
    }
  };

  const applyTemplate = (tplId: string) => {
    const tpl = (templates as any[]).find((t) => t.id === tplId);
    if (!tpl) return;
    setPriority(tpl.defaultPriority || 'normal');
    setDueDate(toInputDate(new Date(Date.now() + (tpl.defaultDueDays || 5) * 86400000)));
    if (tpl.notes) setComment(tpl.notes);
    const tplItems: any[] = Array.isArray(tpl.itemsJson) ? tpl.itemsJson : [];
    setItems(
      tplItems.map((it, i) => ({
        key: `tpl-${i}-${Date.now()}`,
        workItemId: it.workItemId,
        quantity: Number(it.quantity) || 1,
        toothCodes: Array.isArray(it.toothCodes) ? it.toothCodes : [],
        manualDoctorPrice: '',
        manualTechPay: '',
        notes: '',
      })),
    );
    const tplTeeth: string[] = Array.isArray(tpl.teethJson) ? tpl.teethJson : [];
    setAnnotations(
      tplTeeth.map((tc) => ({
        toothCode: tc,
        dentition: 'permanent',
        state: 'present',
        colorHex: '#0D9488',
      })),
    );
    toast.success(`Шаблон «${tpl.name}» застосовано`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientName.trim()) {
      toast.error('Введіть ПІБ пацієнта');
      return;
    }
    if (!doctorId && activeMembership?.roleCode !== 'DOCTOR') {
      toast.error('Оберіть лікаря');
      return;
    }
    if (items.length === 0) {
      toast.error('Додайте хоча б одну роботу до наряду');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        doctorId,
        patientName: patientName.trim(),
        toothShade,
        technicianId: technicianId || null,
        statusId: statusId || undefined,
        priority,
        dueDate: new Date(dueDate).toISOString(),
        comment,
        version: editingOrder?.version,
        teeth: annotations,
        items: items.map((it) => ({
          workItemId: it.workItemId,
          quantity: Number(it.quantity) || 1,
          toothCodes: it.toothCodes,
          manualDoctorPrice: it.manualDoctorPrice !== '' ? Number(it.manualDoctorPrice) : null,
          manualTechPay: it.manualTechPay !== '' ? Number(it.manualTechPay) : null,
          notes: it.notes,
        })),
      };

      const saved = editingOrder
        ? await apiRequest(`/orders/${editingOrder.id}`, { method: 'PATCH', body: payload })
        : await apiRequest('/orders', { method: 'POST', body: payload });

      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(editingOrder ? 'Наряд оновлено' : `Наряд ${saved.orderNumber || ''} створено!`);
      onSaved?.(saved);
      onClose();
    } catch (err: any) {
      toast.error(err.message || 'Помилка збереження наряду');
    } finally {
      setSaving(false);
    }
  };

  const technicians = (employees as any[]).filter(
    (e) => e.role?.code === 'TECHNICIAN' || e.role?.code === 'OWNER' || e.role?.code === 'ADMIN',
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingOrder ? `Редагування наряду ${editingOrder.orderNumber}` : 'Новий зуботехнічний наряд'}
      subtitle="Оберіть зуби на формулі та призначте види робіт — вартість, ЗП техніку та прибуток розраховуються автоматично"
      size="full"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Скасувати
          </Button>
          <Button onClick={handleSubmit} disabled={saving}>
            {saving ? 'Збереження...' : editingOrder ? 'Зберегти зміни' : 'Створити наряд'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Template quick apply */}
        {!editingOrder && templates.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-900">
            <FileCode2 className="w-4 h-4 text-teal-600 shrink-0" />
            <span className="text-xs font-semibold text-teal-800 dark:text-teal-300">
              Швидкий шаблон наряду:
            </span>
            {(templates as any[]).map((tpl) => (
              <button
                type="button"
                key={tpl.id}
                onClick={() => applyTemplate(tpl.id)}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 text-xs font-medium hover:border-teal-500 cursor-pointer"
              >
                {tpl.name}
              </button>
            ))}
          </div>
        )}

        {/* Top Order Info Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <Select label="Лікар / Клініка *" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
            <option value="">— Оберіть лікаря —</option>
            {(doctors as any[]).map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName} {d.clinicName ? `(${d.clinicName})` : ''}
              </option>
            ))}
          </Select>

          <Input
            label="ПІБ пацієнта *"
            value={patientName}
            onChange={(e) => setPatientName(e.target.value)}
            placeholder="Петренко Іван Васильович"
            required
          />

          <Select label="Відповідальний технік" value={technicianId} onChange={(e) => setTechnicianId(e.target.value)}>
            <option value="">Не призначено</option>
            {technicians.map((e: any) => (
              <option key={e.id} value={e.id}>
                {e.user.fullName} ({e.position || e.role.name})
              </option>
            ))}
          </Select>

          <Input
            label="Планова дата здачі *"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            required
          />

          <Select label="Статус наряду" value={statusId} onChange={(e) => setStatusId(e.target.value)}>
            {(statuses as any[]).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>

          <Select
            label="Пріоритет"
            value={priority}
            onChange={(e) => setPriority(e.target.value as any)}
          >
            <option value="low">Низький</option>
            <option value="normal">Звичайний</option>
            <option value="high">Високий</option>
            <option value="urgent">⚡ Терміновий (+формула націнки)</option>
          </Select>

          <Select label="Відтінок зубів (VITA)" value={toothShade} onChange={(e) => setToothShade(e.target.value)}>
            <option value="">Не вказано</option>
            {VITA_SHADES.map((sh) => (
              <option key={sh} value={sh}>
                {sh}
              </option>
            ))}
            {customShades
              .filter((c) => !(VITA_SHADES as readonly string[]).includes(c.name))
              .map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name} (свій)
                </option>
              ))}
            {toothShade &&
              !(VITA_SHADES as readonly string[]).includes(toothShade) &&
              !customShades.some((c) => c.name === toothShade) && <option value={toothShade}>{toothShade}</option>}
          </Select>

          <Input
            label="Коментар / побажання"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Особливості оклюзії, фотопротокол..."
          />
        </div>

        {/* Interactive Dental Chart */}
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
            1. Інтерактивна зубна формула — оберіть зуби та призначте роботу
          </div>
          <DentalChart
            selectedTeeth={selectedTeeth}
            onSelectionChange={setSelectedTeeth}
            annotations={annotations}
            onAnnotationsChange={setAnnotations}
            workColorByTooth={workColorByTooth}
          />
        </div>

        {/* Assign Work Item Bar */}
        <div className="flex flex-wrap items-end gap-2.5 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <div className="flex-1 min-w-[260px]">
            <Select
              label="2. Обрати роботу з каталогу для виділених зубів (або додати без прив’язки)"
              value={pickWorkId}
              onChange={(e) => setPickWorkId(e.target.value)}
            >
              <option value="">— Оберіть вид роботи —</option>
              {(catalog as any[]).map((cat) => (
                <optgroup key={cat.id} label={cat.name}>
                  {(cat.workItems || []).map((w: any) => (
                    <option key={w.id} value={w.id}>
                      [{w.code || '—'}] {w.name} — {w.doctorPrice} {currency}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </div>
          <Button type="button" onClick={addSelectedWork}>
            <Plus className="w-4 h-4" />
            {selectedTeeth.length > 0
              ? `Призначити на ${selectedTeeth.length} зуб(ів)`
              : 'Додати роботу'}
          </Button>
        </div>

        {/* Order Works Items Table */}
        {items.length > 0 && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500">
                  <tr>
                    <th className="p-3 text-left">Робота</th>
                    <th className="p-3 text-left">Зуби</th>
                    <th className="p-3 text-right w-24">К-сть</th>
                    {canOverridePrice && <th className="p-3 text-right w-32">Ручна ціна лік.</th>}
                    {canSeeFin && <th className="p-3 text-right">Сума лік.</th>}
                    {canSeeFin && <th className="p-3 text-right">Техніку</th>}
                    <th className="p-3 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {items.map((it, idx) => {
                    const work = workMap.get(it.workItemId);
                    const calc = pricingPreview?.items?.[idx];
                    return (
                      <tr key={it.key} className="bg-white dark:bg-slate-900">
                        <td className="p-3">
                          <div className="font-medium text-slate-900 dark:text-white">
                            {work?.name || 'Робота'}
                          </div>
                          {calc?.appliedRules?.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {calc.appliedRules.map((r: any, ri: number) => (
                                <Badge key={ri} color="#7C3AED" className="text-[10px]">
                                  <Sparkles className="w-2.5 h-2.5" /> {r.ruleName} ({r.delta >= 0 ? '+' : ''}
                                  {r.delta})
                                </Badge>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="p-3 font-mono-num text-xs text-slate-500">
                          {it.toothCodes.length > 0 ? it.toothCodes.join(', ') : '—'}
                        </td>
                        <td className="p-3 text-right">
                          <input
                            type="number"
                            min={0.5}
                            step={0.5}
                            value={it.quantity}
                            onChange={(e) =>
                              setItems((arr) =>
                                arr.map((x) =>
                                  x.key === it.key ? { ...x, quantity: Number(e.target.value) || 1 } : x,
                                ),
                              )
                            }
                            className="w-18 h-8 px-2 text-right rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent tabular-nums"
                          />
                        </td>
                        {canOverridePrice && (
                          <td className="p-3 text-right">
                            <input
                              type="number"
                              placeholder={String(calc?.unitDoctorPrice ?? work?.doctorPrice ?? '')}
                              value={it.manualDoctorPrice}
                              onChange={(e) =>
                                setItems((arr) =>
                                  arr.map((x) =>
                                    x.key === it.key ? { ...x, manualDoctorPrice: e.target.value } : x,
                                  ),
                                )
                              }
                              className="w-24 h-8 px-2 text-right rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent tabular-nums text-xs"
                            />
                          </td>
                        )}
                        {canSeeFin && (
                          <td className="p-3 text-right font-semibold tabular-nums">
                            {formatMoney(calc?.lineDoctorTotal ?? 0, currency)}
                          </td>
                        )}
                        {canSeeFin && (
                          <td className="p-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                            {formatMoney(calc?.lineTechTotal ?? 0, currency)}
                          </td>
                        )}
                        <td className="p-3 text-right">
                          <button
                            type="button"
                            onClick={() => setItems((arr) => arr.filter((x) => x.key !== it.key))}
                            className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Live Financial Breakdown Footer */}
            {pricingPreview && (
              <div className="p-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 space-y-2">
                {pricingPreview.orderLevelRules?.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pb-1">
                    <Calculator className="w-3.5 h-3.5 text-violet-500" />
                    <span className="text-xs font-semibold text-slate-500">Застосовані правила формул:</span>
                    {pricingPreview.orderLevelRules.map((r: any, i: number) => (
                      <Badge key={i} color="#7C3AED">
                        {r.ruleName}: {r.delta >= 0 ? '+' : ''}
                        {formatMoney(r.delta, currency)}
                      </Badge>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-right">
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500">Разом лікарю</div>
                    <div className="font-display font-extrabold text-lg tabular-nums text-slate-900 dark:text-white">
                      {formatMoney(pricingPreview.totalDoctorPrice, currency)}
                    </div>
                  </div>
                  {canSeeFin && (
                    <>
                      <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] text-slate-500">Оплата техніку</div>
                        <div className="font-display font-bold text-lg tabular-nums text-blue-600 dark:text-blue-400">
                          {formatMoney(pricingPreview.totalTechPay, currency)}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] text-slate-500">Собівартість мат.</div>
                        <div className="font-display font-bold text-lg tabular-nums text-amber-600 dark:text-amber-400">
                          {formatMoney(pricingPreview.totalMaterialCost, currency)}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900">
                        <div className="text-[11px] text-emerald-700 dark:text-emerald-400">Прибуток лабораторії</div>
                        <div className="font-display font-extrabold text-lg tabular-nums text-emerald-700 dark:text-emerald-300">
                          {formatMoney(pricingPreview.labProfit, currency)}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
};
