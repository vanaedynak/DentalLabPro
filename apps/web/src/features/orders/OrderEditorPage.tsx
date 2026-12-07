import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Undo2,
  Redo2,
  Keyboard,
  Copy,
  RotateCcw,
  Percent,
  BadgeDollarSign,
  Sliders,
  Layers,
  X,
  Info,
  Clock,
} from 'lucide-react';
import {
  PERMISSIONS,
  TOOTH_BY_FDI,
  VITA_SHADE_COLORS,
  formatToothRanges,
  type PriceAdjustmentType,
  type ToothState,
} from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn, formatMoney, toInputDate } from '@/lib/format';
import { findHotkeyAction, formatHotkeyLabel, isEditableTarget, mergeHotkeys } from '@/lib/hotkeys';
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
import {
  WorkCatalogPanel,
  type CatalogCategoryGroup,
  type CatalogWorkItem,
} from '@/features/tooth-chart/WorkCatalogPanel';
import { HotkeysHelpModal } from '@/components/ui/HotkeysManager';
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

interface WorkspaceSnapshot {
  items: DraftOrderItem[];
  annotations: ToothAnnotation[];
  toothShade: string;
}

const UPPER_ARCH_ORDER = [
  '18', '17', '16', '15', '14', '13', '12', '11',
  '21', '22', '23', '24', '25', '26', '27', '28',
];
const LOWER_ARCH_ORDER = [
  '48', '47', '46', '45', '44', '43', '42', '41',
  '31', '32', '33', '34', '35', '36', '37', '38',
];

const TOOTH_STATE_OPTIONS: Array<{ id: ToothState; label: string; color: string }> = [
  { id: 'present', label: 'Зуб', color: '#3B82F6' },
  { id: 'abutment', label: 'Опорний', color: '#2563EB' },
  { id: 'pontic', label: 'Понтик', color: '#7C3AED' },
  { id: 'implant', label: 'Імплант', color: '#D97706' },
  { id: 'missing', label: 'Відсутній', color: '#94A3B8' },
  { id: 'root', label: 'Культя', color: '#E11D48' },
];

type MobileTab = 'formula' | 'works' | 'details' | 'pricing';

export const OrderEditorPage: React.FC = () => {
  const { id: editingId } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { activeLaboratory, can, activeMembership, preferences } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';
  const canOverridePrice = can(PERMISSIONS.ORDERS_OVERRIDE_PRICE);
  const canSeeFin = can(PERMISSIONS.ORDERS_VIEW_FINANCIALS);
  const canManageCatalog = can(PERMISSIONS.CATALOG_MANAGE);
  const isEditing = Boolean(editingId);
  const hiddenBlocks = new Set(preferences.hiddenBlocks || []);
  const hotkeys = useMemo(() => mergeHotkeys(preferences.hotkeys), [preferences.hotkeys]);

  // Desktop stage anchors & Mobile step tabs
  const formulaRef = useRef<HTMLDivElement>(null);
  const inspectorRef = useRef<HTMLDivElement>(null);
  const pricingRef = useRef<HTMLDivElement>(null);
  const detailsRef = useRef<HTMLDivElement>(null);
  const [mobileTab, setMobileTab] = useState<MobileTab>('formula');
  const [mobileWorkSheetOpen, setMobileWorkSheetOpen] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);

  // Queries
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

  const { data: catalog = [] } = useQuery<CatalogCategoryGroup[]>({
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

  const allWorks = useMemo<CatalogWorkItem[]>(
    () =>
      (catalog || []).flatMap((c) =>
        (c.workItems || []).map((w) => ({
          ...w,
          categoryName: c.name,
          categoryColor: c.color,
        })),
      ),
    [catalog],
  );
  const workMap = useMemo(() => new Map(allWorks.map((w) => [w.id, w])), [allWorks]);

  // Core Order Fields (including NEW issuedDate + dueDate!)
  const [doctorId, setDoctorId] = useState(searchParams.get('doctorId') || '');
  const [patientId, setPatientId] = useState(searchParams.get('patientId') || '');
  const [patientName, setPatientName] = useState('');
  const [patientAge, setPatientAge] = useState('');
  const [toothShade, setToothShade] = useState('A2');
  const [technicianId, setTechnicianId] = useState('');
  const [statusId, setStatusId] = useState('');
  const [priority, setPriority] = useState<'low' | 'normal' | 'high' | 'urgent'>('normal');
  const [issuedDate, setIssuedDate] = useState(toInputDate(new Date()));
  const [dueDate, setDueDate] = useState(toInputDate(new Date(Date.now() + 5 * 86400000)));
  const [comment, setComment] = useState('');

  // Manual Pricing / Discount / Surcharge Controls (Requirement 5!)
  const [discountType, setDiscountType] = useState<PriceAdjustmentType>('none');
  const [discountValue, setDiscountValue] = useState('');
  const [surchargeType, setSurchargeType] = useState<PriceAdjustmentType>('none');
  const [surchargeValue, setSurchargeValue] = useState('');
  const [manualTotalPrice, setManualTotalPrice] = useState('');
  const [priceAdjustmentReason, setPriceAdjustmentReason] = useState('');

  // Exocad Workspace State: Active Tooth, Selection, Work Catalog Category/Item, Assign Mode, Copy Mode
  const [activeTooth, setActiveTooth] = useState<string | null>('11');
  const [selectedTeeth, setSelectedTeeth] = useState<string[]>([]);
  const [annotations, setAnnotations] = useState<ToothAnnotation[]>([]);
  const [items, setItems] = useState<DraftOrderItem[]>([]);
  const [activeCategoryId, setActiveCategoryId] = useState<string>('');
  const [activeWorkId, setActiveWorkId] = useState<string>('');
  const [assignBehavior, setAssignBehavior] = useState<'replace' | 'append'>('replace');
  const [copySource, setCopySource] = useState<{
    workItemId: string;
    workName: string;
    state: ToothState;
    notes: string;
    manualDoctorPrice: string;
  } | null>(null);

  // Undo / Redo Stacks
  const [undoStack, setUndoStack] = useState<WorkspaceSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<WorkspaceSnapshot[]>([]);

  // Photos, Modals & Hotkeys Help
  const [draftPhotos, setDraftPhotos] = useState<MediaItem[]>([]);
  const [hotkeysModalOpen, setHotkeysModalOpen] = useState(false);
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

  // Initialize default category & work selection
  useEffect(() => {
    if (catalog.length > 0 && !activeCategoryId) {
      setActiveCategoryId(catalog[0].id);
      if (catalog[0].workItems?.[0]?.id) {
        setActiveWorkId(catalog[0].workItems[0].id);
      }
    }
  }, [catalog, activeCategoryId]);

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
      setIssuedDate(toInputDate(editingOrder.issuedDate || editingOrder.createdAt));
      setDueDate(toInputDate(editingOrder.dueDate));
      setComment(editingOrder.comment || '');
      setDiscountType((editingOrder.discountType as PriceAdjustmentType) || 'none');
      setDiscountValue(editingOrder.discountValue ? String(editingOrder.discountValue) : '');
      setSurchargeType((editingOrder.surchargeType as PriceAdjustmentType) || 'none');
      setSurchargeValue(editingOrder.surchargeValue ? String(editingOrder.surchargeValue) : '');
      setManualTotalPrice(
        editingOrder.isManualTotalPrice && editingOrder.manualTotalPrice != null
          ? String(editingOrder.manualTotalPrice)
          : '',
      );
      setPriceAdjustmentReason(editingOrder.priceAdjustmentReason || '');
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
      const qDocId = searchParams.get('doctorId');
      if (qDocId) {
        setDoctorId(qDocId);
      } else if (!doctorId && doctors.length > 0) {
        setDoctorId(doctors[0]?.id || '');
      }
      if (doctors.length > 0 && statuses.length > 0) {
        setInitialized(true);
      }
    }
  }, [isEditing, editingOrder, doctors.length, statuses.length, patients.length, initialized, searchParams]);

  // Live Formula Engine Pricing Preview (including discount, surcharge & manual total!)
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
            discountType: canOverridePrice ? discountType : 'none',
            discountValue: canOverridePrice ? Number(discountValue) || 0 : 0,
            surchargeType: canOverridePrice ? surchargeType : 'none',
            surchargeValue: canOverridePrice ? Number(surchargeValue) || 0 : 0,
            manualTotalPrice:
              canOverridePrice && manualTotalPrice.trim() !== ''
                ? Number(manualTotalPrice)
                : null,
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
    }, 120);
    return () => clearTimeout(timer);
  }, [
    items,
    doctorId,
    technicianId,
    priority,
    discountType,
    discountValue,
    surchargeType,
    surchargeValue,
    manualTotalPrice,
    canOverridePrice,
  ]);

  // Undo/Redo helpers
  const pushUndoSnapshot = useCallback(() => {
    setUndoStack((prev) => [
      ...prev.slice(-29),
      {
        items: items.map((x) => ({ ...x, toothCodes: [...x.toothCodes] })),
        annotations: annotations.map((a) => ({ ...a })),
        toothShade,
      },
    ]);
    setRedoStack([]);
  }, [items, annotations, toothShade]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [
      ...r,
      {
        items: items.map((x) => ({ ...x, toothCodes: [...x.toothCodes] })),
        annotations: annotations.map((a) => ({ ...a })),
        toothShade,
      },
    ]);
    setUndoStack((u) => u.slice(0, -1));
    setItems(prev.items);
    setAnnotations(prev.annotations);
    setToothShade(prev.toothShade);
    toast.info('Дію скасовано');
  }, [undoStack, items, annotations, toothShade]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [
      ...u,
      {
        items: items.map((x) => ({ ...x, toothCodes: [...x.toothCodes] })),
        annotations: annotations.map((a) => ({ ...a })),
        toothShade,
      },
    ]);
    setRedoStack((r) => r.slice(0, -1));
    setItems(next.items);
    setAnnotations(next.annotations);
    setToothShade(next.toothShade);
    toast.info('Дію повторено');
  }, [redoStack, items, annotations, toothShade]);

  // Derived color/label/code maps for the dental chart
  const { workColorByTooth, workLabelByTooth, workCodeByTooth } = useMemo(() => {
    const colorMap: Record<string, string> = {};
    const labelMap: Record<string, string> = {};
    const codeMap: Record<string, string> = {};
    for (const it of items) {
      const w = workMap.get(it.workItemId);
      const col = w?.defaultColor || w?.categoryColor || '#3B82F6';
      for (const tc of it.toothCodes) {
        colorMap[tc] = col;
        labelMap[tc] = w?.name || 'Робота';
        if (w?.code) codeMap[tc] = w.code;
      }
    }
    return { workColorByTooth: colorMap, workLabelByTooth: labelMap, workCodeByTooth: codeMap };
  }, [items, workMap]);

  // Assign a work item to currently selected teeth (or active tooth, or jaw/piece without teeth)
  const assignWorkToTeeth = useCallback(
    (
      work: CatalogWorkItem,
      targetTeethOverride?: string[],
      extraOpts?: { state?: ToothState; notes?: string; manualDoctorPrice?: string; forceAppend?: boolean },
    ) => {
      const targetTeeth =
        targetTeethOverride ??
        (selectedTeeth.length > 0 ? selectedTeeth : activeTooth && work.unit === 'tooth' ? [activeTooth] : []);

      // Works without tooth binding (e.g., jaw prosthesis, splint, repair, 3D model)
      if (targetTeeth.length === 0) {
        if (work.unit !== 'tooth') {
          pushUndoSnapshot();
          setItems((prev) => [
            ...prev,
            {
              key: `${Date.now()}-${Math.random()}`,
              workItemId: work.id,
              quantity: 1,
              toothCodes: [],
              manualDoctorPrice: extraOpts?.manualDoctorPrice || '',
              manualTechPay: '',
              notes: extraOpts?.notes || '',
            },
          ]);
          toast.success(`Додано роботу: ${work.name}`);
          setMobileWorkSheetOpen(false);
          return;
        }
        toast.info('Спочатку оберіть зуб(и) на зубній формулі');
        return;
      }

      pushUndoSnapshot();
      const targetSet = new Set(targetTeeth);
      const shouldReplace = assignBehavior === 'replace' && !extraOpts?.forceAppend;

      setItems((prev) => {
        let next = prev.map((it) => ({ ...it, toothCodes: [...it.toothCodes] }));

        // In replace mode, strip targetTeeth from any OTHER work items so switching work on a tooth is 1 click
        if (shouldReplace) {
          next = next
            .map((it) => {
              if (it.toothCodes.length === 0) return it;
              const remaining = it.toothCodes.filter((tc) => !targetSet.has(tc));
              if (remaining.length === it.toothCodes.length) return it;
              return {
                ...it,
                toothCodes: remaining,
                quantity: remaining.length,
              };
            })
            .filter((it) => it.toothCodes.length > 0 || it.quantity > 0);
        }

        // Merge with an existing item of the SAME workItemId (if same manual price/notes) for clean grouped display
        const existingIdx = next.findIndex(
          (it) =>
            it.workItemId === work.id &&
            it.toothCodes.length > 0 &&
            it.manualDoctorPrice === (extraOpts?.manualDoctorPrice || '') &&
            it.notes === (extraOpts?.notes || ''),
        );

        if (existingIdx >= 0) {
          const mergedCodes = Array.from(new Set([...next[existingIdx].toothCodes, ...targetTeeth])).sort();
          next[existingIdx] = {
            ...next[existingIdx],
            toothCodes: mergedCodes,
            quantity: work.unit === 'tooth' ? mergedCodes.length : next[existingIdx].quantity,
          };
        } else {
          next.push({
            key: `${Date.now()}-${Math.random()}`,
            workItemId: work.id,
            quantity: work.unit === 'tooth' ? targetTeeth.length : 1,
            toothCodes: [...targetTeeth].sort(),
            manualDoctorPrice: extraOpts?.manualDoctorPrice || '',
            manualTechPay: '',
            notes: extraOpts?.notes || '',
          });
        }

        return next;
      });

      setAnnotations((prev) => {
        const m = new Map(prev.map((a) => [a.toothCode, a]));
        for (const tc of targetTeeth) {
          const ex = m.get(tc);
          m.set(tc, {
            toothCode: tc,
            dentition: Number(tc) >= 50 ? 'primary' : 'permanent',
            state: extraOpts?.state || ex?.state || 'present',
            colorHex: work.defaultColor || work.categoryColor || '#3B82F6',
            comment: extraOpts?.notes || ex?.comment || undefined,
          });
        }
        return Array.from(m.values());
      });

      toast.success(`Призначено «${work.name}» → ${formatToothRanges(targetTeeth)}`);
      setMobileWorkSheetOpen(false);
    },
    [selectedTeeth, activeTooth, assignBehavior, pushUndoSnapshot],
  );

  // Remove work assignments from selected teeth (or active tooth)
  const removeAssignmentFromTeeth = useCallback(
    (teethOverride?: string[]) => {
      const targets = teethOverride ?? (selectedTeeth.length > 0 ? selectedTeeth : activeTooth ? [activeTooth] : []);
      if (targets.length === 0) return;
      const targetSet = new Set(targets);

      const hasAny = items.some((it) => it.toothCodes.some((tc) => targetSet.has(tc)));
      if (!hasAny) {
        toast.info('На обраних зубах немає призначених робіт');
        return;
      }

      pushUndoSnapshot();
      setItems((prev) =>
        prev
          .map((it) => {
            if (it.toothCodes.length === 0) return it;
            const remaining = it.toothCodes.filter((tc) => !targetSet.has(tc));
            if (remaining.length === it.toothCodes.length) return it;
            const w = workMap.get(it.workItemId);
            return {
              ...it,
              toothCodes: remaining,
              quantity: w?.unit === 'tooth' ? remaining.length : remaining.length > 0 ? it.quantity : 0,
            };
          })
          .filter((it) => it.toothCodes.length > 0 || (it.quantity > 0 && items.find((o) => o.key === it.key)?.toothCodes.length === 0)),
      );
      setAnnotations((prev) => prev.filter((a) => !targetSet.has(a.toothCode) || a.state === 'missing'));
      toast.success(`Видалено призначення із зубів: ${formatToothRanges(targets)}`);
    },
    [selectedTeeth, activeTooth, items, workMap, pushUndoSnapshot],
  );

  // Start Copy Assignment Mode from a tooth or work item
  const startCopyFromTooth = useCallback(
    (toothCode: string) => {
      const item = items.find((it) => it.toothCodes.includes(toothCode));
      if (!item) {
        toast.info(`На зубі ${toothCode} немає призначеної роботи для копіювання`);
        return;
      }
      const w = workMap.get(item.workItemId);
      const ann = annotations.find((a) => a.toothCode === toothCode);
      setCopySource({
        workItemId: item.workItemId,
        workName: w?.name || 'Робота',
        state: ann?.state || 'present',
        notes: item.notes,
        manualDoctorPrice: item.manualDoctorPrice,
      });
      toast.info(`Режим копіювання «${w?.name}»: натискайте на інші зуби (Esc — завершити)`);
    },
    [items, workMap, annotations],
  );

  const startCopyFromItem = useCallback(
    (item: DraftOrderItem) => {
      const w = workMap.get(item.workItemId);
      const firstAnn = item.toothCodes[0]
        ? annotations.find((a) => a.toothCode === item.toothCodes[0])
        : undefined;
      setCopySource({
        workItemId: item.workItemId,
        workName: w?.name || 'Робота',
        state: firstAnn?.state || 'present',
        notes: item.notes,
        manualDoctorPrice: item.manualDoctorPrice,
      });
      toast.info(`Режим копіювання «${w?.name}»: клікайте зуби на формулі (Esc — завершити)`);
    },
    [workMap, annotations],
  );

  const handleCopyTargetClick = useCallback(
    (targetTooth: string) => {
      if (!copySource) return;
      const w = workMap.get(copySource.workItemId);
      if (!w) return;
      assignWorkToTeeth(w, [targetTooth], {
        state: copySource.state,
        notes: copySource.notes,
        manualDoctorPrice: copySource.manualDoctorPrice,
      });
    },
    [copySource, workMap, assignWorkToTeeth],
  );

  // Apply clinical state to selected teeth (or active tooth)
  const applyStateToTargetTeeth = (state: ToothState) => {
    const targets = selectedTeeth.length > 0 ? selectedTeeth : activeTooth ? [activeTooth] : [];
    if (targets.length === 0) return;
    pushUndoSnapshot();
    const stateColors: Record<ToothState, string> = {
      present: '#3B82F6',
      abutment: '#2563EB',
      pontic: '#7C3AED',
      implant: '#D97706',
      missing: '#94A3B8',
      root: '#E11D48',
    };
    setAnnotations((prev) => {
      const map = new Map(prev.map((a) => [a.toothCode, a]));
      for (const tc of targets) {
        const cur = map.get(tc) || {
          toothCode: tc,
          dentition: Number(tc) >= 50 ? 'primary' : 'permanent',
          state: 'present' as ToothState,
        };
        map.set(tc, {
          ...cur,
          state,
          colorHex: state === 'missing' ? null : workColorByTooth[tc] || stateColors[state],
        });
      }
      return Array.from(map.values());
    });
  };

  const updateActiveToothNote = (code: string, text: string) => {
    setAnnotations((prev) => {
      const ex = prev.find((a) => a.toothCode === code);
      if (ex) {
        return prev.map((a) => (a.toothCode === code ? { ...a, comment: text } : a));
      }
      return [
        ...prev,
        {
          toothCode: code,
          dentition: Number(code) >= 50 ? 'primary' : 'permanent',
          state: 'present',
          comment: text,
        },
      ];
    });
  };

  const applyTemplate = (tplId: string) => {
    const tpl = (templates as any[]).find((t) => t.id === tplId);
    if (!tpl) return;
    pushUndoSnapshot();
    setPriority(tpl.defaultPriority || 'normal');
    const baseMs = issuedDate ? new Date(issuedDate).getTime() : Date.now();
    setDueDate(toInputDate(new Date(baseMs + (tpl.defaultDueDays || 5) * 86400000)));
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

  // Photos handlers
  const existingOrderPhotos: MediaItem[] = useMemo(
    () =>
      (editingOrder?.attachments || []).filter((a: any) => !a.category || a.category === 'order'),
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
        kind: f.name.toLowerCase().endsWith('.stl')
          ? 'stl'
          : f.type.startsWith('image/')
            ? 'photo'
            : 'document',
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

  const handleSubmit = useCallback(async () => {
    const resolvedName = patientName.trim();
    if (!resolvedName) {
      toast.error('Оберіть або вкажіть ПІБ пацієнта');
      setMobileTab('details');
      detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!doctorId && activeMembership?.roleCode !== 'DOCTOR') {
      toast.error('Оберіть лікаря');
      setMobileTab('details');
      detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (items.length === 0) {
      toast.error('Призначте хоча б одну роботу на формулі або з каталогу');
      setMobileTab('formula');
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
        issuedDate: new Date(issuedDate).toISOString(),
        dueDate: new Date(dueDate).toISOString(),
        comment,
        discountType: canOverridePrice ? discountType : 'none',
        discountValue: canOverridePrice ? Number(discountValue) || 0 : 0,
        surchargeType: canOverridePrice ? surchargeType : 'none',
        surchargeValue: canOverridePrice ? Number(surchargeValue) || 0 : 0,
        manualTotalPrice:
          canOverridePrice && manualTotalPrice.trim() !== ''
            ? Number(manualTotalPrice)
            : null,
        priceAdjustmentReason: canOverridePrice ? priceAdjustmentReason.trim() || null : null,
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
      queryClient.invalidateQueries({ queryKey: ['doctors'] });
      queryClient.invalidateQueries({ queryKey: ['doctor', doctorId] });
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      if (isEditing) {
        toast.success(`Наряд ${saved.orderNumber || ''} оновлено`);
        navigate(`/orders?open=${saved.id}`);
      } else {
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
  }, [
    patientName,
    doctorId,
    activeMembership,
    items,
    patientId,
    patientAge,
    toothShade,
    technicianId,
    statusId,
    priority,
    issuedDate,
    dueDate,
    comment,
    canOverridePrice,
    discountType,
    discountValue,
    surchargeType,
    surchargeValue,
    manualTotalPrice,
    priceAdjustmentReason,
    editingOrder,
    annotations,
    isEditing,
    editingId,
    draftPhotos,
    queryClient,
    navigate,
  ]);

  // Desktop Exocad-Style Customizable Hotkey Handler
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (hotkeysModalOpen || patientModal.open || doctorModal.open || employeeModal.open) {
        return;
      }

      const action = findHotkeyAction(e, hotkeys);
      const inInput = isEditableTarget(e.target);

      // Always allow Save (Ctrl+S) and Escape even when focused in an input
      if (action === 'saveOrder') {
        e.preventDefault();
        handleSubmit();
        return;
      }
      if (action === 'toggleHotkeysHelp') {
        e.preventDefault();
        setHotkeysModalOpen((v) => !v);
        return;
      }
      if (action === 'clearSelection') {
        if (copySource) {
          e.preventDefault();
          setCopySource(null);
          toast.info('Режим копіювання вимкнено');
          return;
        }
        if (!inInput && selectedTeeth.length > 0) {
          e.preventDefault();
          setSelectedTeeth([]);
          return;
        }
      }

      // Don't hijack typing inside inputs/textareas/selects
      if (inInput) return;

      // Quick digits 1-9: Alt+1..9 switches category; 1..9 assigns work #N in current category
      if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey) {
        const idx = Number(e.key) - 1;
        if (e.altKey) {
          if (catalog[idx]) {
            e.preventDefault();
            setActiveCategoryId(catalog[idx].id);
            if (catalog[idx].workItems?.[0]?.id) setActiveWorkId(catalog[idx].workItems[0].id);
          }
          return;
        }
        const curCat = catalog.find((c) => c.id === activeCategoryId) || catalog[0];
        const targetWork = curCat?.workItems?.[idx];
        if (targetWork) {
          e.preventDefault();
          setActiveWorkId(targetWork.id);
          assignWorkToTeeth({
            ...targetWork,
            categoryName: curCat.name,
            categoryColor: curCat.color,
          });
        }
        return;
      }

      if (!action) return;

      switch (action) {
        case 'prevTooth':
        case 'nextTooth': {
          e.preventDefault();
          const cur = activeTooth || '11';
          const isLower = LOWER_ARCH_ORDER.includes(cur);
          const arch = isLower ? LOWER_ARCH_ORDER : UPPER_ARCH_ORDER;
          const idx = arch.indexOf(cur);
          const delta = action === 'nextTooth' ? 1 : -1;
          const nextIdx = (idx + delta + arch.length) % arch.length;
          setActiveTooth(arch[nextIdx]);
          break;
        }
        case 'toggleJaw': {
          e.preventDefault();
          const cur = activeTooth || '11';
          const uIdx = UPPER_ARCH_ORDER.indexOf(cur);
          if (uIdx >= 0) {
            setActiveTooth(LOWER_ARCH_ORDER[uIdx]);
          } else {
            const lIdx = LOWER_ARCH_ORDER.indexOf(cur);
            setActiveTooth(UPPER_ARCH_ORDER[lIdx >= 0 ? lIdx : 7]);
          }
          break;
        }
        case 'toggleSelectTooth': {
          e.preventDefault();
          const cur = activeTooth || '11';
          setSelectedTeeth((prev) =>
            prev.includes(cur) ? prev.filter((x) => x !== cur) : [...prev, cur].sort(),
          );
          break;
        }
        case 'prevCategory':
        case 'nextCategory': {
          if (catalog.length === 0) break;
          e.preventDefault();
          const curIdx = Math.max(0, catalog.findIndex((c) => c.id === activeCategoryId));
          const delta = action === 'nextCategory' ? 1 : -1;
          const nextCat = catalog[(curIdx + delta + catalog.length) % catalog.length];
          setActiveCategoryId(nextCat.id);
          if (nextCat.workItems?.[0]?.id) setActiveWorkId(nextCat.workItems[0].id);
          break;
        }
        case 'assignActiveWork': {
          const w = workMap.get(activeWorkId);
          if (w) {
            e.preventDefault();
            assignWorkToTeeth(w);
          }
          break;
        }
        case 'removeAssignment': {
          e.preventDefault();
          removeAssignmentFromTeeth();
          break;
        }
        case 'copyAssignment': {
          e.preventDefault();
          const srcTooth = selectedTeeth[0] || activeTooth;
          if (srcTooth) startCopyFromTooth(srcTooth);
          break;
        }
        case 'undo': {
          e.preventDefault();
          handleUndo();
          break;
        }
        case 'redo': {
          e.preventDefault();
          handleRedo();
          break;
        }
        case 'nextStage': {
          e.preventDefault();
          const nextStageIdx = (stageIndex + 1) % 3;
          setStageIndex(nextStageIdx);
          const refs = [formulaRef, inspectorRef, pricingRef];
          const mobileOrder: MobileTab[] = ['formula', 'works', 'pricing'];
          setMobileTab(mobileOrder[nextStageIdx]);
          refs[nextStageIdx].current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          break;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    hotkeys,
    hotkeysModalOpen,
    patientModal.open,
    doctorModal.open,
    employeeModal.open,
    copySource,
    selectedTeeth,
    activeTooth,
    catalog,
    activeCategoryId,
    activeWorkId,
    workMap,
    stageIndex,
    assignWorkToTeeth,
    removeAssignmentFromTeeth,
    startCopyFromTooth,
    handleUndo,
    handleRedo,
    handleSubmit,
  ]);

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

  const setQuickDueDays = (days: number) => {
    const baseMs = issuedDate ? new Date(issuedDate).getTime() : Date.now();
    setDueDate(toInputDate(new Date(baseMs + days * 86400000)));
  };

  // Active tooth inspection details
  const inspectedToothCode = selectedTeeth.length === 1 ? selectedTeeth[0] : activeTooth;
  const inspectedToothMeta = inspectedToothCode ? TOOTH_BY_FDI[inspectedToothCode] : null;
  const inspectedToothAnn = inspectedToothCode
    ? annotations.find((a) => a.toothCode === inspectedToothCode)
    : undefined;
  const inspectedToothItems = useMemo(() => {
    const target = selectedTeeth.length > 0 ? selectedTeeth : activeTooth ? [activeTooth] : [];
    if (target.length === 0) return [];
    const set = new Set(target);
    return items.filter((it) => it.toothCodes.some((tc) => set.has(tc)));
  }, [selectedTeeth, activeTooth, items]);

  const autoDoctorPrice = pricingPreview?.autoDoctorPrice ?? pricingPreview?.totalDoctorPrice ?? 0;
  const finalDoctorPrice = pricingPreview?.totalDoctorPrice ?? 0;
  const priceDiff = Math.round((finalDoctorPrice - autoDoctorPrice) * 100) / 100;

  return (
    <div className="space-y-4 pb-28">
      {/* ================================================================= */}
      {/* ZONE 1 (TOP): CLEAN STICKY WORKSPACE TOOLBAR                      */}
      {/* ================================================================= */}
      <div
        className="sticky top-0 lg:top-15.5 z-20 -mx-3 px-3 py-2.5 sm:mx-0 sm:px-0 backdrop-blur-xl flex flex-col gap-2.5 border-b border-slate-200/50 dark:border-slate-800/60"
        style={{ backgroundColor: 'color-mix(in srgb, var(--app-bg) 90%, transparent)' }}
      >
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <IconCircleButton size="sm" onClick={() => navigate('/orders')} title="Назад до нарядів">
              <ChevronLeft className="w-5 h-5" />
            </IconCircleButton>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display font-extrabold text-base sm:text-xl tracking-tight text-slate-900 dark:text-white truncate">
                  {isEditing ? `Наряд ${editingOrder?.orderNumber || ''}` : 'Новий наряд'}
                </h1>
                {inspectedToothMeta && (
                  <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                    Зуб {inspectedToothMeta.fdi} · {inspectedToothMeta.nameUk}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {patientName ? `Пацієнт: ${patientName}` : 'Робочий простір техніка · D.A. Lab'}
                {selectedTeeth.length > 0 && ` · Обрано: ${formatToothRanges(selectedTeeth)}`}
              </div>
            </div>
          </div>

          {/* Right Toolbar Controls: Undo / Redo / Hotkeys / Save */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title={`Скасувати (${formatHotkeyLabel(hotkeys.undo)})`}
              className="w-9 h-9 rounded-full surface-card border border-slate-200/80 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-[var(--accent)] disabled:opacity-35 cursor-pointer transition"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title={`Повторити (${formatHotkeyLabel(hotkeys.redo)})`}
              className="w-9 h-9 rounded-full surface-card border border-slate-200/80 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-[var(--accent)] disabled:opacity-35 cursor-pointer transition"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setHotkeysModalOpen(true)}
              title={`Гарячі клавіші (${formatHotkeyLabel(hotkeys.toggleHotkeysHelp)})`}
              className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-full surface-card border border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-[var(--accent)] cursor-pointer transition"
            >
              <Keyboard className="w-3.5 h-3.5 accent-text" />
              <span className="hidden md:inline">Клавіші</span>
            </button>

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
              size="sm"
              onClick={handleSubmit}
              disabled={saving}
              title="Зберегти наряд"
              className="sm:hidden"
            >
              <Check className="w-4.5 h-4.5" />
            </IconCircleButton>
          </div>
        </div>

        {/* ANDROID / MOBILE ADAPTED TOUCH NAVIGATION */}
        <div className="xl:hidden flex items-center gap-2">
          <SegmentedControl
            className="flex-1"
            value={mobileTab}
            onChange={(v) => setMobileTab(v as MobileTab)}
            options={[
              { id: 'formula', label: 'Формула', count: selectedTeeth.length || undefined },
              { id: 'works', label: 'Роботи', count: items.length || undefined },
              { id: 'details', label: 'Деталі' },
              { id: 'pricing', label: 'Ціна' },
            ]}
          />
        </div>
      </div>

      {/* ================================================================= */}
      {/* TOP CONTEXT BAR: DOCTOR, PATIENT, TECHNICIAN, ISSUED & DEADLINE   */}
      {/* Visible always on desktop (xl+); on Android shown in 'details'    */}
      {/* + compact summary strip on other tabs so chart stays front-center */}
      {/* ================================================================= */}
      <div
        ref={detailsRef}
        className={cn(
          'surface-card border border-slate-200/70 dark:border-slate-800 p-3.5 sm:p-4 space-y-3',
          mobileTab !== 'details' && 'hidden xl:block',
        )}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-3 items-end">
          {/* Doctor */}
          {activeMembership?.roleCode !== 'DOCTOR' && (
            <div className="xl:col-span-3 space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Лікар *
                </label>
                {can(PERMISSIONS.DOCTORS_MANAGE) && (
                  <button
                    type="button"
                    onClick={() => setDoctorModal({ open: true, initialName: '' })}
                    className="text-[11px] font-bold accent-text hover:underline cursor-pointer"
                  >
                    + Новий
                  </button>
                )}
              </div>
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
          )}

          {/* Patient Selector + Direct Name */}
          <div className="xl:col-span-4 space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Пацієнт *
              </label>
              <button
                type="button"
                onClick={() => setPatientModal({ open: true, initialName: patientName })}
                className="text-[11px] font-bold accent-text hover:underline cursor-pointer"
              >
                + Новий пацієнт
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <SearchableSelect
                placeholder="Пошук у базі..."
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
                emptyLabel="Ввести ім’я вручну"
              />
              <input
                value={patientName}
                onChange={(e) => {
                  setPatientName(e.target.value);
                  if (patientId) setPatientId('');
                }}
                placeholder="ПІБ пацієнта *"
                className="w-full h-10.5 px-3.5 radius-control text-sm bg-white dark:bg-slate-950/90 border border-slate-200/90 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          {/* Technician */}
          <div className="xl:col-span-2 space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Технік
              </label>
              {can(PERMISSIONS.EMPLOYEES_MANAGE) && (
                <button
                  type="button"
                  onClick={() => setEmployeeModal({ open: true, initialName: '' })}
                  className="text-[11px] font-bold accent-text hover:underline cursor-pointer"
                >
                  + Новий
                </button>
              )}
            </div>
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

          {/* ISSUED DATE (Дата видачі / прийому) + DEADLINE (Дедлайн) */}
          <div className="xl:col-span-3 grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Дата видачі
              </label>
              <input
                type="date"
                value={issuedDate}
                onChange={(e) => setIssuedDate(e.target.value)}
                title="Дата, коли роботу взяли в лабораторію"
                className="w-full h-10.5 px-2.5 radius-control text-xs font-bold bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-rose-500 flex items-center gap-1">
                <Clock className="w-3 h-3" /> Дедлайн *
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                title="Кінцевий термін здачі роботи"
                className="w-full h-10.5 px-2.5 radius-control text-xs font-bold bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
        </div>

        {/* Second row: Quick Due Days, Urgency, Age, Status, Templates */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400 mr-0.5">Дедлайн:</span>
            {[2, 3, 5, 7, 10].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setQuickDueDays(d)}
                className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer transition"
              >
                +{d} дн
              </button>
            ))}

            <button
              type="button"
              onClick={() => setPriority((p) => (p === 'urgent' ? 'normal' : 'urgent'))}
              className={cn(
                'ml-1 inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold transition cursor-pointer border',
                priority === 'urgent'
                  ? 'bg-rose-500 text-white border-rose-500 shadow-xs'
                  : 'bg-slate-100/80 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-rose-400',
              )}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{priority === 'urgent' ? 'Терміновий ⚡' : 'Терміново?'}</span>
            </button>

            <input
              type="number"
              min={1}
              max={120}
              value={patientAge}
              onChange={(e) => setPatientAge(e.target.value)}
              placeholder="Вік"
              className="w-16 h-7.5 px-2.5 rounded-full text-xs bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-center"
            />
          </div>

          {!isEditing && templates.length > 0 && !hiddenBlocks.has('order_templates') && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 shrink-0">
                <FileCode2 className="w-3.5 h-3.5" /> Шаблони:
              </span>
              {(templates as any[]).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl.id)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:border-[var(--accent)] border border-transparent text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer transition"
                >
                  {tpl.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Compact Context Strip when viewing Formula / Works / Pricing */}
      {mobileTab !== 'details' && (
        <button
          type="button"
          onClick={() => setMobileTab('details')}
          className="xl:hidden w-full surface-card border border-slate-200/70 dark:border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
              {patientName || 'Вказати пацієнта *'} ·{' '}
              {(doctors as any[]).find((d) => d.id === doctorId)?.fullName || 'Обрати лікаря'}
            </div>
            <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
              <span>Видача: {issuedDate}</span>
              <span className="text-rose-500 font-semibold">Дедлайн: {dueDate}</span>
              {priority === 'urgent' && <span className="text-rose-500 font-bold">⚡</span>}
            </div>
          </div>
          <span className="text-xs font-bold accent-text shrink-0">Змінити</span>
        </button>
      )}

      {/* ================================================================= */}
      {/* EXOCAD 3-COLUMN WORKSPACE:                                        */}
      {/*   LEFT   (xl:3) — Visual Categories & Colored Work Buttons        */}
      {/*   CENTER (xl:5) — Interactive Anatomical Dental Formula           */}
      {/*   RIGHT  (xl:4) — Tooth Inspector, Actions & Assigned Works List  */}
      {/* ================================================================= */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT PANEL: Exocad-Style Categories & Colored Work Buttons */}
        <div
          className={cn(
            'xl:col-span-3 surface-card border border-slate-200/70 dark:border-slate-800 p-3.5 space-y-3',
            mobileTab !== 'works' && 'hidden xl:block',
          )}
        >
          {/* Replace vs Append behavior switch */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-bold text-slate-400">При кліку на роботу:</span>
            <div className="inline-flex bg-slate-100 dark:bg-slate-900 p-0.5 rounded-full text-[11px]">
              <button
                type="button"
                onClick={() => setAssignBehavior('replace')}
                className={cn(
                  'px-2.5 py-0.5 rounded-full font-bold cursor-pointer transition',
                  assignBehavior === 'replace' ? 'primary-bg' : 'text-slate-500',
                )}
              >
                Замінити
              </button>
              <button
                type="button"
                onClick={() => setAssignBehavior('append')}
                className={cn(
                  'px-2.5 py-0.5 rounded-full font-bold cursor-pointer transition',
                  assignBehavior === 'append' ? 'primary-bg' : 'text-slate-500',
                )}
              >
                + Додати
              </button>
            </div>
          </div>

          <WorkCatalogPanel
            categories={catalog}
            activeCategoryId={activeCategoryId}
            onCategoryChange={setActiveCategoryId}
            activeWorkId={activeWorkId}
            onActiveWorkChange={setActiveWorkId}
            onAssignWork={(w) => assignWorkToTeeth(w)}
            selectedTeethCount={selectedTeeth.length}
            currency={currency}
            canManageCatalog={canManageCatalog}
            compactMobile={mobileTab === 'works'}
          />
        </div>

        {/* CENTER PANEL: Interactive Dental Chart */}
        <div
          ref={formulaRef}
          className={cn(
            'xl:col-span-5 space-y-3 scroll-mt-24',
            mobileTab !== 'formula' && 'hidden xl:block',
          )}
        >
          <div className="surface-card border border-slate-200/70 dark:border-slate-800 p-3.5 sm:p-4 space-y-3">
            {/* Active Tooth Banner */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/60 dark:border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-xl primary-bg flex items-center justify-center font-mono-num font-extrabold text-xs shrink-0">
                  {inspectedToothCode || '—'}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {selectedTeeth.length > 1
                      ? `Обрано ${selectedTeeth.length} зубів (${formatToothRanges(selectedTeeth)})`
                      : inspectedToothMeta
                        ? `Зуб ${inspectedToothMeta.fdi} — ${inspectedToothMeta.nameUk}`
                        : 'Оберіть зуб на формулі'}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {inspectedToothItems.length > 0
                      ? inspectedToothItems.map((it) => workMap.get(it.workItemId)?.name).join(', ')
                      : 'Робота ще не призначена'}
                  </div>
                </div>
              </div>

              {copySource ? (
                <Button size="sm" variant="danger" pill onClick={() => setCopySource(null)}>
                  <X className="w-3.5 h-3.5" /> Завершити копіювання
                </Button>
              ) : (
                <div className="flex items-center gap-1">
                  {inspectedToothCode && workLabelByTooth[inspectedToothCode] && (
                    <button
                      type="button"
                      onClick={() => startCopyFromTooth(inspectedToothCode)}
                      title={`Копіювати призначення (${formatHotkeyLabel(hotkeys.copyAssignment)})`}
                      className="px-2.5 py-1.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <Copy className="w-3 h-3" /> Копіювати
                    </button>
                  )}
                  {inspectedToothItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => removeAssignmentFromTeeth()}
                      title={`Видалити призначення (${formatHotkeyLabel(hotkeys.removeAssignment)})`}
                      className="px-2.5 py-1.5 rounded-full text-[11px] font-bold bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <Trash2 className="w-3 h-3" /> Прибрати
                    </button>
                  )}
                </div>
              )}
            </div>

            <DentalChart
              selectedTeeth={selectedTeeth}
              onSelectionChange={setSelectedTeeth}
              activeTooth={activeTooth}
              onActiveToothChange={setActiveTooth}
              annotations={annotations}
              onAnnotationsChange={setAnnotations}
              workColorByTooth={workColorByTooth}
              workLabelByTooth={workLabelByTooth}
              workCodeByTooth={workCodeByTooth}
              copyModeLabel={copySource?.workName || null}
              onCopyTargetClick={handleCopyTargetClick}
            />
          </div>

          {/* Compact Tooth Summary Grid */}
          <div className="surface-card border border-slate-200/70 dark:border-slate-800 p-4">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Зведення формули ({totalUnits} од.)
              </span>
              <span
                className="px-2.5 py-0.5 rounded-lg text-xs font-extrabold text-slate-900 border border-black/10"
                style={{ backgroundColor: VITA_SHADE_COLORS[toothShade] || '#F2D6A0' }}
              >
                VITA {toothShade || '—'}
              </span>
            </div>
            <CompactToothGrid workColorByTooth={workColorByTooth} legend={summaryLegend} />
          </div>
        </div>

        {/* RIGHT PANEL: Tooth Inspector, Quick Actions, Assigned Works & Media */}
        <div
          ref={inspectorRef}
          className={cn(
            'xl:col-span-4 space-y-4 scroll-mt-24',
            mobileTab !== 'works' && mobileTab !== 'pricing' && 'hidden xl:block',
          )}
        >
          {/* Selected Tooth Parameters & Actions */}
          <GroupedSection
            title={
              selectedTeeth.length > 0
                ? `Налаштування зубів (${formatToothRanges(selectedTeeth)})`
                : inspectedToothCode
                  ? `Параметри зуба ${inspectedToothCode}`
                  : 'Параметри та відтінок'
            }
            action={<Sliders className="w-3.5 h-3.5 text-slate-400" />}
          >
            <div className="p-3.5 space-y-3">
              {/* Clinical Tooth State Quick Pills */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Стан зуба / опори
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {TOOTH_STATE_OPTIONS.map((st) => {
                    const active = inspectedToothAnn?.state === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => applyStateToTargetTeeth(st.id)}
                        disabled={selectedTeeth.length === 0 && !activeTooth}
                        className={cn(
                          'h-9 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition cursor-pointer disabled:opacity-40',
                          active
                            ? 'primary-bg border-transparent shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-[var(--accent)]',
                        )}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: active ? '#FFFFFF' : st.color }}
                        />
                        <span className="truncate">{st.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Tooth Actions */}
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  pill
                  disabled={!inspectedToothCode || !workLabelByTooth[inspectedToothCode]}
                  onClick={() => inspectedToothCode && startCopyFromTooth(inspectedToothCode)}
                >
                  <Copy className="w-3.5 h-3.5" /> Копіювати на інші зуби
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  pill
                  disabled={inspectedToothItems.length === 0}
                  onClick={() => removeAssignmentFromTeeth()}
                  className="text-rose-600 hover:bg-rose-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Видалити
                </Button>
              </div>

              {/* Tooth Note */}
              {inspectedToothCode && (
                <input
                  value={inspectedToothAnn?.comment || ''}
                  onChange={(e) => updateActiveToothNote(inspectedToothCode, e.target.value)}
                  placeholder={`Нотатка по зубу ${inspectedToothCode} (плече, контакт, імплант)...`}
                  className="w-full h-9.5 px-3 rounded-xl text-xs bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-[var(--accent)]"
                />
              )}

              {/* VITA Shade Picker */}
              <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold uppercase tracking-wider text-slate-400">
                    Колір VITA · {toothShade || '—'}
                  </span>
                </div>
                <VitaShadePicker value={toothShade} onChange={setToothShade} />
              </div>
            </div>
          </GroupedSection>

          {/* Assigned Works List (with inline qty, per-item manual price, copy & delete!) */}
          <GroupedSection
            title={`Призначені роботи (${items.length})`}
            action={
              <span className="text-xs font-bold tabular-nums text-slate-500">
                {totalUnits} од.
              </span>
            }
          >
            {items.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 space-y-2">
                <Layers className="w-6 h-6 mx-auto opacity-50" />
                <div>
                  Оберіть зуби на формулі та натисніть потрібну конструкцію у панелі робіт
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[380px] overflow-y-auto overscroll-contain">
                {items.map((it, idx) => {
                  const work = workMap.get(it.workItemId);
                  const calc = pricingPreview?.items?.[idx];
                  const dotColor = work?.defaultColor || work?.categoryColor || '#3B82F6';
                  return (
                    <div key={it.key} className="p-3 space-y-2 hover:bg-slate-50/70 dark:hover:bg-slate-900/50 transition">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (it.toothCodes.length > 0) {
                              setSelectedTeeth(it.toothCodes);
                              setActiveTooth(it.toothCodes[0]);
                            }
                          }}
                          className="min-w-0 flex items-start gap-2 text-left cursor-pointer flex-1"
                          title="Натисніть, щоб підсвітити ці зуби на формулі"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full mt-1 shrink-0"
                            style={{ backgroundColor: dotColor }}
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-xs sm:text-sm text-slate-900 dark:text-white leading-snug">
                              {work?.name || 'Робота'}
                            </div>
                            {it.toothCodes.length > 0 && (
                              <div className="text-[11px] font-mono-num text-slate-500 mt-0.5">
                                Зуби: {formatToothRanges(it.toothCodes)}
                              </div>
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
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => startCopyFromItem(it)}
                            className="p-1.5 rounded-full text-slate-400 hover:text-amber-600 hover:bg-amber-500/10 cursor-pointer"
                            title="Копіювати цю роботу на інші зуби"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              pushUndoSnapshot();
                              setItems((arr) => arr.filter((x) => x.key !== it.key));
                            }}
                            className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            title="Видалити позицію"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pl-4">
                        <div className="flex items-center gap-2">
                          <label className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                            Од.:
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
                              className="w-14 h-7.5 px-1.5 text-center rounded-lg text-xs font-bold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 tabular-nums text-slate-900 dark:text-white"
                            />
                          </label>

                          {canOverridePrice && (
                            <label className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                              Ціна/од.:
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
                                title="Ручна ціна цієї роботи лише в цьому наряді (не змінює прайс)"
                                className={cn(
                                  'w-22 h-7.5 px-2 text-right rounded-lg text-xs font-semibold border tabular-nums text-slate-900 dark:text-white',
                                  it.manualDoctorPrice !== ''
                                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400'
                                    : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700',
                                )}
                              />
                            </label>
                          )}
                        </div>

                        <div className="font-display font-extrabold text-sm tabular-nums text-slate-900 dark:text-white">
                          {formatMoney(
                            calc?.lineDoctorTotal ??
                              Number(it.manualDoctorPrice || work?.doctorPrice || 0) * it.quantity,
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

          {/* Comment, Photos & Status (Compact Collapsibles so Right Panel stays crisp!) */}
          <CollapsibleSection title="Коментар, статус та фото / STL" subtitle="Примітки, знімки, 3D-скани">
            <div className="space-y-3.5">
              <Textarea
                rows={2}
                label="Коментар до наряду"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Побажання щодо форми, оклюзії, контактів або доставки..."
              />

              <div className="grid grid-cols-2 gap-2.5">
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
                <label className="block text-xs font-semibold text-slate-500">Фотографії та STL</label>
                <PhotoManager
                  items={isEditing ? existingOrderPhotos : draftPhotos}
                  allowAllFiles
                  compact
                  emptyText="Фото з камери або STL-скан"
                  onAddFiles={handleAddPhotos}
                  onReplaceItem={handleReplacePhoto}
                  onDeleteItem={handleDeletePhoto}
                />
              </div>
            </div>
          </CollapsibleSection>
        </div>
      </div>

      {/* ================================================================= */}
      {/* ZONE 5 (BOTTOM): PRICING, DISCOUNT, SURCHARGE & MANUAL FINAL SUM  */}
      {/* ================================================================= */}
      <div
        ref={pricingRef}
        className={cn(
          'surface-card border border-slate-200/70 dark:border-slate-800 p-4 sm:p-5 space-y-4 scroll-mt-24',
          mobileTab !== 'pricing' && 'hidden xl:block',
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-extrabold text-base sm:text-lg text-slate-900 dark:text-white flex items-center gap-2">
              <Calculator className="w-5 h-5 accent-text" />
              Розрахунок вартості замовлення
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Автоматичний розрахунок по прайсу + гнучкі знижки, націнки або ручна підсумкова сума
            </p>
          </div>

          <div className="text-right">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {manualTotalPrice.trim() !== '' ? 'Ручна підсумкова сума' : 'Підсумкова вартість лікарю'}
            </div>
            <div className="flex items-baseline justify-end gap-2">
              {priceDiff !== 0 && autoDoctorPrice > 0 && (
                <span className="text-sm font-semibold text-slate-400 line-through tabular-nums">
                  {formatMoney(autoDoctorPrice, currency)}
                </span>
              )}
              <span className="font-display font-extrabold text-2xl sm:text-3xl tabular-nums text-slate-900 dark:text-white">
                {formatMoney(finalDoctorPrice, currency)}
              </span>
            </div>
          </div>
        </div>

        {/* Applied automatic formula rules */}
        {pricingPreview?.orderLevelRules?.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-400">Автоправила:</span>
            {pricingPreview.orderLevelRules.map((r: any, i: number) => (
              <Badge key={i} color="#7C3AED">
                <Sparkles className="w-3 h-3" /> {r.ruleName}: {r.delta >= 0 ? '+' : ''}
                {formatMoney(r.delta, currency)}
              </Badge>
            ))}
          </div>
        )}

        {/* Authorized Price Controls: Discount, Surcharge & Dedicated Manual Final Total Field */}
        {canOverridePrice && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-3.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            {/* Auto Price Readout */}
            <div className="xl:col-span-2 p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 flex flex-col justify-center">
              <span className="text-[11px] font-semibold text-slate-400">По прайсу (авто)</span>
              <span className="font-display font-extrabold text-lg tabular-nums text-slate-800 dark:text-slate-100 mt-0.5">
                {formatMoney(autoDoctorPrice, currency)}
              </span>
            </div>

            {/* Discount Control */}
            <div className="xl:col-span-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                <span className="inline-flex items-center gap-1">
                  <Percent className="w-3.5 h-3.5 text-emerald-500" /> Знижка
                </span>
                {pricingPreview?.discountAmount > 0 && (
                  <span className="text-emerald-600 tabular-nums">
                    -{formatMoney(pricingPreview.discountAmount, currency)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  value={discountType}
                  onChange={(e) => {
                    setDiscountType(e.target.value as PriceAdjustmentType);
                    if (e.target.value === 'none') setDiscountValue('');
                  }}
                  className="h-9.5 px-2.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  <option value="none">Без знижки</option>
                  <option value="percent">Відсоток (%)</option>
                  <option value="fixed">Сума ({currency})</option>
                </select>
                {discountType !== 'none' && (
                  <input
                    type="number"
                    min={0}
                    max={discountType === 'percent' ? 100 : undefined}
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    placeholder={discountType === 'percent' ? '10' : '500'}
                    className="flex-1 min-w-[70px] h-9.5 px-3 rounded-xl text-sm font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 tabular-nums text-right"
                  />
                )}
              </div>
            </div>

            {/* Surcharge Control */}
            <div className="xl:col-span-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                <span className="inline-flex items-center gap-1">
                  <BadgeDollarSign className="w-3.5 h-3.5 text-amber-500" /> Додаткова націнка
                </span>
                {pricingPreview?.surchargeAmount > 0 && (
                  <span className="text-amber-600 tabular-nums">
                    +{formatMoney(pricingPreview.surchargeAmount, currency)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  value={surchargeType}
                  onChange={(e) => {
                    setSurchargeType(e.target.value as PriceAdjustmentType);
                    if (e.target.value === 'none') setSurchargeValue('');
                  }}
                  className="h-9.5 px-2.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  <option value="none">Без націнки</option>
                  <option value="fixed">Сума ({currency})</option>
                  <option value="percent">Відсоток (%)</option>
                </select>
                {surchargeType !== 'none' && (
                  <input
                    type="number"
                    min={0}
                    value={surchargeValue}
                    onChange={(e) => setSurchargeValue(e.target.value)}
                    placeholder={surchargeType === 'percent' ? '15' : '300'}
                    className="flex-1 min-w-[70px] h-9.5 px-3 rounded-xl text-sm font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 tabular-nums text-right"
                  />
                )}
              </div>
            </div>

            {/* DEDICATED MANUAL FINAL TOTAL FIELD (Requirement 5!) */}
            <div
              className={cn(
                'xl:col-span-4 p-3 rounded-2xl border space-y-2 transition',
                manualTotalPrice.trim() !== ''
                  ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-400 dark:border-amber-600'
                  : 'bg-blue-50/60 dark:bg-blue-950/20 border-blue-200/80 dark:border-blue-900/60',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  Ручна підсумкова сума ({currency})
                </label>
                {manualTotalPrice.trim() !== '' && (
                  <button
                    type="button"
                    onClick={() => setManualTotalPrice('')}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Повернути авто
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={manualTotalPrice}
                  onChange={(e) => setManualTotalPrice(e.target.value)}
                  placeholder={`Авто: ${autoDoctorPrice}`}
                  className="flex-1 h-10 px-3.5 rounded-xl text-base font-extrabold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-[var(--accent)]"
                />
                {manualTotalPrice.trim() !== '' && priceDiff !== 0 && (
                  <Badge color={priceDiff < 0 ? '#10B981' : '#F59E0B'} className="tabular-nums">
                    {priceDiff > 0 ? '+' : ''}
                    {formatMoney(priceDiff, currency)}
                  </Badge>
                )}
              </div>
            </div>

            {/* Adjustment Reason + Isolation Guarantee */}
            <div className="md:col-span-2 xl:col-span-12 flex flex-wrap items-center justify-between gap-3">
              <div className="flex-1 min-w-[240px]">
                <input
                  value={priceAdjustmentReason}
                  onChange={(e) => setPriceAdjustmentReason(e.target.value)}
                  placeholder="Коментар / причина зміни вартості (збережеться в історії наряду)..."
                  className="w-full h-9.5 px-3.5 rounded-xl text-xs bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                <Info className="w-3.5 h-3.5 accent-text shrink-0" />
                <span>Ручна сума діє лише для цього наряду і не змінює основний прайс лабораторії чи інших лікарів.</span>
              </div>
            </div>
          </div>
        )}

        {/* Lab Economics Breakdown (Owner / Admin) */}
        {canSeeFin && pricingPreview && (
          <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs sm:text-sm">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/50">
              <span className="text-[11px] text-slate-400 block">Оплата техніку</span>
              <strong className="font-display text-blue-600 dark:text-blue-400 tabular-nums">
                {formatMoney(pricingPreview.totalTechPay, currency)}
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/50">
              <span className="text-[11px] text-slate-400 block">Матеріали</span>
              <strong className="font-display text-amber-600 dark:text-amber-400 tabular-nums">
                {formatMoney(pricingPreview.totalMaterialCost, currency)}
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 text-right">
              <span className="text-[11px] text-slate-400 block">Прибуток лаб.</span>
              <strong className="font-display text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatMoney(pricingPreview.labProfit, currency)}
              </strong>
            </div>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* ANDROID / MOBILE FLOATING TOUCH DOCK WHEN TEETH ARE SELECTED      */}
      {/* ================================================================= */}
      {mobileTab === 'formula' && selectedTeeth.length > 0 && !mobileWorkSheetOpen && (
        <div className="xl:hidden fixed bottom-18 inset-x-3 z-30 animate-slideUp">
          <div className="rounded-3xl bg-[#1B2B4B] text-white p-3 shadow-2xl border border-white/10 flex items-center justify-between gap-2">
            <div className="min-w-0 pl-1">
              <div className="font-mono-num font-extrabold text-sm truncate">
                {formatToothRanges(selectedTeeth)}
              </div>
              <div className="text-[11px] text-slate-300">
                Обрано зубів: {selectedTeeth.length}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setMobileWorkSheetOpen(true)}
                className="h-10.5 px-4 rounded-full bg-blue-500 hover:bg-blue-400 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                <Plus className="w-4 h-4" /> Робота
              </button>
              {inspectedToothCode && workLabelByTooth[inspectedToothCode] && (
                <button
                  type="button"
                  onClick={() => startCopyFromTooth(inspectedToothCode)}
                  className="w-10.5 h-10.5 rounded-full bg-white/12 flex items-center justify-center cursor-pointer"
                  title="Копіювати"
                >
                  <Copy className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => removeAssignmentFromTeeth()}
                className="w-10.5 h-10.5 rounded-full bg-rose-500/25 text-rose-200 flex items-center justify-center cursor-pointer"
                title="Видалити призначення"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedTeeth([])}
                className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center cursor-pointer"
                title="Скинути"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ANDROID TOUCH SLIDE-UP WORK PICKER SHEET */}
      {mobileWorkSheetOpen && (
        <div
          className="xl:hidden fixed inset-0 z-50 flex items-end bg-slate-950/55 backdrop-blur-[2px] animate-fadeIn"
          onClick={() => setMobileWorkSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full app-canvas rounded-t-[28px] shadow-2xl max-h-[84vh] flex flex-col overflow-hidden animate-slideUp p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="font-display font-extrabold text-base text-slate-900 dark:text-white">
                  Призначити роботу на {formatToothRanges(selectedTeeth)}
                </div>
                <div className="text-xs text-slate-500">
                  Натисніть на потрібну конструкцію
                </div>
              </div>
              <IconCircleButton size="sm" onClick={() => setMobileWorkSheetOpen(false)}>
                <X className="w-4 h-4" />
              </IconCircleButton>
            </div>
            <WorkCatalogPanel
              categories={catalog}
              activeCategoryId={activeCategoryId}
              onCategoryChange={setActiveCategoryId}
              activeWorkId={activeWorkId}
              onActiveWorkChange={setActiveWorkId}
              onAssignWork={(w) => assignWorkToTeeth(w)}
              selectedTeethCount={selectedTeeth.length}
              currency={currency}
              canManageCatalog={canManageCatalog}
              compactMobile
            />
          </div>
        </div>
      )}

      {/* STICKY BOTTOM SAVE BAR */}
      <div className="fixed bottom-3 inset-x-3 lg:left-[274px] lg:right-6 z-25 flex justify-center pointer-events-none">
        <div className="pointer-events-auto w-full max-w-3xl surface-card border border-slate-200/80 dark:border-slate-700/80 shadow-[0_12px_34px_rgba(15,23,42,0.16)] rounded-full px-4 py-2 flex items-center justify-between gap-3">
          <div className="pl-1 min-w-0 flex items-center gap-3">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-400 font-semibold truncate">
                {items.length > 0
                  ? `${totalUnits} од. · ${items.length} поз.${manualTotalPrice.trim() !== '' ? ' · Ручна сума' : ''}`
                  : 'Додайте роботи'}
              </div>
              <div className="font-display font-extrabold text-base sm:text-lg tabular-nums text-slate-900 dark:text-white leading-tight">
                {formatMoney(finalDoctorPrice, currency)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const order: MobileTab[] = ['formula', 'works', 'details', 'pricing'];
                const nextTab = order[(order.indexOf(mobileTab) + 1) % order.length];
                setMobileTab(nextTab);
              }}
              className="xl:hidden h-10 px-3.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            >
              Далі <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <Button pill size="md" onClick={handleSubmit} disabled={saving}>
              <Check className="w-4 h-4" />
              <span>{saving ? 'Збереження...' : isEditing ? 'Зберегти' : 'Створити наряд'}</span>
            </Button>
          </div>
        </div>
      </div>

      {/* HOTKEYS HELP & CUSTOMIZATION MODAL */}
      <HotkeysHelpModal open={hotkeysModalOpen} onClose={() => setHotkeysModalOpen(false)} />

      {/* INLINE QUICK-CREATE MODALS */}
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
