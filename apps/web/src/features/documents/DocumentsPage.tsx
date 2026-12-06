import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Printer, Download, FileSpreadsheet, FileText, Plus, Save } from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { apiRequest, buildDownloadUrl } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { Badge, Button, Card, Input, Select, Switch, Textarea } from '@/components/ui/Primitives';
import { toast } from 'sonner';

export const DocumentsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { activeLaboratory, can } = useAuthStore();
  const canManageTemplates = can(PERMISSIONS.DOCUMENTS_MANAGE_TEMPLATES);

  const { data: templates = [] } = useQuery({
    queryKey: ['doc-templates'],
    queryFn: () => apiRequest('/documents/templates'),
  });
  const { data: orders = [] } = useQuery({
    queryKey: ['orders', 'recent-print'],
    queryFn: () => apiRequest('/orders?limit=20'),
  });
  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => apiRequest('/employees'),
  });

  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [editingTpl, setEditingTpl] = useState<any | null>(null);
  const [tplCfg, setTplCfg] = useState<any>({
    showLogo: true,
    showLabRequisites: true,
    showToothFormula: true,
    showPricesToDoctor: true,
    showTechPay: false,
    showSignatures: true,
    footerNote: 'Гарантія на ортопедичні конструкції — 12 місяців.',
  });

  const startEdit = (tpl: any) => {
    setEditingTpl(tpl);
    setTplCfg({
      showLogo: true,
      showLabRequisites: true,
      showToothFormula: true,
      showPricesToDoctor: true,
      showTechPay: false,
      showSignatures: true,
      footerNote: '',
      ...(tpl.configJson || {}),
    });
  };

  const saveTemplate = async () => {
    if (!editingTpl) return;
    try {
      await apiRequest(`/documents/templates/${editingTpl.id}`, {
        method: 'PATCH',
        body: { name: editingTpl.name, isDefault: editingTpl.isDefault, config: tplCfg },
      });
      queryClient.invalidateQueries({ queryKey: ['doc-templates'] });
      toast.success('Шаблон друку збережено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const createNewTemplate = async () => {
    try {
      const created = await apiRequest('/documents/templates', {
        method: 'POST',
        body: {
          name: `Власний бланк наряду (${templates.length + 1})`,
          type: 'order_ticket',
          isDefault: false,
          config: tplCfg,
        },
      });
      queryClient.invalidateQueries({ queryKey: ['doc-templates'] });
      startEdit(created);
      toast.success('Новий шаблон створено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display font-extrabold text-2xl tracking-tight text-slate-900 dark:text-white">
          Документи, друк PDF та експорт Excel
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Швидкий друк нарядів, розрахункових листів техніків, фінансових звітів та конструктор власних шаблонів
        </p>
      </div>

      {/* Quick Generation Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm">
            <FileText className="w-4.5 h-4.5 accent-text" /> Друк бланка наряду (PDF)
          </div>
          <Select value={selectedOrderId} onChange={(e) => setSelectedOrderId(e.target.value)}>
            <option value="">— Оберіть наряд —</option>
            {(orders as any[]).map((o) => (
              <option key={o.id} value={o.id}>
                {o.orderNumber} — {o.patientName}
              </option>
            ))}
          </Select>
          <Button
            size="sm"
            className="w-full"
            disabled={!selectedOrderId && !orders[0]?.id}
            onClick={() =>
              window.open(buildDownloadUrl(`/documents/orders/${selectedOrderId || orders[0]?.id}/pdf`), '_blank')
            }
          >
            <Printer className="w-4 h-4" /> Відкрити PDF наряду
          </Button>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Printer className="w-4.5 h-4.5 text-blue-500" /> Розрахунковий лист техніка (PDF)
          </div>
          <Select value={selectedEmpId} onChange={(e) => setSelectedEmpId(e.target.value)}>
            <option value="">— Оберіть співробітника —</option>
            {(employees as any[]).map((e) => (
              <option key={e.id} value={e.id}>
                {e.user.fullName} ({e.role.name})
              </option>
            ))}
          </Select>
          <Button
            size="sm"
            variant="secondary"
            className="w-full"
            disabled={!selectedEmpId && !employees[0]?.id}
            onClick={() =>
              window.open(buildDownloadUrl(`/documents/payslip/${selectedEmpId || employees[0]?.id}/pdf`), '_blank')
            }
          >
            <Printer className="w-4 h-4" /> Сформувати лист PDF
          </Button>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm">
            <FileSpreadsheet className="w-4.5 h-4.5 text-emerald-600" /> Фінансові звіти та Excel
          </div>
          <div className="space-y-2">
            <Button
              size="sm"
              variant="outline"
              className="w-full"
              onClick={() => window.open(buildDownloadUrl('/documents/finance/pdf'), '_blank')}
            >
              <Printer className="w-4 h-4" /> Фінансовий звіт (PDF)
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => window.open(buildDownloadUrl('/documents/orders/excel'), '_blank')}
              >
                <Download className="w-3.5 h-3.5" /> Наряди .xlsx
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => window.open(buildDownloadUrl('/documents/finance/excel'), '_blank')}
              >
                <Download className="w-3.5 h-3.5" /> Фінанси .xlsx
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {/* Print Template Designer */}
      <div className="grid grid-cols-12 gap-5">
        <Card className="col-span-12 lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm">Шаблони документів</h3>
            {canManageTemplates && (
              <Button size="sm" variant="secondary" onClick={createNewTemplate}>
                <Plus className="w-3.5 h-3.5" /> Новий
              </Button>
            )}
          </div>
          <div className="space-y-2">
            {(templates as any[]).map((tpl) => (
              <button
                key={tpl.id}
                onClick={() => startEdit(tpl)}
                className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                  editingTpl?.id === tpl.id
                    ? 'border-[var(--accent)] accent-soft-bg'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-xs">{tpl.name}</span>
                  {tpl.isDefault && <Badge color="#0D9488">Основний</Badge>}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">{tpl.type}</div>
              </button>
            ))}
          </div>
        </Card>

        <Card className="col-span-12 lg:col-span-8 space-y-4">
          {!editingTpl ? (
            <div className="py-12 text-center text-xs text-slate-400">
              Оберіть шаблон ліворуч, щоб налаштувати логотип, відображувані поля, таблиці та підписи
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <Input
                  label="Назва шаблону"
                  value={editingTpl.name}
                  onChange={(e) => setEditingTpl({ ...editingTpl, name: e.target.value })}
                />
                {canManageTemplates && (
                  <Button onClick={saveTemplate} className="mt-5 shrink-0">
                    <Save className="w-4 h-4" /> Зберегти
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <Switch checked={Boolean(tplCfg.showLogo)} onChange={(v) => setTplCfg({ ...tplCfg, showLogo: v })} label="Показувати логотип і назву" />
                <Switch checked={Boolean(tplCfg.showLabRequisites)} onChange={(v) => setTplCfg({ ...tplCfg, showLabRequisites: v })} label="Реквізити і контакти лабораторії" />
                <Switch checked={Boolean(tplCfg.showToothFormula)} onChange={(v) => setTplCfg({ ...tplCfg, showToothFormula: v })} label="Зубна формула (FDI)" />
                <Switch checked={Boolean(tplCfg.showPricesToDoctor)} onChange={(v) => setTplCfg({ ...tplCfg, showPricesToDoctor: v })} label="Ціни та підсумок до сплати" />
                <Switch checked={Boolean(tplCfg.showTechPay)} onChange={(v) => setTplCfg({ ...tplCfg, showTechPay: v })} label="Оплата техніку (внутрішній)" />
                <Switch checked={Boolean(tplCfg.showSignatures)} onChange={(v) => setTplCfg({ ...tplCfg, showSignatures: v })} label="Блок підписів (Здав / Прийняв)" />
              </div>

              <Textarea
                label="Нижній колонтитул / умови гарантії"
                rows={2}
                value={tplCfg.footerNote || ''}
                onChange={(e) => setTplCfg({ ...tplCfg, footerNote: e.target.value })}
              />

              {/* Live A4 Paper Preview */}
              <div className="p-6 rounded-xl bg-white text-slate-900 border border-slate-300 shadow-inner space-y-3 text-xs">
                <div className="flex justify-between items-start border-b border-slate-200 pb-3">
                  <div>
                    {tplCfg.showLogo && <div className="font-display font-extrabold text-base">{activeLaboratory?.name}</div>}
                    {tplCfg.showLabRequisites && <div className="text-[11px] text-slate-500">Контакти та реквізити лабораторії</div>}
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-teal-700 text-sm">НАРЯД № DL-2026-0001</div>
                    <div className="text-[10px] text-slate-500">Попередній перегляд шаблону</div>
                  </div>
                </div>
                {tplCfg.showToothFormula && (
                  <div className="p-2 rounded bg-slate-50 border border-slate-200 text-[11px]">
                    <strong>Зубна формула:</strong> 14 [опорний], 15 [проміжний], 16 [опорний]
                  </div>
                )}
                <div className="border border-slate-200 rounded p-2 flex justify-between font-medium">
                  <span>Металокерамічна коронка × 3</span>
                  {tplCfg.showPricesToDoctor && <span>3 000.00 UAH</span>}
                </div>
                {tplCfg.footerNote && <div className="text-[10px] text-slate-500">{tplCfg.footerNote}</div>}
                {tplCfg.showSignatures && (
                  <div className="flex justify-between pt-4 text-[11px] text-slate-600">
                    <span>Здав (лабораторія): _______________</span>
                    <span>Прийняв (лікар): _______________</span>
                  </div>
                )}
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
};
