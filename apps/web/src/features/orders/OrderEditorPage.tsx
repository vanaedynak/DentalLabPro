import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft,
  ArrowRight,
  Plus,
  Trash2,
  Sparkles,
  Zap,
  Check,
  FileCode2,
  Calculator,
  Calendar,
} from 'lucide-react';
import { PERMISSIONS, VITA_SHADE_COLORS, formatToothRanges } from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn, formatMoney, toInputDate } from '@/lib/format';
import {
  Badge,
  Button,
  CollapsibleSection,
  GroupedSection,
  IconCircleButton,
  Input,
  SearchableSelect,
  SegmentedControl,
  Select,
  Textarea,
} from '@/components/ui/Primitives';
import {
  CompactToothGrid,
  DentalChart,
  VitaShadePicker,
  type ToothAnnotation,
} from '@/features/tooth-chart/DentalChart';
import { ToothWorkAssignPanel } from '@/features/tooth-chart/ToothWorkAssignPanel';
import { PhotoManager, type MediaItem } from '@/components/ui/PhotoManager';
import { PatientFormModal } from '@/components/forms/PatientFormModal';
import { DoctorFormModal } from '@/components/forms/DoctorFormModal';
import { EmployeeFormModal } from '@/components/forms/EmployeeFormModal';
import { toast } from 'sonner';

interface DraftOrderItem {
  key: string;
  workItemId: string;
  quantity: number;
  toothCodes: string[];
  manualDoctorPrice: string;
  manualTechPay: string;
  notes: string;
}

export const OrderEditorPage: React.FC = () => {
  const { id: editingId } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { activeLaboratory, can, activeMembership, preferences } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';
  const canOverridePrice = can(PERMISSIONS.ORDERS_OVERRIDE_PRICE);
  const canSeeFin = can(PERMISSIONS.ORDERS_VIEW_FINANCIALS);
  const isEditing = Boolean(editingId);
  const hiddenBlocks = new Set(preferences.hiddenBlocks || []);

  // Section anchors for quick mobile jump tabs (everything stays on ONE single page!)
  const formulaRef = useRef<HTMLDivElement>(null);
  const detailsRef = useRef<HTMLDivElement>(null);
  const worksRef = useRef<HTMLDivElement>(null);
  const [activeAnchor, setActiveAnchor] = useState<'formula' | 'details' | 'works'>('formula');

  const { data: editingOrder } = useQuery({
    queryKey: ['order', editingId],
    queryFn: () => apiRequest(`/orders/${editingId}`),
    enabled: isEditing,
  });

  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors'],
    queryFn: () => apiRequest('/doctors'),
  });

  const { data: patients = [] } = useQuery({
    queryKey: ['patients'],
    queryFn: () => apiRequest('/patients'),
  });

  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => apiRequest('/employees'),
  });

  const { data: catalog = [] } = useQuery({
    queryKey: ['catalog'],
    queryFn: () => apiRequest('/catalog'),
  });

  const { data: statuses = [] } = useQuery({
    queryKey: ['statuses'],
    queryFn: () => apiRequest('/orders/statuses'),
  });

  const { data: templates = [] } = useQuery({
    queryKey: ['order-templates'],
    queryFn: () => apiRequest('/orders/templates'),
  });

  const allWorks = useMemo(
    () =>
      (catalog as any[]).flatMap((c) =>
        (c.workItems || []).map((w: any) => ({
          ...w,
          categoryName: c.name,
          categoryColor: c.color,
        })),
      ),
    [catalog],
  );
  const workMap = useMemo(() => new Map(allWorks.map((w: any) => [w.id, w])), [allWorks]);

  // Core order fields
  const [doctorId, setDoctorId] = useState(searchParams.get('doctorId') || '');
  const [patientId, setPatientId] = useState(searchParams.get('patientId') || '');
  const [patientName, setPatientName] = useState('');
  const [patientAge, setPatientAge] = useState('');
  const [toothShade, setToothShade] = useState('A2');
  const [technicianId, setTechnicianId] = useState('');
  const [statusId, setStatusId] = useState('');
  const [priority, setPriority] = useState<'low' | 'normal' | 'high' | 'urgent'>('normal');
  const [dueDate, setDueDate] = useState(toInputDate(new Date(Date.now() + 5 * 86400000)));
  const [comment, setComment] = useState('');

  // Dental chart & items
  const [selectedTeeth, setSelectedTeeth] = useState<string[]>([]);
  const [annotations, setAnnotations] = useState<ToothAnnotation[]>([]);
  const [items, setItems] = useState<DraftOrderItem[]>([]);
  const [addFreeWorkId, setAddFreeWorkId] = useState('');
  const [showFreeWorkPicker, setShowFreeWorkPicker] = useState(false);

  // Photos (live for edit, draft for new order -> uploaded automatically on save!)
  const [draftPhotos, setDraftPhotos] = useState<MediaItem[]>([]);

  // Inline quick-create modals (never leave the order page!)
  const [patientModal, setPatientModal] = useState<{ open: boolean; initialName: string }>({
    open: false,
    initialName: '',
  });
  const [doctorModal, setDoctorModal] = useState<{ open: boolean; initialName: string }>({
    open: false,
    initialName: '',
  });
  const [employeeModal, setEmployeeModal] = useState<{ open: boolean; initialName: string }>({
    open: false,
    initialName: '',
  });

  const [pricingPreview, setPricingPreview] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [initialized, setInitialized] = useState(false);

  // Hydrate form when editing or from query params
  useEffect(() => {
    if (isEditing && editingOrder) {
      setDoctorId(editingOrder.doctorId || '');
      setPatientId(editingOrder.patientId || '');
      setPatientName(editingOrder.patientName || '');
      setPatientAge(editingOrder.patientAge != null ? String(editingOrder.patientAge) : '');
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
      setItems(
        (editingOrder.items || []).map((it: any, idx: number) => ({
          key: `${it.id || idx}`,
          workItemId: it.workItemId || '',
          quantity: Number(it.quantity) || 1,
          toothCodes: Array.isArray(it.toothCodes) ? it.toothCodes : [],
          manualDoctorPrice:
            it.isManualPrice && it.unitDoctorPrice != null ? String(it.unitDoctorPrice) : '',
          manualTechPay: '',
          notes: it.notes || '',
        })),
      );
      setInitialized(true);
    } else if (!isEditing && !initialized) {
      if (statuses.length > 0 && !statusId) {
        setStatusId(statuses.find((s: any) => s.isInitial)?.id || statuses[0]?.id || '');
      }
      const qPatId = searchParams.get('patientId');
      if (qPatId && patients.length > 0) {
        const found = (patients as any[]).find((p) => p.id === qPatId);
        if (found) {
          setPatientId(found.id);
          setPatientName(found.fullName);
          if (found.age != null) setPatientAge(String(found.age));
          if (found.defaultShade) setToothShade(found.defaultShade);
          if (found.doctorId && !doctorId) setDoctorId(found.doctorId);
        }
      }
      if (!doctorId && doctors.length > 0) {
        setDoctorId(searchParams.get('doctorId') || doctors[0]?.id || '');
      }
      if (doctors.length > 0 && statuses.length > 0) {
        setInitialized(true);
      }
    }
  }, [isEditing, editingOrder, doctors.length, statuses.length, patients.length, initialized]);

  // Live Formula Engine pricing preview
  useEffect(() => {
    const valid = items.filter((i) => i.workItemId);
    if (valid.length === 0) {
      setPricingPreview(null);
      return;
    }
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
    }, 140);
    return () => clearTimeout(timer);
  }, [items, doctorId, technicianId, priority]);

  const { workColorByTooth, workLabelByTooth } = useMemo(() => {
    const colorMap: Record<string, string> = {};
    const labelMap: Record<string, string> = {};
    for (const it of items) {
      const w = workMap.get(it.workItemId);
      const col = w?.defaultColor || w?.categoryColor || '#3B82F6';
      for (const tc of it.toothCodes) {
        colorMap[tc] = col;
        labelMap[tc] = w?.name || 'Робота';
      }
    }
    return { workColorByTooth: colorMap, workLabelByTooth: labelMap };
  }, [items, workMap]);

  const handleAssignFromToothPanel = ({
    workItemId,
    shade,
    note,
  }: {
    workItemId: string;
    shade: string;
    note: string;
  }) => {
    const assignedTeeth = [...selectedTeeth];
    if (assignedTeeth.length === 0) return;
    if (shade) setToothShade(shade);
    const w = workMap.get(workItemId);

    setItems((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${Math.random()}`,
        workItemId,
        quantity: assignedTeeth.length,
        toothCodes: assignedTeeth,
        manualDoctorPrice: '',
        manualTechPay: '',
        notes: note,
      },
    ]);

    setAnnotations((prev) => {
      const m = new Map(prev.map((a) => [a.toothCode, a]));
      for (const tc of assignedTeeth) {
        const ex = m.get(tc);
        m.set(tc, {
          toothCode: tc,
          dentition: Number(tc) >= 50 ? 'primary' : 'permanent',
          state: ex?.state || 'present',
          colorHex: w?.defaultColor || w?.categoryColor || '#3B82F6',
          comment: note || ex?.comment || undefined,
        });
      }
      return Array.from(m.values());
    });

    setSelectedTeeth([]);
    toast.success(`Призначено: ${w?.name || 'Робота'} (${formatToothRanges(assignedTeeth)})`);
  };

  const addWorkWithoutTeeth = () => {
    const wid = addFreeWorkId || allWorks[0]?.id;
    if (!wid) return;
    setItems((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${Math.random()}`,
        workItemId: wid,
        quantity: 1,
        toothCodes: [],
        manualDoctorPrice: '',
        manualTechPay: '',
        notes: '',
      },
    ]);
    setAddFreeWorkId('');
    setShowFreeWorkPicker(false);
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
        colorHex: '#3B82F6',
      })),
    );
    toast.success(`Шаблон «${tpl.name}» застосовано`);
  };

  // Photo handlers (live when editing existing order, draft queue when creating new order)
  const existingOrderPhotos: MediaItem[] = useMemo(
    () =>
      (editingOrder?.attachments || []).filter(
        (a: any) => !a.category || a.category === 'order',
      ),
    [editingOrder],
  );

  const handleAddPhotos = async (files: File[]) => {
    if (isEditing && editingId) {
      for (const f of files) {
        const fd = new FormData();
        fd.append('file', f);
        fd.append('category', 'order');
        await apiRequest(`/orders/${editingId}/attachments`, {
          method: 'POST',
          body: fd,
          isFormData: true,
        });
      }
      queryClient.invalidateQueries({ queryKey: ['order', editingId] });
      toast.success(`Додано файлів: ${files.length}`);
    } else {
      const next: MediaItem[] = files.map((f) => ({
        id: `draft-${Date.now()}-${Math.random()}`,
        fileName: f.name,
        storagePath: URL.createObjectURL(f),
        mimeType: f.type,
        kind: f.name.toLowerCase().endsWith('.stl') ? 'stl' : f.type.startsWith('image/') ? 'photo' : 'document',
        file: f,
      }));
      setDraftPhotos((prev) => [...next, ...prev]);
    }
  };

  const handleReplacePhoto = async (item: MediaItem, newFile: File) => {
    if (item.file) {
      setDraftPhotos((prev) =>
        prev.map((x) =>
          x.id === item.id
            ? { ...x, fileName: newFile.name, storagePath: URL.createObjectURL(newFile), file: newFile }
            : x,
        ),
      );
      return;
    }
    if (editingId) {
      const fd = new FormData();
      fd.append('file', newFile);
      await apiRequest(`/orders/${editingId}/attachments/${item.id}`, {
        method: 'PATCH',
        body: fd,
        isFormData: true,
      });
      queryClient.invalidateQueries({ queryKey: ['order', editingId] });
    }
  };

  const handleDeletePhoto = async (item: MediaItem) => {
    if (item.file) {
      setDraftPhotos((prev) => prev.filter((x) => x.id !== item.id));
      return;
    }
    if (editingId) {
      await apiRequest(`/orders/${editingId}/attachments/${item.id}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['order', editingId] });
      toast.success('Файл видалено');
    }
  };

  const handleSelectPatient = (id: string) => {
    setPatientId(id);
    const p = (patients as any[]).find((x) => x.id === id);
    if (p) {
      setPatientName(p.fullName);
      if (p.age != null) setPatientAge(String(p.age));
      if (p.defaultShade) setToothShade(p.defaultShade);
      if (p.doctorId && !doctorId) setDoctorId(p.doctorId);
    }
  };

  const handleSubmit = async () => {
    const resolvedName = patientName.trim();
    if (!resolvedName) {
      toast.error('Оберіть або вкажіть пацієнта');
      detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!doctorId && activeMembership?.roleCode !== 'DOCTOR') {
      toast.error('Оберіть лікаря');
      detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (items.length === 0) {
      toast.error('Оберіть зуби на формулі та призначте хоча б одну роботу');
      formulaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        doctorId,
        patientId: patientId || null,
        patientName: resolvedName,
        patientAge: patientAge !== '' ? Number(patientAge) : null,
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

      const saved = isEditing
        ? await apiRequest(`/orders/${editingId}`, { method: 'PATCH', body: payload })
        : await apiRequest('/orders', { method: 'POST', body: payload });

      // Upload draft photos right after creating new order!
      if (!isEditing && draftPhotos.length > 0 && saved?.id) {
        for (const dp of draftPhotos) {
          if (!dp.file) continue;
          const fd = new FormData();
          fd.append('file', dp.file);
          fd.append('category', 'order');
          await apiRequest(`/orders/${saved.id}/attachments`, {
            method: 'POST',
            body: fd,
            isFormData: true,
          }).catch(() => {});
        }
      }

      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      if (isEditing) {
        toast.success(`Наряд ${saved.orderNumber || ''} оновлено`);
        navigate(`/orders?open=${saved.id}`);
      } else {
        // Trigger DentBridge floating confirmation banner on Orders page (like Screenshot #2!)
        const q = new URLSearchParams({
          createdId: saved.id || '',
          createdNum: saved.orderNumber || '',
          createdPatient: saved.patientName || resolvedName,
        });
        navigate(`/orders?${q.toString()}`);
      }
    } catch (err: any) {
      toast.error(err.message || 'Помилка збереження наряду');
    } finally {
      setSaving(false);
    }
  };

  const technicians = useMemo(
    () =>
      (employees as any[]).filter(
        (e) => e.role?.code === 'TECHNICIAN' || e.role?.code === 'OWNER' || e.role?.code === 'ADMIN',
      ),
    [employees],
  );

  const totalUnits = useMemo(
    () => items.reduce((s, it) => s + (Number(it.quantity) || 0), 0),
    [items],
  );

  const summaryLegend = useMemo(
    () =>
      items.map((it) => {
        const w = workMap.get(it.workItemId);
        return {
          title: w?.name || 'Робота',
          color: w?.defaultColor || w?.categoryColor || '#3B82F6',
          toothCodes: it.toothCodes,
          shade: toothShade,
        };
      }),
    [items, workMap, toothShade],
  );

  const scrollToSection = (sec: 'formula' | 'details' | 'works') => {
    setActiveAnchor(sec);
    const refMap = { formula: formulaRef, details: detailsRef, works: worksRef };
    refMap[sec].current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const setQuickDueDays = (days: number) => {
    setDueDate(toInputDate(new Date(Date.now() + days * 86400000)));
  };

  return (
    <div className="space-y-4 pb-24">
      {/* DentBridge Clean Top Bar (inspired by Screenshots #1 & #4) */}
      <div className="sticky top-0 lg:top-15.5 z-20 -mx-3 px-3 py-2.5 sm:mx-0 sm:px-0 backdrop-blur-xl flex flex-col gap-2.5" style={{ backgroundColor: 'color-mix(in srgb, var(--app-bg) 88%, transparent)' }}>
        <div className="flex items-center justify-between gap-3">
          <IconCircleButton onClick={() => navigate('/orders')} title="Назад до нарядів">
            <ChevronLeft className="w-5 h-5" />
          </IconCircleButton>

          <div className="text-center min-w-0 flex-1">
            <h1 className="font-display font-extrabold text-base sm:text-xl tracking-tight text-slate-900 dark:text-white truncate">
              {isEditing ? `Наряд ${editingOrder?.orderNumber || ''}` : 'Новий наряд'}
            </h1>
            <p className="hidden sm:block text-xs text-slate-500">
              Все на одній сторінці: оберіть зуби, заповніть деталі та збережіть
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              pill
              size="md"
              onClick={handleSubmit}
              disabled={saving}
              className="hidden sm:inline-flex"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'Збереження...' : isEditing ? 'Зберегти зміни' : 'Зберегти наряд'}</span>
            </Button>
            <IconCircleButton
              active
              onClick={handleSubmit}
              disabled={saving}
              title="Зберегти наряд"
              className="sm:hidden"
            >
              <ArrowRight className="w-5 h-5" />
            </IconCircleButton>
          </div>
        </div>

        {/* Mobile Quick Jump Segmented Bar (all sections remain on ONE single page — smooth scroll!) */}
        <div className="lg:hidden">
          <SegmentedControl
            className="w-full"
            value={activeAnchor}
            onChange={(v) => scrollToSection(v as any)}
            options={[
              { id: 'formula', label: 'Формула' },
              { id: 'details', label: 'Деталі' },
              { id: 'works', label: 'Роботи та фото', count: items.length || undefined },
            ]}
          />
        </div>
      </div>

      {/* Quick Templates Strip (only for new orders when templates exist & not hidden) */}
      {!isEditing && templates.length > 0 && !hiddenBlocks.has('order_templates') && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 shrink-0 pl-1">
            <FileCode2 className="w-3.5 h-3.5" /> Шаблони:
          </span>
          {(templates as any[]).map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => applyTemplate(tpl.id)}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold surface-card border border-slate-200/80 dark:border-slate-800 hover:border-[var(--accent)] text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer transition"
            >
              {tpl.name}
            </button>
          ))}
        </div>
      )}

      {/* MAIN SINGLE-PAGE 2-COLUMN WORKSPACE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Anatomical Dental Formula + Dark Navy Assign Sheet */}
        <div ref={formulaRef} className="lg:col-span-5 space-y-4 scroll-mt-28">
          <div className="surface-card border border-slate-200/60 dark:border-slate-800/80 p-4 sm:p-5">
            <DentalChart
              selectedTeeth={selectedTeeth}
              onSelectionChange={setSelectedTeeth}
              annotations={annotations}
              onAnnotationsChange={setAnnotations}
              workColorByTooth={workColorByTooth}
              workLabelByTooth={workLabelByTooth}
            />
          </div>

          {/* DentBridge Dark Navy Quick-Assign Panel (appears immediately when teeth are picked!) */}
          <ToothWorkAssignPanel
            selectedTeeth={selectedTeeth}
            works={allWorks}
            currency={currency}
            currentShade={toothShade}
            onShadeChange={setToothShade}
            onAssign={handleAssignFromToothPanel}
            onClose={() => setSelectedTeeth([])}
          />

          {/* Quick button for works without teeth (e.g. splint, repair, full denture) */}
          {selectedTeeth.length === 0 && (
            <div className="surface-card border border-slate-200/60 dark:border-slate-800/80 p-3.5">
              {!showFreeWorkPicker ? (
                <button
                  type="button"
                  onClick={() => setShowFreeWorkPicker(true)}
                  className="w-full py-2 text-xs font-semibold text-slate-500 hover:accent-text flex items-center justify-center gap-1.5 cursor-pointer transition"
                >
                  <Plus className="w-3.5 h-3.5" /> Додати роботу без прив’язки до зубів (капа, починка, протез)
                </button>
              ) : (
                <div className="flex flex-wrap items-end gap-2">
                  <div className="flex-1 min-w-[200px]">
                    <Select
                      label="Робота з каталогу"
                      value={addFreeWorkId}
                      onChange={(e) => setAddFreeWorkId(e.target.value)}
                    >
                      <option value="">— Оберіть роботу —</option>
                      {(catalog as any[]).map((cat) => (
                        <optgroup key={cat.id} label={cat.name}>
                          {(cat.workItems || []).map((w: any) => (
                            <option key={w.id} value={w.id}>
                              {w.name} — {w.doctorPrice} {currency}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </Select>
                  </div>
                  <Button type="button" size="sm" pill onClick={addWorkWithoutTeeth}>
                    <Plus className="w-3.5 h-3.5" /> Додати
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Clean DentBridge Grouped White Cards */}
        <div className="lg:col-span-7 space-y-5">
          {/* GROUP 1: PATIENT & DOCTOR (like Screenshot #4!) */}
          <div ref={detailsRef} className="space-y-4 scroll-mt-28">
            <GroupedSection
              title="Пацієнт"
              action={
                <button
                  type="button"
                  onClick={() => setPatientModal({ open: true, initialName: patientName })}
                  className="text-xs font-bold accent-text hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Новий пацієнт
                </button>
              }
            >
              <div className="p-3.5 space-y-3">
                <SearchableSelect
                  placeholder="Обрати існуючого пацієнта (пошук без дублікатів)..."
                  value={patientId}
                  onChange={handleSelectPatient}
                  options={(patients as any[]).map((p) => ({
                    id: p.id,
                    label: p.fullName,
                    sublabel: p.phone || (p.age ? `${p.age} р.` : undefined),
                    meta: p.doctor?.fullName,
                  }))}
                  onCreateNew={(q) => setPatientModal({ open: true, initialName: q })}
                  createLabel="Додати нового пацієнта"
                  allowEmpty
                  emptyLabel="Ввести ім’я вручну нижче"
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="sm:col-span-2">
                    <Input
                      value={patientName}
                      onChange={(e) => {
                        setPatientName(e.target.value);
                        if (patientId) setPatientId('');
                      }}
                      placeholder="Ім’я та прізвище пацієнта *"
                    />
                  </div>
                  <Input
                    type="number"
                    min={1}
                    max={120}
                    value={patientAge}
                    onChange={(e) => setPatientAge(e.target.value)}
                    placeholder="Вік (необов’язк.)"
                  />
                </div>
              </div>
            </GroupedSection>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* DOCTOR */}
              {activeMembership?.roleCode !== 'DOCTOR' && (
                <GroupedSection
                  title="Лікар"
                  action={
                    can(PERMISSIONS.DOCTORS_MANAGE) && (
                      <button
                        type="button"
                        onClick={() => setDoctorModal({ open: true, initialName: '' })}
                        className="text-xs font-bold accent-text hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Новий
                      </button>
                    )
                  }
                >
                  <div className="p-3.5">
                    <SearchableSelect
                      placeholder="Обрати лікаря..."
                      value={doctorId}
                      onChange={setDoctorId}
                      options={(doctors as any[]).map((d) => ({
                        id: d.id,
                        label: d.fullName,
                        sublabel: d.clinicName || d.phone,
                      }))}
                      onCreateNew={
                        can(PERMISSIONS.DOCTORS_MANAGE)
                          ? (q) => setDoctorModal({ open: true, initialName: q })
                          : undefined
                      }
                      createLabel="Додати нового лікаря"
                    />
                  </div>
                </GroupedSection>
              )}

              {/* TECHNICIAN */}
              <GroupedSection
                title="Виконавець (Технік)"
                action={
                  can(PERMISSIONS.EMPLOYEES_MANAGE) && (
                    <button
                      type="button"
                      onClick={() => setEmployeeModal({ open: true, initialName: '' })}
                      className="text-xs font-bold accent-text hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Новий
                    </button>
                  )
                }
              >
                <div className="p-3.5">
                  <SearchableSelect
                    placeholder="Не призначено"
                    value={technicianId}
                    onChange={setTechnicianId}
                    allowEmpty
                    emptyLabel="Не призначено"
                    options={technicians.map((e: any) => ({
                      id: e.id,
                      label: e.user.fullName,
                      sublabel: e.position || e.role?.name,
                    }))}
                    onCreateNew={
                      can(PERMISSIONS.EMPLOYEES_MANAGE)
                        ? (q) => setEmployeeModal({ open: true, initialName: q })
                        : undefined
                    }
                    createLabel="Додати нового техніка"
                  />
                </div>
              </GroupedSection>
            </div>

            {/* DUE DATE & URGENCY */}
            <GroupedSection title="Термін та пріоритет">
              <div className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="h-10 pl-9 pr-3 radius-control text-sm font-semibold bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    {[3, 5, 7].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setQuickDueDays(d)}
                        className="px-2.5 py-1.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer transition"
                      >
                        +{d} дн
                      </button>
                    ))}
                  </div>
                </div>

                {/* Instant Urgent Toggle */}
                <button
                  type="button"
                  onClick={() => setPriority((p) => (p === 'urgent' ? 'normal' : 'urgent'))}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold transition cursor-pointer border',
                    priority === 'urgent'
                      ? 'bg-rose-500 text-white border-rose-500 shadow-sm'
                      : 'bg-slate-100/80 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-rose-400',
                  )}
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{priority === 'urgent' ? 'Терміновий наряд ⚡' : 'Терміново?'}</span>
                </button>
              </div>
            </GroupedSection>
          </div>

          {/* GROUP 2: ASSIGNED TEETH, WORKS & PRICE (like Screenshot #4!) */}
          <div ref={worksRef} className="space-y-4 scroll-mt-28">
            <GroupedSection title="Зуби та призначені роботи">
              {/* Compact summary header */}
              <div className="px-4 py-3 flex items-center justify-between text-sm">
                <span className="text-slate-500">Кількість, од.</span>
                <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                  {totalUnits}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between text-sm">
                <span className="text-slate-500">Колір VITA</span>
                <span
                  className="px-2.5 py-0.5 rounded-lg text-xs font-extrabold text-slate-900 border border-black/10"
                  style={{ backgroundColor: VITA_SHADE_COLORS[toothShade] || '#F2D6A0' }}
                >
                  {toothShade || 'Не вказано'}
                </span>
              </div>

              {/* Compact 18..28 / 48..38 Tooth Summary Grid */}
              <div className="p-4">
                <CompactToothGrid
                  workColorByTooth={workColorByTooth}
                  legend={summaryLegend}
                />
              </div>

              {/* Editable Works List */}
              {items.length > 0 && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {items.map((it, idx) => {
                    const work = workMap.get(it.workItemId);
                    const calc = pricingPreview?.items?.[idx];
                    const dotColor = work?.defaultColor || work?.categoryColor || '#3B82F6';
                    return (
                      <div key={it.key} className="p-3.5 sm:px-4 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex items-start gap-2.5">
                            <span
                              className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
                              style={{ backgroundColor: dotColor }}
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-sm text-slate-900 dark:text-white">
                                {work?.name || 'Робота'}
                              </div>
                              {it.toothCodes.length > 0 && (
                                <div className="text-xs font-mono-num text-slate-500">
                                  Зуби: {formatToothRanges(it.toothCodes)}
                                </div>
                              )}
                              {it.notes && (
                                <div className="text-xs text-slate-400 mt-0.5">{it.notes}</div>
                              )}
                              {calc?.appliedRules?.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {calc.appliedRules.map((r: any, ri: number) => (
                                    <Badge key={ri} color="#7C3AED" className="text-[10px]">
                                      <Sparkles className="w-2.5 h-2.5" /> {r.ruleName}
                                    </Badge>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setItems((arr) => arr.filter((x) => x.key !== it.key))}
                            className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                            title="Видалити позицію"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pl-5">
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-slate-400">Од.:</span>
                            <input
                              type="number"
                              min={0.5}
                              step={0.5}
                              value={it.quantity}
                              onChange={(e) =>
                                setItems((arr) =>
                                  arr.map((x) =>
                                    x.key === it.key
                                      ? { ...x, quantity: Number(e.target.value) || 1 }
                                      : x,
                                  ),
                                )
                              }
                              className="w-16 h-8 px-2 text-center rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 tabular-nums"
                            />

                            {canOverridePrice && (
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs text-slate-400">Ціна/од.:</span>
                                <input
                                  type="number"
                                  placeholder={String(calc?.unitDoctorPrice ?? work?.doctorPrice ?? '')}
                                  value={it.manualDoctorPrice}
                                  onChange={(e) =>
                                    setItems((arr) =>
                                      arr.map((x) =>
                                        x.key === it.key
                                          ? { ...x, manualDoctorPrice: e.target.value }
                                          : x,
                                      ),
                                    )
                                  }
                                  className="w-24 h-8 px-2.5 text-right rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 tabular-nums"
                                />
                              </div>
                            )}
                          </div>

                          <div className="font-display font-extrabold text-sm tabular-nums text-slate-900 dark:text-white">
                            {formatMoney(
                              calc?.lineDoctorTotal ??
                                (Number(it.manualDoctorPrice || work?.doctorPrice || 0) * it.quantity),
                              currency,
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </GroupedSection>

            {/* PRICE SUMMARY CARD */}
            <GroupedSection title="Вартість">
              <div className="p-4 flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Загальна сума лікарю
                  </div>
                  {pricingPreview?.orderLevelRules?.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {pricingPreview.orderLevelRules.map((r: any, i: number) => (
                        <Badge key={i} color="#7C3AED" className="text-[10px]">
                          <Calculator className="w-2.5 h-2.5" /> {r.ruleName}:{' '}
                          {r.delta >= 0 ? '+' : ''}
                          {formatMoney(r.delta, currency)}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
                <div className="font-display font-extrabold text-2xl tabular-nums text-slate-900 dark:text-white">
                  {formatMoney(pricingPreview?.totalDoctorPrice ?? 0, currency)}
                </div>
              </div>

              {canSeeFin && pricingPreview && (
                <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-950/40 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <span className="text-slate-400 block">Оплата техніку</span>
                    <strong className="text-blue-600 dark:text-blue-400 tabular-nums">
                      {formatMoney(pricingPreview.totalTechPay, currency)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Матеріали</span>
                    <strong className="text-amber-600 dark:text-amber-400 tabular-nums">
                      {formatMoney(pricingPreview.totalMaterialCost, currency)}
                    </strong>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-400 block">Прибуток лаб.</span>
                    <strong className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {formatMoney(pricingPreview.labProfit, currency)}
                    </strong>
                  </div>
                </div>
              )}
            </GroupedSection>

            {/* PHOTOS & SCANS (Camera + Gallery + Replace + Delete right inside Order page!) */}
            <GroupedSection title="Фотографії та 3D-скани">
              <div className="p-4">
                <PhotoManager
                  items={isEditing ? existingOrderPhotos : draftPhotos}
                  allowAllFiles
                  emptyText="Зробіть фото з камери Android або прикріпіть знімки / STL-скан"
                  onAddFiles={handleAddPhotos}
                  onReplaceItem={handleReplacePhoto}
                  onDeleteItem={handleDeletePhoto}
                />
              </div>
            </GroupedSection>

            {/* COMMENT */}
            <GroupedSection title="Коментар">
              <div className="p-3.5">
                <Textarea
                  rows={2}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Побажання щодо форми, контакту, оклюзії або доставки..."
                />
              </div>
            </GroupedSection>

            {/* COLLAPSIBLE EXTRA OPTIONS (Status, Priority detail, VITA picker) */}
            <CollapsibleSection
              title="Додаткові параметри наряду"
              subtitle="Статус, детальний пріоритет, колір VITA"
            >
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Select
                    label="Статус наряду"
                    value={statusId}
                    onChange={(e) => setStatusId(e.target.value)}
                  >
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
                    <option value="urgent">⚡ Терміновий</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-500">
                    Загальний відтінок VITA
                  </label>
                  <VitaShadePicker value={toothShade} onChange={setToothShade} includeBleach />
                </div>
              </div>
            </CollapsibleSection>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Save Pill Bar (always 1 tap away on both mobile & desktop) */}
      <div className="fixed bottom-3 inset-x-3 lg:left-[274px] lg:right-6 z-25 flex justify-center pointer-events-none">
        <div className="pointer-events-auto w-full max-w-2xl surface-card border border-slate-200/80 dark:border-slate-700/80 shadow-[0_12px_34px_rgba(15,23,42,0.16)] rounded-full px-4 py-2 flex items-center justify-between gap-3">
          <div className="pl-1 min-w-0">
            <div className="text-[11px] text-slate-400 font-semibold truncate">
              {items.length > 0 ? `${totalUnits} од. · ${items.length} поз.` : 'Додайте роботи'}
            </div>
            <div className="font-display font-extrabold text-base sm:text-lg tabular-nums text-slate-900 dark:text-white leading-tight">
              {formatMoney(pricingPreview?.totalDoctorPrice ?? 0, currency)}
            </div>
          </div>

          <Button pill size="md" onClick={handleSubmit} disabled={saving}>
            <Check className="w-4 h-4" />
            <span>{saving ? 'Збереження...' : isEditing ? 'Зберегти' : 'Створити наряд'}</span>
          </Button>
        </div>
      </div>

      {/* Inline Quick-Create Modals (zero context loss!) */}
      <PatientFormModal
        open={patientModal.open}
        onClose={() => setPatientModal({ open: false, initialName: '' })}
        initialName={patientModal.initialName}
        initialDoctorId={doctorId}
        onSaved={(p) => {
          setPatientId(p.id);
          setPatientName(p.fullName);
          if (p.age != null) setPatientAge(String(p.age));
          if (p.defaultShade) setToothShade(p.defaultShade);
          if (p.doctorId && !doctorId) setDoctorId(p.doctorId);
        }}
        onPickExisting={(p) => {
          setPatientId(p.id);
          setPatientName(p.fullName);
          if (p.age != null) setPatientAge(String(p.age));
          if (p.defaultShade) setToothShade(p.defaultShade);
        }}
      />

      <DoctorFormModal
        open={doctorModal.open}
        onClose={() => setDoctorModal({ open: false, initialName: '' })}
        initialName={doctorModal.initialName}
        onSaved={(d) => setDoctorId(d.id)}
        onPickExisting={(d) => setDoctorId(d.id)}
      />

      <EmployeeFormModal
        open={employeeModal.open}
        onClose={() => setEmployeeModal({ open: false, initialName: '' })}
        initialName={employeeModal.initialName}
        onSaved={(emp) => {
          if (emp?.id) setTechnicianId(emp.id);
        }}
      />
    </div>
  );
};
