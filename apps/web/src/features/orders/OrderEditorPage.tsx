import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft,
  Plus,
  Trash2,
  Zap,
  Check,
  Calendar,
  Undo2,
  Redo2,
  Layers,
  X,
  Clock,
  GitBranch,
  Link2,
  Wallet,
  Edit3,
  Sparkles,
} from 'lucide-react';
import {
  BRIDGE_COLOR_PALETTE,
  DEFAULT_BRIDGE_ROLES,
  DENTURE_WORKS,
  isDentureWorkType,
  type DentureWorkType,
  type ToothWorkOption,
  type ConstructionTypeOption,
  type BridgeRoleOption,
  DEFAULT_CONSTRUCTION_TYPES,
  DEFAULT_TOOTH_WORK_OPTIONS,
  PERMISSIONS,
  TOOTH_BY_FDI,
  VITA_SHADE_COLORS,
  formatToothRanges,
  formatConnectedGroupLabel,
  getConnectedGroupForTooth,
  getConnectedToothGroups,
  normalizeToothConnection,
  normalizeToothConnections,
  toothConnectionKey,
  type OrderWorkGroupMeta,
  type ToothAssignmentEntry,
  type ToothConnection,
  type ToothState,
} from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn, formatMoney, localizeDentalLabel, localizeDentalOptions, toInputDate } from '@/lib/format';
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
  DentalChart,
  VitaShadePicker,
  type ToothAnnotation,
  type ToothVisualInfo,
} from '@/features/tooth-chart/DentalChart';
import {
  ToothWorkModal,
  type ToothWorkModalSavePayload,
} from '@/features/tooth-chart/ToothWorkModal';
import { PhotoManager, type MediaItem } from '@/components/ui/PhotoManager';
import { QuickWorkPicker, ToothBrushSurface, type QuickBrush } from '@/features/tooth-chart/QuickToothAssignment';
import { DentureIllustration } from '@/features/tooth-chart/DentureIllustration';
import { DoctorFormModal } from '@/components/forms/DoctorFormModal';
import { EmployeeFormModal } from '@/components/forms/EmployeeFormModal';
import { toast } from 'sonner';
import { shadeHex, useCustomShades } from '@/lib/shades';
import { CustomShadesEditor } from '@/features/tooth-chart/CustomShadesEditor';

interface ConstructionDraft extends OrderWorkGroupMeta {
  manualTechPayText: string;
  assignedTechnicianId: string;
  notes: string;
}

interface WorkspaceSnapshot {
  constructions: ConstructionDraft[];
  toothConnections: ToothConnection[];
  toothShade: string;
}

type MobileTab = 'formula' | 'constructions' | 'details';

const QUICK_GROUP_COLORS = BRIDGE_COLOR_PALETTE;

function sortTeeth(entries: ToothAssignmentEntry[]): ToothAssignmentEntry[] {
  return [...entries].sort((a, b) => Number(a.toothCode) - Number(b.toothCode));
}

function hydrateConstructionsFromOrder(order: any): ConstructionDraft[] {
  const orderTeethMap = new Map<string, any>(
    (order?.teeth || []).map((t: any) => [String(t.toothCode), t]),
  );

  return (order?.items || []).map((it: any, idx: number) => {
    const meta = (it.metadata && typeof it.metadata === 'object' ? it.metadata : it.metadataJson || {}) as any;
    const rawPay =
      meta.manualTechPay !== undefined
        ? meta.manualTechPay
        : it.manualTechPay !== undefined
          ? it.manualTechPay
          : it.lineTechTotal != null && Number(it.lineTechTotal) > 0
            ? Number(it.lineTechTotal)
            : null;

    const codes: string[] = Array.isArray(it.toothCodes)
      ? it.toothCodes.map(String)
      : Array.isArray(it.toothCodesJson)
        ? it.toothCodesJson.map(String)
        : [];

    const hydratedTeeth: ToothAssignmentEntry[] =
      Array.isArray(meta.teeth) && meta.teeth.length > 0
        ? meta.teeth.map((t: any) => ({
            toothCode: String(t.toothCode),
            workTypeId: t.workTypeId || 'custom',
            workTypeName: localizeDentalLabel(t.workTypeName || it.titleSnapshot || 'Конструкція'),
            shortLabel: localizeDentalLabel(t.shortLabel || t.workTypeName || it.titleSnapshot || '').slice(0, 8),
            role: t.role || '',
            roleName: localizeDentalLabel(t.roleName || ''),
            color: t.color || meta.color,
            note: t.note || '',
          }))
        : codes.map((code) => {
            const ann = orderTeethMap.get(code);
            const role = ann?.state === 'abutment' ? 'abutment' : ann?.state === 'pontic' ? 'pontic' : '';
            return {
              toothCode: code,
              workTypeId: 'legacy',
              workTypeName: localizeDentalLabel(it.titleSnapshot || 'Конструкція'),
              shortLabel: localizeDentalLabel(it.titleSnapshot || '').slice(0, 8),
              role,
              roleName:
                role === 'abutment'
                  ? 'Опорний зуб'
                  : role === 'pontic'
                    ? 'Проміжний зуб (понтик)'
                    : '',
              color: ann?.colorHex || it.workItem?.defaultColor || QUICK_GROUP_COLORS[idx % QUICK_GROUP_COLORS.length],
              note: ann?.comment || '',
            };
          });

    const isBridge =
      meta.constructionType === 'bridge' ||
      hydratedTeeth.some((t) => t.role === 'abutment' || t.role === 'pontic');

    return {
      groupId: meta.groupId || it.id || `grp-${idx}-${Date.now()}`,
      groupName: localizeDentalLabel(meta.groupName || it.titleSnapshot || (isBridge ? `Міст №${idx + 1}` : 'Конструкція')),
      constructionType: meta.constructionType || (isBridge ? 'bridge' : 'single'),
      constructionTypeName:
        localizeDentalLabel(meta.constructionTypeName ||
          (isBridge ? 'Мостоподібна конструкція' : 'Одиночна коронка')),
      jaw: meta.jaw ?? null,
      dentureTeeth: Array.isArray(meta.dentureTeeth) ? meta.dentureTeeth.map(String) : undefined,
      bridgeNumber: meta.bridgeNumber ?? (isBridge ? idx + 1 : null),
      color:
        meta.color ||
        it.workItem?.defaultColor ||
        QUICK_GROUP_COLORS[idx % QUICK_GROUP_COLORS.length],
      teeth: sortTeeth(hydratedTeeth),
      manualTechPay: rawPay != null ? Number(rawPay) : null,
      manualTechPayText: rawPay != null ? String(rawPay) : '',
      assignedTechnicianId: it.assignedTechnicianId || '',
      notes: it.notes || '',
    };
  });
}

export const OrderEditorPage: React.FC = () => {
  const { id: editingId } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { activeLaboratory, can, activeMembership, preferences } = useAuthStore();
  const isDoctor = activeMembership?.roleCode === 'DOCTOR';
  const customToothColors = preferences.customToothColors || [];
  const currency = activeLaboratory?.defaultCurrency || 'UAH';
  const currencyLabel = currency === 'UAH' ? 'грн' : currency;
  const isEditing = Boolean(editingId);

  const [mobileTab, setMobileTab] = useState<MobileTab>('formula');
  const [worksOpen, setWorksOpen] = useState(false);
  const detailsRef = useRef<HTMLDivElement>(null);
  const constructionsRef = useRef<HTMLDivElement>(null);
  const totalPayRef = useRef<HTMLInputElement>(null);

  // Queries
  const { data: editingOrder, isError: orderLoadFailed } = useQuery({
    queryKey: ['order', editingId],
    queryFn: () => apiRequest(`/orders/${editingId}`),
    enabled: isEditing,
  });

  const { data: settingsData } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiRequest('/settings'),
  });

  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors'],
    queryFn: () => apiRequest('/doctors'),
  });

  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => apiRequest('/employees'),
    enabled: !isDoctor,
  });

  const { data: statuses = [] } = useQuery({
    queryKey: ['statuses'],
    queryFn: () => apiRequest('/orders/statuses'),
  });

  // Owner-configurable options from laboratory settings (with full defaults)
  const labConfig = settingsData?.config || activeLaboratory?.settings || {};
  const workOptions = useMemo<ToothWorkOption[]>(
    () =>
      Array.isArray(labConfig.toothWorkOptions) && labConfig.toothWorkOptions.length > 0
        ? localizeDentalOptions<ToothWorkOption>(labConfig.toothWorkOptions)
        : DEFAULT_TOOTH_WORK_OPTIONS,
    [labConfig.toothWorkOptions],
  );
  const constructionTypes = useMemo<ConstructionTypeOption[]>(
    () =>
      Array.isArray(labConfig.constructionTypes) && labConfig.constructionTypes.length > 0
        ? localizeDentalOptions<ConstructionTypeOption>(labConfig.constructionTypes)
        : DEFAULT_CONSTRUCTION_TYPES,
    [labConfig.constructionTypes],
  );
  const bridgeRoles = useMemo<BridgeRoleOption[]>(
    () =>
      Array.isArray(labConfig.bridgeRoles) && labConfig.bridgeRoles.length > 0
        ? localizeDentalOptions<BridgeRoleOption>(labConfig.bridgeRoles)
        : DEFAULT_BRIDGE_ROLES,
    [labConfig.bridgeRoles],
  );

  // Core Order Fields
  const [doctorId, setDoctorId] = useState(searchParams.get('doctorId') || '');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [nameChanged, setNameChanged] = useState(false);
  const patientName = [lastName.trim(), firstName.trim()].filter(Boolean).join(' ');
  const [toothShade, setToothShade] = useState('A2');
  const customShades = useCustomShades();
  // Several technicians per order; the first one is the main technician.
  const [technicianIds, setTechnicianIds] = useState<string[]>([]);
  const technicianId = technicianIds[0] || '';
  const addTechnician = (id: string) => {
    if (id) setTechnicianIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };
  const [statusId, setStatusId] = useState('');
  const [priority, setPriority] = useState<'low' | 'normal' | 'high' | 'urgent'>('normal');
  const [issuedDate, setIssuedDate] = useState(toInputDate(new Date()));
  const [dueDate, setDueDate] = useState(toInputDate(new Date(Date.now() + 5 * 86400000)));
  const [comment, setComment] = useState('');
  const [totalTechPayText, setTotalTechPayText] = useState('');
  const isPendingDoctorOrder = isEditing && editingOrder?.approvalStatus === 'pending';
  const isOrderTechPaid = isEditing && editingOrder?.techPayoutStatus === 'paid';
  const backTarget = isPendingDoctorOrder && can(PERMISSIONS.ORDERS_VIEW_ALL) ? '/orders/incoming' : '/orders';

  // Constructions, Crown Connections & Per-Tooth Assignments
  const [constructions, setConstructions] = useState<ConstructionDraft[]>([]);
  const [toothConnections, setToothConnections] = useState<ToothConnection[]>([]);
  const [connectOpen, setConnectOpen] = useState(false);
  const [pendingConnectTooth, setPendingConnectTooth] = useState<string | null>(null);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickPickerOpen, setQuickPickerOpen] = useState(false);
  const [quickBrush, setQuickBrush] = useState<QuickBrush | null>(null);
  const [activeToothModal, setActiveToothModal] = useState<string | null>(null);
  const [activeToothModalCodes, setActiveToothModalCodes] = useState<string[]>([]);
  const [highlightedGroupId, setHighlightedGroupId] = useState<string | null>(null);
  // Partial denture whose teeth are being picked directly on the tooth chart.
  const [dentureEditGroupId, setDentureEditGroupId] = useState<string | null>(null);
  const [editingGroupNameId, setEditingGroupNameId] = useState<string | null>(null);

  // Undo / Redo
  const [undoStack, setUndoStack] = useState<WorkspaceSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<WorkspaceSnapshot[]>([]);

  // Photos & Quick-create modals
  const [draftPhotos, setDraftPhotos] = useState<MediaItem[]>([]);
  const [doctorModal, setDoctorModal] = useState<{ open: boolean; initialName: string }>({
    open: false,
    initialName: '',
  });
  const [employeeModal, setEmployeeModal] = useState<{ open: boolean; initialName: string }>({
    open: false,
    initialName: '',
  });

  const [saving, setSaving] = useState(false);
  const [initialized, setInitialized] = useState(false);

  // Hydrate when editing or from query params
  useEffect(() => {
    if (isEditing && editingOrder && !initialized) {
      setDoctorId(editingOrder.doctorId || '');
      const [legacyLast = '', ...legacyFirst] = (editingOrder.patientName || '').trim().split(/\s+/);
      setFirstName(editingOrder.patientFirstName ?? legacyFirst.join(' '));
      setLastName(editingOrder.patientLastName ?? legacyLast);
      setToothShade(editingOrder.toothShade || 'A2');
      setTechnicianIds(
        Array.isArray(editingOrder.technicianIds) && editingOrder.technicianIds.length
          ? editingOrder.technicianIds
          : editingOrder.technicianId
            ? [editingOrder.technicianId]
            : [],
      );
      setStatusId(editingOrder.statusId || '');
      setPriority(editingOrder.priority || 'normal');
      setIssuedDate(toInputDate(editingOrder.issuedDate || editingOrder.createdAt));
      setDueDate(toInputDate(editingOrder.dueDate));
      setComment(editingOrder.comment || '');
      setTotalTechPayText(
        editingOrder.totalTechPay != null && Number(editingOrder.totalTechPay) > 0
          ? String(editingOrder.totalTechPay)
          : '',
      );
      setConstructions(hydrateConstructionsFromOrder(editingOrder));
      setToothConnections(normalizeToothConnections(editingOrder.toothConnections || []));
      setInitialized(true);
    } else if (!isEditing && !initialized) {
      if (statuses.length > 0 && !statusId) {
        setStatusId(statuses.find((s: any) => s.isInitial)?.id || statuses[0]?.id || '');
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
  }, [isEditing, editingOrder, doctors.length, statuses.length, initialized, searchParams]);

  // Undo / Redo helpers
  const cloneConstructions = (list: ConstructionDraft[]): ConstructionDraft[] =>
    list.map((c) => ({ ...c, teeth: c.teeth.map((t) => ({ ...t })) }));

  const pushUndoSnapshot = useCallback(() => {
    setUndoStack((prev) => [
      ...prev.slice(-29),
      {
        constructions: cloneConstructions(constructions),
        toothConnections: toothConnections.map((c) => ({ ...c })),
        toothShade,
      },
    ]);
    setRedoStack([]);
  }, [constructions, toothConnections, toothShade]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [
      ...r,
      {
        constructions: cloneConstructions(constructions),
        toothConnections: toothConnections.map((c) => ({ ...c })),
        toothShade,
      },
    ]);
    setUndoStack((u) => u.slice(0, -1));
    setConstructions(prev.constructions);
    setToothConnections(prev.toothConnections);
    setToothShade(prev.toothShade);
    toast.info('Дію скасовано');
  }, [undoStack, constructions, toothConnections, toothShade]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [
      ...u,
      {
        constructions: cloneConstructions(constructions),
        toothConnections: toothConnections.map((c) => ({ ...c })),
        toothShade,
      },
    ]);
    setRedoStack((r) => r.slice(0, -1));
    setConstructions(next.constructions);
    setToothConnections(next.toothConnections);
    setToothShade(next.toothShade);
    toast.info('Дію повторено');
  }, [redoStack, constructions, toothConnections, toothShade]);

  // Connected crown groups (multiple independent groups supported on both jaws)
  const connectedGroups = useMemo(
    () => getConnectedToothGroups(toothConnections),
    [toothConnections],
  );
  const activeConnectGroup = useMemo(
    () =>
      pendingConnectTooth
        ? getConnectedGroupForTooth(pendingConnectTooth, toothConnections)
        : [],
    [pendingConnectTooth, toothConnections],
  );
  const activeConnectGroupLinks = useMemo(() => {
    if (activeConnectGroup.length < 2) return [];
    const groupSet = new Set(activeConnectGroup);
    return toothConnections.filter((c) => groupSet.has(c.from) && groupSet.has(c.to));
  }, [activeConnectGroup, toothConnections]);

  const handleConnectToothTap = useCallback(
    (code: string) => {
      if (!pendingConnectTooth) {
        setPendingConnectTooth(code);
        return;
      }
      if (pendingConnectTooth === code) {
        setPendingConnectTooth(null);
        return;
      }
      const norm = normalizeToothConnection(pendingConnectTooth, code);
      if (!norm) {
        // Start a new anchor smoothly so users can easily build multiple independent groups
        setPendingConnectTooth(code);
        return;
      }
      const key = `${norm.from}-${norm.to}`;
      const exists = toothConnections.some((c) => `${c.from}-${c.to}` === key);
      if (!exists) {
        pushUndoSnapshot();
        setToothConnections((prev) => normalizeToothConnections([...prev, norm]));
      }
      setPendingConnectTooth(code);
    },
    [pendingConnectTooth, toothConnections, pushUndoSnapshot],
  );

  const handleConnectSequence = useCallback(
    (orderedCodes: string[]) => {
      if (orderedCodes.length < 2) {
        if (orderedCodes.length === 1) handleConnectToothTap(orderedCodes[0]);
        return;
      }
      const existingKeys = new Set(toothConnections.map((c) => `${c.from}-${c.to}`));
      const toAdd: ToothConnection[] = [];
      for (let i = 0; i < orderedCodes.length - 1; i++) {
        const norm = normalizeToothConnection(orderedCodes[i], orderedCodes[i + 1]);
        if (!norm) continue;
        const key = `${norm.from}-${norm.to}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          toAdd.push(norm);
        }
      }
      if (toAdd.length > 0) {
        pushUndoSnapshot();
        setToothConnections((prev) => normalizeToothConnections([...prev, ...toAdd]));
      }
      setPendingConnectTooth(orderedCodes[orderedCodes.length - 1]);
    },
    [toothConnections, pushUndoSnapshot, handleConnectToothTap],
  );

  const handleRemoveConnection = useCallback(
    (from: string, to: string) => {
      const targetKey = toothConnectionKey(from, to);
      if (!targetKey) return;
      if (!toothConnections.some((c) => toothConnectionKey(c.from, c.to) === targetKey)) return;
      pushUndoSnapshot();
      setToothConnections((prev) =>
        prev.filter((c) => toothConnectionKey(c.from, c.to) !== targetKey),
      );
      toast.info(`З'єднання ${targetKey} видалено`);
    },
    [toothConnections, pushUndoSnapshot],
  );

  const handleDisconnectGroup = useCallback(
    (groupCodes: string[]) => {
      if (groupCodes.length < 2) return;
      const groupSet = new Set(groupCodes);
      pushUndoSnapshot();
      setToothConnections((prev) =>
        prev.filter((c) => !(groupSet.has(c.from) && groupSet.has(c.to))),
      );
      if (pendingConnectTooth && groupSet.has(pendingConnectTooth)) {
        setPendingConnectTooth(null);
      }
      toast.info('Групу роз\'єднано · призначені роботи збережено');
    },
    [pushUndoSnapshot, pendingConnectTooth],
  );

  // Existing bridges in this order (multiple independent bridges supported!)
  const existingBridges = useMemo(
    () => constructions.filter((c) => c.constructionType === 'bridge'),
    [constructions],
  );

  // Map every assigned tooth -> its group & tooth entry
  const assignmentByTooth = useMemo(() => {
    const map = new Map<string, { group: ConstructionDraft; tooth: ToothAssignmentEntry }>();
    for (const grp of constructions) {
      for (const tooth of grp.teeth) {
        map.set(tooth.toothCode, { group: grp, tooth });
      }
    }
    return map;
  }, [constructions]);

  // Visual metadata passed to DentalChart (works across ALL 3 variants!)
  const { toothVisuals, workColorByTooth, workLabelByTooth, derivedAnnotations } = useMemo(() => {
    const visuals: Record<string, ToothVisualInfo> = {};
    const colorMap: Record<string, string> = {};
    const labelMap: Record<string, string> = {};
    const anns: ToothAnnotation[] = [];

    for (const grp of constructions) {
      const bridgeLabel =
        grp.constructionType === 'bridge' && grp.bridgeNumber
          ? `М${grp.bridgeNumber}`
          : undefined;
      for (const t of grp.teeth) {
        const col = t.color || grp.color || '#16A34A';
        const roleShort =
          t.role === 'abutment'
            ? 'Оп'
            : t.role === 'pontic'
              ? 'Понт'
              : undefined;
        visuals[t.toothCode] = {
          color: col,
          workLabel: `${t.workTypeName}${t.roleName ? ` · ${t.roleName}` : ''}`,
          shortLabel: t.shortLabel || t.workTypeName.slice(0, 6),
          bridgeLabel,
          role: t.role,
          roleShort,
          groupName: grp.groupName,
        };
        colorMap[t.toothCode] = col;
        labelMap[t.toothCode] = `${grp.groupName}: ${t.workTypeName}${t.roleName ? ` (${t.roleName})` : ''}`;
        const toothState: ToothState =
          t.role === 'abutment'
            ? 'abutment'
            : t.role === 'pontic'
              ? 'pontic'
              : 'present';
        anns.push({
          toothCode: t.toothCode,
          dentition: Number(t.toothCode) >= 50 ? 'primary' : 'permanent',
          state: toothState,
          colorHex: col,
          comment: t.note || undefined,
        });
      }
    }
    return {
      toothVisuals: visuals,
      workColorByTooth: colorMap,
      workLabelByTooth: labelMap,
      derivedAnnotations: anns,
    };
  }, [constructions]);

  // Save a tooth assignment (single or multi-swipe) from ToothWorkModal!
  const handleSaveToothAssignment = (payload: ToothWorkModalSavePayload) => {
    pushUndoSnapshot();
    const targetCodes =
      payload.toothCodes && payload.toothCodes.length > 0 ? payload.toothCodes : [payload.toothCode];
    const targetSet = new Set(targetCodes);
    const parsedPay =
      payload.manualTechPay !== '' ? Math.max(0, Number(payload.manualTechPay) || 0) : null;

    const makeEntry = (code: string): ToothAssignmentEntry => ({
      toothCode: code,
      workTypeId: payload.workTypeId,
      workTypeName: payload.workTypeName,
      shortLabel: payload.shortLabel,
      role: payload.role,
      roleName: payload.roleName,
      color: payload.color,
      note: payload.note,
    });

    setConstructions((prev) => {
      // 1. Remove targetCodes from any previous group (so each tooth belongs cleanly to one construction)
      let next = prev
        .map((grp) => {
          const remaining = grp.teeth.filter((t) => !targetSet.has(t.toothCode));
          return { ...grp, teeth: remaining };
        })
        .filter((grp) => grp.teeth.length > 0 || grp.constructionType === 'other' || isDentureWorkType(grp.constructionType));

      const entries = targetCodes.map(makeEntry);

      if (payload.constructionType === 'bridge') {
        if (payload.bridgeGroupId && payload.bridgeGroupId !== 'NEW_BRIDGE') {
          const targetIdx = next.findIndex((g) => g.groupId === payload.bridgeGroupId);
          if (targetIdx >= 0) {
            const target = next[targetIdx];
            next[targetIdx] = {
              ...target,
              teeth: sortTeeth([...target.teeth, ...entries]),
              manualTechPay: parsedPay !== null ? parsedPay : target.manualTechPay,
              manualTechPayText:
                payload.manualTechPay !== ''
                  ? payload.manualTechPay
                  : target.manualTechPayText,
            };
            return next;
          }
        }

        // Create a brand new independent bridge!
        const usedNums = next
          .filter((g) => g.constructionType === 'bridge')
          .map((g) => Number(g.bridgeNumber) || 0);
        const bridgeNumber = usedNums.length > 0 ? Math.max(...usedNums) + 1 : 1;
        next.push({
          groupId: `bridge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          groupName: `Міст №${bridgeNumber}`,
          constructionType: 'bridge',
          constructionTypeName: payload.constructionTypeName,
          bridgeNumber,
          color: payload.color,
          teeth: sortTeeth(entries),
          manualTechPay: parsedPay,
          manualTechPayText: payload.manualTechPay,
          assignedTechnicianId: '',
          notes: '',
        });
        return next;
      }

      // Single crown or other per-tooth construction -> own independent editable card per tooth
      for (const entry of entries) {
        next.push({
          groupId: `work-${entry.toothCode}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          groupName: `${payload.workTypeName} (зуб ${entry.toothCode})`,
          constructionType: payload.constructionType,
          constructionTypeName: payload.constructionTypeName,
          bridgeNumber: null,
          color: payload.color,
          teeth: [entry],
          manualTechPay: parsedPay,
          manualTechPayText: payload.manualTechPay,
          assignedTechnicianId: '',
          notes: payload.note,
        });
      }
      return next;
    });

    setActiveToothModal(null);
    setActiveToothModalCodes([]);
    toast.success(
      targetCodes.length > 1
        ? `Зуби ${formatToothRanges(targetCodes)}: призначено «${payload.workTypeName}»`
        : `Зуб ${payload.toothCode}: призначено «${payload.workTypeName}»`,
    );
  };

  // Completely clear a tooth assignment
  const handleClearTooth = (toothCode: string) => {
    pushUndoSnapshot();
    setConstructions((prev) =>
      prev
        .map((grp) => ({
          ...grp,
          teeth: grp.teeth.filter((t) => t.toothCode !== toothCode),
        }))
        .filter((grp) => grp.teeth.length > 0 || grp.constructionType === 'other' || isDentureWorkType(grp.constructionType)),
    );
    toast.success(`Призначення зуба ${toothCode} видалено`);
  };

  // Add or toggle a jaw-specific removable denture or standalone work
  const handleAddStandaloneWork = (type?: DentureWorkType, jaw?: 'upper' | 'lower', toggleIfSame = false) => {
    pushUndoSnapshot();
    const denture = type ? DENTURE_WORKS[type] : null;
    const resolvedJaw = type ? jaw || 'upper' : null;
    const jawSuffix = resolvedJaw === 'upper' ? 'верхня щелепа' : resolvedJaw === 'lower' ? 'нижня щелепа' : '';

    if (type && resolvedJaw) {
      const existingSame = constructions.find(
        (g) => g.constructionType === type && (g.jaw || 'upper') === resolvedJaw,
      );
      if (existingSame && toggleIfSame) {
        setConstructions((prev) => prev.filter((g) => g.groupId !== existingSame.groupId));
        toast.info(`Прибрано: ${existingSame.groupName}`);
        return;
      }
      if (existingSame) {
        setHighlightedGroupId(existingSame.groupId);
        setMobileTab('constructions');
        return;
      }
    }

    const color = denture?.color || QUICK_GROUP_COLORS[constructions.length % QUICK_GROUP_COLORS.length];
    const name = denture ? `${denture.name} (${jawSuffix})` : 'Інша конструкція';
    const newIdStr = `other-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setConstructions((prev) => {
      // If adding a denture for a specific jaw, replace another denture type on that same jaw (never touch opposite jaw or crowns!)
      const cleaned =
        type && resolvedJaw
          ? prev.filter(
              (g) =>
                !(
                  isDentureWorkType(g.constructionType) &&
                  (g.jaw || 'upper') === resolvedJaw
                ),
            )
          : prev;
      return [
        ...cleaned,
        {
          groupId: newIdStr,
          groupName: name,
          constructionType: type || 'other',
          constructionTypeName: denture?.name || name,
          jaw: resolvedJaw,
          dentureTeeth: type === 'partial-denture' ? [] : undefined,
          bridgeNumber: null,
          color,
          teeth: [],
          manualTechPay: null,
          manualTechPayText: '',
          assignedTechnicianId: '',
          notes: '',
        },
      ];
    });
    if (!type) setEditingGroupNameId(newIdStr);
    else {
      toast.success(`Додано: ${name}`);
      if (type === 'partial-denture') setDentureEditGroupId(newIdStr);
    }
  };

  const activeQuickBrush = quickOpen ? quickBrush : null;
  const activeWorkOptions = workOptions.filter((option) => option.isActive !== false);

  const applyQuickAssignment = (codes: string[], isTap: boolean) => {
    const brush = activeQuickBrush;
    if (!brush || codes.length === 0) return;
    const target = new Set(codes);
    const remove = brush === 'erase' ||
      (isTap && assignmentByTooth.get(codes[0])?.tooth.workTypeId === brush.id);

    const changed = codes.some((code) => {
      const assignment = assignmentByTooth.get(code);
      return remove ? Boolean(assignment) : assignment?.tooth.workTypeId !== brush.id;
    });
    if (!changed) return;

    const makeEntry = (toothCode: string, existing?: ToothAssignmentEntry): ToothAssignmentEntry => {
      if (brush === 'erase') throw new Error('Виберіть вид роботи');
      const role = existing?.role || (brush.defaultRole === 'none' ? '' : brush.defaultRole) || '';
      return {
        ...existing,
        toothCode,
        workTypeId: brush.id,
        workTypeName: brush.name,
        shortLabel: brush.shortLabel,
        color: brush.color,
        role,
        roleName: bridgeRoles.find((option) => option.code === role)?.name || '',
      };
    };

    const next: ConstructionDraft[] = [];
    for (const group of constructions) {
      const teeth = group.teeth.flatMap((tooth) => {
        if (!target.has(tooth.toothCode)) return [tooth];
        if (remove) return [];
        return [tooth.workTypeId === brush.id ? tooth : makeEntry(tooth.toothCode, tooth)];
      });
      if (teeth.length === 0 && group.teeth.length > 0) continue;
      const renamed = !remove && group.constructionType !== 'bridge' && group.teeth.length === 1 &&
        group.groupName === `${group.teeth[0].workTypeName} (зуб ${group.teeth[0].toothCode})`;
      next.push({
        ...group,
        groupName: renamed ? `${teeth[0].workTypeName} (зуб ${teeth[0].toothCode})` : group.groupName,
        color: renamed ? teeth[0].color || group.color : group.color,
        teeth,
      });
    }

    if (!remove) {
      const fresh = codes.filter((code) => !assignmentByTooth.has(code)).map((code) => makeEntry(code));
      const constructionType = brush.defaultConstructionType || 'single';
      const isBridge = constructionType === 'bridge';
      const bridgeNumber = isBridge ? Math.max(0, ...existingBridges.map((group) => group.bridgeNumber || 0)) + 1 : null;
      const groups = isBridge && fresh.length ? [fresh] : fresh.map((tooth) => [tooth]);
      for (const teeth of groups) {
        next.push({
          groupId: `quick-${teeth[0].toothCode}-${Date.now()}`,
          groupName: bridgeNumber ? `Міст №${bridgeNumber}` : `${brush.name} (зуб ${teeth[0].toothCode})`,
          constructionType,
          constructionTypeName: constructionTypes.find((type) => type.code === constructionType)?.name || brush.name,
          bridgeNumber,
          color: brush.color,
          teeth: sortTeeth(teeth),
          manualTechPay: null,
          manualTechPayText: '',
          assignedTechnicianId: '',
          notes: '',
        });
      }
    }

    pushUndoSnapshot();
    setConstructions(next);
  };

  const closeQuickAssignment = () => {
    setQuickOpen(false);
    setQuickPickerOpen(false);
  };

  const dentureEditGroup = dentureEditGroupId
    ? constructions.find((g) => g.groupId === dentureEditGroupId && g.constructionType === 'partial-denture') || null
    : null;

  /** Adds/removes teeth of the partial denture being edited; teeth of the other jaw are ignored. */
  const toggleDentureTeeth = (codes: string[], mode: 'toggle' | 'add') => {
    const grp = dentureEditGroup;
    if (!grp) return;
    const jaw = grp.jaw || 'upper';
    const isUpper = (code: string) => ['1', '2', '5', '6'].includes(code[0]);
    const own = codes.filter((code) => (jaw === 'upper' ? isUpper(code) : !isUpper(code)));
    if (own.length === 0) {
      toast.info(jaw === 'upper' ? 'Цей протез на верхній щелепі' : 'Цей протез на нижній щелепі');
      return;
    }
    const cur = new Set(grp.dentureTeeth || []);
    for (const code of own) {
      if (mode === 'toggle' && cur.has(code)) cur.delete(code);
      else cur.add(code);
    }
    setConstructions((prev) =>
      prev.map((g) =>
        g.groupId === grp.groupId
          ? { ...g, dentureTeeth: Array.from(cur).sort((a, b) => Number(a) - Number(b)) }
          : g,
      ),
    );
  };

  const updateGroup = (groupId: string, patch: Partial<ConstructionDraft>) => {
    setConstructions((prev) =>
      prev.map((g) => (g.groupId === groupId ? { ...g, ...patch } : g)),
    );
  };

  const deleteGroup = (groupId: string) => {
    pushUndoSnapshot();
    setConstructions((prev) => prev.filter((g) => g.groupId !== groupId));
    toast.success('Конструкцію видалено');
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

  const setQuickDueDays = (days: number) => {
    const baseMs = issuedDate ? new Date(issuedDate).getTime() : Date.now();
    setDueDate(toInputDate(new Date(baseMs + days * 86400000)));
  };

  const buildPayload = useCallback(() => {
    const writeName = !isEditing || nameChanged;
    const rawTotal = totalTechPayText.replace(',', '.').trim();
    const parsedTotal = rawTotal !== '' ? Number(rawTotal) : null;
    return {
      doctorId,
      ...(writeName ? { patientFirstName: firstName.trim(), patientLastName: lastName.trim() } : {}),
      toothShade,
      ...(isDoctor ? {} : { technicianId: technicianId || null, technicianIds }),
      ...(isDoctor || isPendingDoctorOrder ? {} : { statusId: statusId || undefined }),
      priority,
      issuedDate: new Date(issuedDate).toISOString(),
      dueDate: new Date(dueDate).toISOString(),
      comment,
      ...(isDoctor
        ? {}
        : {
            totalTechPay: parsedTotal != null && Number.isFinite(parsedTotal) && parsedTotal > 0 ? parsedTotal : rawTotal === '' ? '' : parsedTotal,
          }),
      version: editingOrder?.version,
      teeth: derivedAnnotations,
      toothConnections: normalizeToothConnections(toothConnections),
      items: constructions.map((grp) => {
        const parsedPay =
          !isDoctor && grp.manualTechPayText.trim() !== ''
            ? Math.max(0, Number(grp.manualTechPayText) || 0)
            : null;
        return {
          workItemId: null,
          titleSnapshot: grp.groupName.trim() || 'Конструкція',
          unit: grp.teeth.length > 0 ? 'tooth' : 'piece',
          quantity: grp.teeth.length > 0 ? grp.teeth.length : 1,
          toothCodes: grp.teeth.map((t) => t.toothCode),
          manualTechPay: parsedPay,
          assignedTechnicianId: isDoctor ? null : grp.assignedTechnicianId || technicianId || null,
          notes: grp.notes || null,
          metadata: {
            groupId: grp.groupId,
            groupName: grp.groupName.trim() || 'Конструкція',
            constructionType: grp.constructionType,
            constructionTypeName: grp.constructionTypeName,
            jaw: grp.jaw ?? null,
            dentureTeeth: grp.dentureTeeth,
            bridgeNumber: grp.bridgeNumber ?? null,
            color: grp.color,
            teeth: grp.teeth,
            manualTechPay: parsedPay,
          } satisfies OrderWorkGroupMeta,
        };
      }),
    };
  }, [
    isEditing,
    nameChanged,
    totalTechPayText,
    doctorId,
    firstName,
    lastName,
    toothShade,
    isDoctor,
    isPendingDoctorOrder,
    technicianId,
    technicianIds,
    statusId,
    priority,
    issuedDate,
    dueDate,
    comment,
    editingOrder,
    derivedAnnotations,
    toothConnections,
    constructions,
  ]);

  const handleSubmit = useCallback(async (opts?: { approveAfterSave?: boolean }) => {
    const approveAfterSave = Boolean(opts?.approveAfterSave);
    const writeName = !isEditing || nameChanged;
    const resolvedName = writeName ? patientName : editingOrder?.patientName;
    if ((writeName && !firstName.trim()) || !resolvedName) {
      toast.error('Вкажіть ім’я пацієнта');
      setMobileTab('details');
      detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!doctorId && !isDoctor) {
      toast.error('Виберіть лікаря');
      setMobileTab('details');
      detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (constructions.length === 0) {
      toast.error('Додайте до наряду щонайменше одну роботу');
      setMobileTab('formula');
      return;
    }

    const rawTotal = totalTechPayText.replace(',', '.').trim();
    const totalNum = Number(rawTotal);
    const hasTotalPay = rawTotal !== '';
    if (!isDoctor && hasTotalPay && (!Number.isFinite(totalNum) || totalNum <= 0)) {
      toast.error(`Вкажіть коректну загальну вартість роботи (${currencyLabel})`);
      setMobileTab('formula');
      setTimeout(() => {
        totalPayRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        totalPayRef.current?.focus();
      }, 60);
      return;
    }
    if (!isDoctor && approveAfterSave && !hasTotalPay) {
      toast.error(`Вкажіть загальну вартість роботи (${currencyLabel})`);
      setMobileTab('formula');
      setTimeout(() => {
        totalPayRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        totalPayRef.current?.focus();
      }, 60);
      return;
    }

    setSaving(true);
    try {
      const payload = buildPayload();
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

      if (approveAfterSave && saved?.id) {
        await apiRequest(`/orders/${saved.id}/approve`, {
          method: 'POST',
          body: { totalTechPay: totalNum },
        });
      }

      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['order', saved?.id] });
      queryClient.invalidateQueries({ queryKey: ['incoming-orders-count'] });
      queryClient.invalidateQueries({ queryKey: ['doctors'] });
      queryClient.invalidateQueries({ queryKey: ['doctor', doctorId] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });

      if (approveAfterSave) {
        toast.success(`Наряд ${saved.orderNumber || ''} схвалено і передано в роботу`);
        navigate(`/orders?open=${saved.id}`);
      } else if (isEditing) {
        toast.success(`Наряд ${saved.orderNumber || ''} оновлено`);
        navigate(isPendingDoctorOrder && can(PERMISSIONS.ORDERS_VIEW_ALL) ? `/orders/incoming?open=${saved.id}` : `/orders?open=${saved.id}`);
      } else if (isDoctor) {
        toast.success(`Наряд ${saved.orderNumber || ''} відправлено в лабораторію · очікує підтвердження`);
        navigate('/orders');
      } else {
        const q = new URLSearchParams({
          createdId: saved.id || '',
          createdNum: saved.orderNumber || '',
          createdPatient: saved.patientName || resolvedName,
        });
        navigate(`/orders?${q.toString()}`);
      }
    } catch (err: any) {
      toast.error(err.message || 'Не вдалося зберегти наряд');
    } finally {
      setSaving(false);
    }
  }, [
    patientName,
    doctorId,
    isDoctor,
    isPendingDoctorOrder,
    constructions,
    firstName,
    nameChanged,
    totalTechPayText,
    currencyLabel,
    buildPayload,
    editingOrder,
    isEditing,
    editingId,
    draftPhotos,
    can,
    queryClient,
    navigate,
  ]);

  // Ctrl+S / Ctrl+Z / Ctrl+Y shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSubmit();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSubmit, handleUndo, handleRedo]);

  const technicians = useMemo(
    () =>
      (employees as any[]).filter(
        (e) => e.role?.code === 'TECHNICIAN' || e.role?.code === 'OWNER' || e.role?.code === 'ADMIN',
      ),
    [employees],
  );

  const totalAssignedTeeth = assignmentByTooth.size;
  const activeModalAssignment = activeToothModal ? assignmentByTooth.get(activeToothModal) || null : null;

  if (isEditing && !initialized) {
    return (
      <div className="surface-card p-5 space-y-3" role="status">
        <p>{orderLoadFailed ? 'Не вдалося завантажити наряд' : 'Завантаження наряду…'}</p>
        {orderLoadFailed && <Button onClick={() => navigate('/orders')}>До нарядів</Button>}
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-28">
      {/* ================================================================= */}
      {/* TOP STICKY LIQUID GLASS TOOLBAR                                   */}
      {/* ================================================================= */}
      <div className="sticky top-0 lg:top-16 z-20 -mx-3 px-3 py-2.5 sm:mx-0 sm:px-0 liquid-glass-header flex flex-col gap-2.5 rounded-b-3xl sm:rounded-3xl">
        <div className="flex items-center justify-between gap-2.5 sm:px-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <IconCircleButton size="sm" onClick={() => navigate(backTarget)} title="Назад">
              <ChevronLeft className="w-5 h-5" />
            </IconCircleButton>
            <div className="min-w-0">
              <h1 className="font-display font-extrabold text-base sm:text-xl tracking-tight text-slate-900 dark:text-white truncate">
                {isEditing ? `Наряд ${editingOrder?.orderNumber || ''}` : 'Новий наряд'}
              </h1>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {patientName ? `Пацієнт: ${patientName}` : 'Виберіть зуб у формулі, щоб призначити роботу'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Скасувати дію (Ctrl+Z)"
              className="w-9 h-9 rounded-full surface-card border border-slate-200/80 dark:border-white/12 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-[var(--accent)] disabled:opacity-35 cursor-pointer transition"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Повторити дію (Ctrl+Y)"
              className="w-9 h-9 rounded-full surface-card border border-slate-200/80 dark:border-white/12 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-[var(--accent)] disabled:opacity-35 cursor-pointer transition"
            >
              <Redo2 className="w-4 h-4" />
            </button>

            {isPendingDoctorOrder && can(PERMISSIONS.ORDERS_VIEW_ALL) && (
              <Button
                pill
                size="md"
                onClick={() => handleSubmit({ approveAfterSave: true })}
                disabled={saving}
                className="hidden sm:inline-flex !bg-emerald-600 hover:!bg-emerald-700 !text-white"
              >
                <Check className="w-4 h-4" />
                <span>Схвалити наряд</span>
              </Button>
            )}
            <Button
              pill
              size="md"
              variant={isPendingDoctorOrder && can(PERMISSIONS.ORDERS_VIEW_ALL) ? 'outline' : 'primary'}
              onClick={() => handleSubmit()}
              disabled={saving}
              className="hidden sm:inline-flex"
            >
              <Check className="w-4 h-4" />
              <span>
                {saving
                  ? 'Збереження...'
                  : isEditing
                    ? 'Зберегти зміни'
                    : isDoctor
                      ? 'Відправити наряд у лабораторію'
                      : 'Зберегти наряд'}
              </span>
            </Button>
            <IconCircleButton
              active
              size="sm"
              onClick={() => handleSubmit()}
              disabled={saving}
              title={isDoctor && !isEditing ? 'Відправити наряд у лабораторію' : 'Зберегти наряд'}
              className="sm:hidden"
            >
              <Check className="w-4.5 h-4.5" />
            </IconCircleButton>
          </div>
        </div>

        {/* Mobile / Tablet Quick Tabs */}
        <div className="xl:hidden flex items-center gap-2">
          <SegmentedControl
            className="flex-1"
            value={mobileTab}
            onChange={(v) => setMobileTab(v as MobileTab)}
            options={[
              { id: 'formula', label: 'Формула', count: totalAssignedTeeth || undefined },
              { id: 'constructions', label: 'Роботи', count: constructions.length || undefined },
              { id: 'details', label: 'Деталі' },
            ]}
          />
        </div>
      </div>

      {/* Pending Doctor Order Review Banner */}
      {isPendingDoctorOrder && (
        <div className="rounded-2xl border border-amber-400/70 bg-amber-50/90 dark:bg-amber-950/35 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge color="#D97706">Очікує підтвердження</Badge>
              <span className="text-sm font-bold text-amber-950 dark:text-amber-100">
                Наряд від лікаря: {editingOrder?.doctor?.fullName || 'Лікар'}
              </span>
            </div>
            <p className="text-xs text-amber-800/85 dark:text-amber-200/80 mt-0.5">
              Перевірте й за потреби доповніть дані (технік, відтінок, зуби, конструкції, загальна вартість роботи), після чого натисніть «Схвалити наряд».
            </p>
          </div>
          {can(PERMISSIONS.ORDERS_VIEW_ALL) && (
            <Button
              pill
              size="sm"
              disabled={saving}
              onClick={() => handleSubmit({ approveAfterSave: true })}
              className="!bg-emerald-600 hover:!bg-emerald-700 !text-white shrink-0"
            >
              <Check className="w-4 h-4" />
              Схвалити наряд
            </Button>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TOP CONTEXT BAR: DOCTOR, PATIENT, TECHNICIAN, DATES               */}
      {/* ================================================================= */}
      <div
        ref={detailsRef}
        className={cn(
          'surface-card border border-slate-200/70 dark:border-white/10 p-3.5 sm:p-4 space-y-3',
          mobileTab !== 'details' && 'hidden xl:block',
        )}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-3 items-end">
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
                    + Додати
                  </button>
                )}
              </div>
              <SearchableSelect
                placeholder="Вибрати лікаря..."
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
                createLabel="Додати лікаря"
              />
            </div>
          )}

          <div className={cn('grid grid-cols-2 gap-2', isDoctor ? 'xl:col-span-6' : 'xl:col-span-4')}>
            <Input
              aria-label="Ім’я"
              label="Ім’я *"
              required
              autoComplete="off"
              value={firstName}
              onChange={(event) => {
                setFirstName(event.target.value);
                setNameChanged(true);
              }}
            />
            <Input
              aria-label="Прізвище"
              label="Прізвище"
              placeholder="Необов’язково"
              autoComplete="off"
              value={lastName}
              onChange={(event) => {
                setLastName(event.target.value);
                setNameChanged(true);
              }}
            />
          </div>

          {!isDoctor && (
          <div className="xl:col-span-2 space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {technicianIds.length > 1 ? `Техніки (${technicianIds.length})` : 'Технік'}
              </label>
              {can(PERMISSIONS.EMPLOYEES_MANAGE) && (
                <button
                  type="button"
                  onClick={() => setEmployeeModal({ open: true, initialName: '' })}
                  className="text-[11px] font-bold accent-text hover:underline cursor-pointer"
                >
                  + Додати
                </button>
              )}
            </div>
            {technicianIds.length > 0 && (
              <div className="flex flex-wrap gap-1 pb-0.5">
                {technicianIds.map((id, idx) => {
                  const emp = (employees as any[]).find((e: any) => e.id === id);
                  return (
                    <span
                      key={id}
                      title={idx === 0 ? 'Основний технік' : undefined}
                      className={cn(
                        'inline-flex items-center gap-1 max-w-full pl-2 pr-1 h-7 rounded-full text-[11px] font-bold border',
                        idx === 0
                          ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-slate-800 dark:text-white'
                          : 'border-slate-200 dark:border-white/15 bg-white/70 dark:bg-white/5 text-slate-700 dark:text-slate-200',
                      )}
                    >
                      <span className="truncate">{emp?.user?.fullName || 'Технік'}</span>
                      <button
                        type="button"
                        title="Прибрати техніка"
                        onClick={() => setTechnicianIds((prev) => prev.filter((x) => x !== id))}
                        className="w-5 h-5 rounded-full flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
            <SearchableSelect
              placeholder={technicianIds.length ? '+ Ще технік' : 'Не призначено'}
              value=""
              onChange={addTechnician}
              options={technicians
                .filter((e: any) => !technicianIds.includes(e.id))
                .map((e: any) => ({
                id: e.id,
                label: e.user.fullName,
                sublabel: e.position || e.role?.name,
              }))}
              onCreateNew={
                can(PERMISSIONS.EMPLOYEES_MANAGE)
                  ? (q) => setEmployeeModal({ open: true, initialName: q })
                  : undefined
              }
              createLabel="Додати техніка"
            />
          </div>
          )}

          <div className={cn('grid grid-cols-2 gap-2', isDoctor ? 'xl:col-span-6' : 'xl:col-span-3')}>
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Дата прийняття
              </label>
              <input
                type="date"
                value={issuedDate}
                onChange={(e) => setIssuedDate(e.target.value)}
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
                className="w-full h-10.5 px-2.5 radius-control text-xs font-bold bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400 mr-0.5">Термін:</span>
            {[2, 3, 5, 7, 10].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setQuickDueDays(d)}
                className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-600 dark:text-slate-300 cursor-pointer transition"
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
                  : 'bg-slate-100/80 dark:bg-white/10 border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:border-rose-400',
              )}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{priority === 'urgent' ? 'Терміновий ⚡' : 'Терміново?'}</span>
            </button>

          </div>
        </div>
      </div>

      {/* Mobile Compact Context Strip */}
      {mobileTab !== 'details' && (
        <button
          type="button"
          onClick={() => setMobileTab('details')}
          className="xl:hidden w-full surface-card border border-slate-200/70 dark:border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
              {patientName || 'Вказати ім’я пацієнта *'} ·{' '}
              {(doctors as any[]).find((d) => d.id === doctorId)?.fullName || 'Вибрати лікаря'}
            </div>
            <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
              <span>Прийнято: {issuedDate}</span>
              <span className="text-rose-500 font-semibold">Дедлайн: {dueDate}</span>
            </div>
          </div>
          <span className="text-xs font-bold accent-text shrink-0">Змінити</span>
        </button>
      )}

      {/* ================================================================= */}
      {/* MAIN 2-COLUMN WORKSPACE:                                          */}
      {/*   LEFT  (xl:7) — 3-Variant Interactive Dental Chart (Click->Popup)*/}
      {/*   RIGHT (xl:5) — Independent Constructions, Bridges & Manual Pay  */}
      {/* ================================================================= */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT: Interactive 3-Variant Dental Formula */}
        <div
          className={cn(
            'min-w-0 space-y-4',
            quickOpen ? 'xl:col-span-8' : 'xl:col-span-7',
            mobileTab !== 'formula' && 'hidden xl:block',
          )}
        >
          <div className="surface-card border border-slate-200/70 dark:border-white/10 p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-extrabold text-base sm:text-lg text-slate-900 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-4.5 h-4.5 accent-text" />
                  Зубна формула
                </h2>
                {activeQuickBrush && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activeQuickBrush === 'erase' ? 'Гумка' : activeQuickBrush.name} · Торкніться зуба або проведіть по формулі
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={connectOpen ? 'primary' : 'outline'}
                  aria-pressed={connectOpen}
                  onClick={() => {
                    setConnectOpen((prev) => {
                      const next = !prev;
                      if (next) setDentureEditGroupId(null);
                      return next;
                    });
                    setPendingConnectTooth(null);
                  }}
                >
                  <Link2 className="w-4 h-4" /> З'єднання
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={quickOpen ? 'primary' : 'outline'}
                  aria-expanded={quickOpen}
                  onClick={() => {
                    setConnectOpen(false);
                    setPendingConnectTooth(null);
                    if (window.matchMedia('(min-width: 80rem)').matches) {
                      if (quickOpen) closeQuickAssignment();
                      else setQuickOpen(true);
                    } else {
                      setQuickOpen(true);
                      setQuickPickerOpen(true);
                    }
                  }}
                >
                  <Zap className="w-4 h-4" /> Швидке призначення
                </Button>
                {quickOpen && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="xl:hidden"
                    onClick={closeQuickAssignment}
                  >
                    <X className="w-3.5 h-3.5" /> Завершити
                  </Button>
                )}
                <Badge color="#2AABEE">Призначено зубів: {totalAssignedTeeth}</Badge>
                {existingBridges.length > 0 && (
                  <Badge color="#16A34A">Мостів: {existingBridges.length}</Badge>
                )}
              </div>
            </div>

            {dentureEditGroup && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold border"
                style={{
                  borderColor: dentureEditGroup.color,
                  backgroundColor: `${dentureEditGroup.color}14`,
                }}
              >
                <span className="min-w-0">
                  <b>{dentureEditGroup.groupName}</b>: натискайте зуби{' '}
                  {(dentureEditGroup.jaw || 'upper') === 'upper' ? 'верхньої' : 'нижньої'} щелепи на формулі, які
                  замінює протез · обрано {dentureEditGroup.dentureTeeth?.length || 0}
                </span>
                <Button type="button" size="sm" pill onClick={() => setDentureEditGroupId(null)}>
                  <Check className="w-3.5 h-3.5" /> Готово
                </Button>
              </div>
            )}

            {connectOpen && !dentureEditGroup && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs border border-[var(--btn-bg)]/35 bg-[var(--btn-bg)]/8">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <Link2 className="w-3.5 h-3.5 shrink-0 text-[var(--btn-bg)]" />
                  {activeConnectGroup.length >= 2 ? (
                    <>
                      <span className="font-bold text-slate-800 dark:text-white">
                        Група {formatConnectedGroupLabel(activeConnectGroup)}:
                      </span>
                      {activeConnectGroupLinks.map((conn) => (
                        <button
                          key={`${conn.from}-${conn.to}`}
                          type="button"
                          onClick={() => handleRemoveConnection(conn.from, conn.to)}
                          title={`Видалити з'єднання ${conn.from}–${conn.to}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/15 font-mono-num font-bold text-[11px] text-slate-700 dark:text-slate-200 hover:border-rose-400 hover:text-rose-600 cursor-pointer transition"
                        >
                          <span>{conn.from}–{conn.to}</span>
                          <X className="w-3 h-3" />
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => handleDisconnectGroup(activeConnectGroup)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/12 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 font-bold text-[11px] cursor-pointer transition"
                      >
                        <Trash2 className="w-3 h-3" /> Роз'єднати групу
                      </button>
                    </>
                  ) : connectedGroups.length > 0 ? (
                    <>
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Групи ({connectedGroups.length}):
                      </span>
                      {connectedGroups.map((grp) => (
                        <span
                          key={grp.join('-')}
                          className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/15 text-[11px] font-bold"
                        >
                          <button
                            type="button"
                            onClick={() => setPendingConnectTooth(grp[0])}
                            className="font-mono-num text-slate-800 dark:text-slate-100 hover:accent-text cursor-pointer"
                            title="Виділити групу"
                          >
                            {formatConnectedGroupLabel(grp)}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDisconnectGroup(grp)}
                            title={`Роз'єднати групу ${formatConnectedGroupLabel(grp)}`}
                            className="p-0.5 rounded-full text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </>
                  ) : (
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Режим з'єднання: виберіть сусідні зуби на формулі або проведіть по них
                    </span>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setConnectOpen(false);
                    setPendingConnectTooth(null);
                  }}
                >
                  <Check className="w-3.5 h-3.5" /> Готово
                </Button>
              </div>
            )}

            <div className={cn('grid gap-3 min-w-0', quickOpen && 'xl:grid-cols-[minmax(0,1fr)_10.5rem]')}>
              <ToothBrushSurface enabled={Boolean(activeQuickBrush) && !dentureEditGroup && !connectOpen} onAssign={applyQuickAssignment}>
                {(preview) => (
                  <DentalChart
                    selectedTeeth={preview}
                    activeTooth={activeToothModal}
                    exactDentureTeeth
                    toothConnections={toothConnections}
                    connectMode={connectOpen && !dentureEditGroup}
                    pendingConnectTooth={pendingConnectTooth}
                    onConnectToothTap={handleConnectToothTap}
                    onConnectSequence={handleConnectSequence}
                    onConnectionRemove={handleRemoveConnection}
                    onToothClick={(code) => {
                      if (dentureEditGroup) {
                        toggleDentureTeeth([code], 'toggle');
                      } else if (activeQuickBrush) {
                        applyQuickAssignment([code], true);
                      } else {
                        setActiveToothModalCodes([code]);
                        setActiveToothModal(code);
                      }
                    }}
                    onMultiToothSelect={(codes) => {
                      if (dentureEditGroup) {
                        toggleDentureTeeth(codes, 'add');
                      } else if (activeQuickBrush) {
                        applyQuickAssignment(codes, false);
                      } else if (codes.length > 0) {
                        setActiveToothModalCodes(codes);
                        setActiveToothModal(codes[0]);
                      }
                    }}
                    annotations={derivedAnnotations}
                    workColorByTooth={workColorByTooth}
                    workLabelByTooth={workLabelByTooth}
                    toothVisuals={toothVisuals}
                    constructions={constructions}
                    onConstructionClick={(gid) => {
                      setHighlightedGroupId(gid);
                      setWorksOpen(true);
                      setMobileTab('constructions');
                      setTimeout(() => {
                        constructionsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                      }, 50);
                    }}
                  />
                )}
              </ToothBrushSurface>
              {quickOpen && (
                <QuickWorkPicker
                  options={activeWorkOptions}
                  customColors={customToothColors}
                  brush={quickBrush}
                  onChoose={(nextBrush) => {
                    setConnectOpen(false);
                    setPendingConnectTooth(null);
                    setQuickBrush(nextBrush);
                  }}
                  onDenture={(type, jaw) => handleAddStandaloneWork(type, jaw, false)}
                  onClose={closeQuickAssignment}
                  mobileOpen={quickPickerOpen}
                  onMobileClose={() => setQuickPickerOpen(false)}
                />
              )}
            </div>

            {/* Jaw-Specific Removable Dentures Bar (combinable with crowns/bridges on the other jaw!) */}
            <div className="pt-2.5 border-t border-slate-100 dark:border-white/10 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Знімні протези (окремо на верхню та нижню щелепу)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(['upper', 'lower'] as const).map((jaw) => {
                  const jawLabel = jaw === 'upper' ? 'Верхня щелепа' : 'Нижня щелепа';
                  return (
                    <div
                      key={jaw}
                      className="flex flex-wrap items-center gap-1.5 p-2 rounded-xl bg-slate-50/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10"
                    >
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mr-1">
                        {jawLabel}:
                      </span>
                      {(['full-denture', 'partial-denture'] as const).map((dType) => {
                        const activeDenture = constructions.find(
                          (g) =>
                            g.constructionType === dType &&
                            (g.jaw || (g.groupName.toLowerCase().includes('нижн') ? 'lower' : 'upper')) === jaw,
                        );
                        const dInfo = DENTURE_WORKS[dType];
                        return (
                          <button
                            key={dType}
                            type="button"
                            onClick={() => handleAddStandaloneWork(dType, jaw, true)}
                            style={
                              activeDenture
                                ? {
                                    backgroundColor: activeDenture.color || dInfo.color,
                                    borderColor: activeDenture.color || dInfo.color,
                                    color: '#FFFFFF',
                                  }
                                : undefined
                            }
                            className={cn(
                              'px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer',
                              activeDenture
                                ? 'shadow-xs'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-white/12 text-slate-700 dark:text-slate-200 hover:border-[var(--accent)]',
                            )}
                          >
                            {dType === 'full-denture' ? 'Повний' : 'Частковий'}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* VITA Shade Picker */}
          <div className="surface-card border border-slate-200/70 dark:border-white/10 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Відтінок зубів VITA
              </span>
              <span
                className="px-2.5 py-0.5 rounded-lg text-xs font-extrabold text-slate-900 border border-black/10"
                style={{ backgroundColor: shadeHex(toothShade, customShades) || '#F2D6A0' }}
              >
                {toothShade || 'Не вибрано'}
              </span>
            </div>
            <VitaShadePicker value={toothShade} onChange={setToothShade} />
            <CustomShadesEditor onPick={setToothShade} />
          </div>

          {/* Comment, Status & Photos / 3D STL — moved under VITA shade per layout reference */}
          <CollapsibleSection
            title="Коментар, статус, фото та STL"
            subtitle="Нотатки, фотопротокол і 3D-скани"
            defaultOpen={isEditing}
          >
            <div className="space-y-3.5">
              <Textarea
                rows={2}
                label="Коментар до наряду"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Побажання щодо форми, оклюзії, контактів або доставки…"
              />

              <div className={cn('grid gap-2.5', isDoctor || isPendingDoctorOrder ? 'grid-cols-1' : 'grid-cols-2')}>
                {isDoctor || isPendingDoctorOrder ? (
                  <div className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/60 px-3 py-2 rounded-xl">
                    <span className="font-semibold">Статус:</span>
                    <Badge color="#D97706">Очікує підтвердження</Badge>
                  </div>
                ) : (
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
                )}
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
                <label className="block text-xs font-semibold text-slate-500">Фото та STL</label>
                <PhotoManager
                  items={isEditing ? existingOrderPhotos : draftPhotos}
                  allowAllFiles
                  compact
                  emptyText="Фото з камери або STL-файл"
                  onAddFiles={handleAddPhotos}
                  onReplaceItem={handleReplacePhoto}
                  onDeleteItem={handleDeletePhoto}
                />
              </div>
            </div>
          </CollapsibleSection>

          {/* Total work cost (required for lab orders, hidden for doctors) */}
          {!isDoctor && (
            <div className="surface-card border border-slate-200/70 dark:border-white/10 p-4 space-y-2 border-l-4 border-l-emerald-500">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="order-total-tech-pay"
                  className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                >
                  <Wallet className="w-4 h-4 accent-text" />
                  Загальна вартість роботи ({currencyLabel})
                </label>
                {isOrderTechPaid && <Badge color="#10B981">Оплачено</Badge>}
              </div>
              <input
                ref={totalPayRef}
                id="order-total-tech-pay"
                type="number"
                min={0.01}
                step="any"
                disabled={isOrderTechPaid}
                value={totalTechPayText}
                onChange={(e) => setTotalTechPayText(e.target.value)}
                placeholder="Наприклад, 500"
                className="w-full h-11 px-3.5 rounded-xl text-base font-extrabold tabular-nums bg-white dark:bg-slate-950/90 border border-slate-200/90 dark:border-white/15 text-slate-900 dark:text-white placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent)] disabled:opacity-65"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Повна сума, яку лабораторія виплачує техніку (або всім технікам разом, якщо призначено 2 техніків) за весь наряд.
              </p>
            </div>
          )}
        </div>

        {/* RIGHT: Independent Constructions, Bridges & Manual Technician Payment (collapsed by default) */}
        <div
          ref={constructionsRef}
          className={cn(
            'min-w-0 space-y-4',
            quickOpen ? 'xl:col-span-4' : 'xl:col-span-5',
            mobileTab !== 'constructions' && 'hidden xl:block',
          )}
        >
          <CollapsibleSection
            title={isDoctor ? `Роботи (${constructions.length})` : `Роботи й оплата техніку (${constructions.length})`}
            subtitle={worksOpen ? 'Натисніть, щоб згорнути список робіт' : 'Натисніть, щоб розгорнути «Роботи»'}
            open={worksOpen}
            onOpenChange={setWorksOpen}
            trailing={
              !isDoctor ? (
                <div className="text-right">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Оплата техніку
                  </div>
                  <div className="text-xs font-extrabold tabular-nums text-blue-600 dark:text-blue-400">
                    {totalTechPayText.trim() && Number(totalTechPayText.replace(',', '.')) > 0
                      ? formatMoney(Number(totalTechPayText.replace(',', '.')), currency)
                      : 'Не вказано'}
                  </div>
                </div>
              ) : undefined
            }
          >
            <div className="space-y-3">
              <div className="flex justify-end">
                <Select
                  aria-label="Додати роботу без зубів"
                  value=""
                  onChange={(event) => {
                    const value = event.target.value;
                    if (!value) return;
                    if (value.includes(':')) {
                      const [dType, dJaw] = value.split(':') as [DentureWorkType, 'upper' | 'lower'];
                      if (isDentureWorkType(dType)) handleAddStandaloneWork(dType, dJaw, false);
                    } else {
                      handleAddStandaloneWork(isDentureWorkType(value) ? value : undefined);
                    }
                    setWorksOpen(true);
                  }}
                >
                  <option value="">Додати роботу</option>
                  <option value="full-denture:upper">Повний протез — Верхня щелепа</option>
                  <option value="full-denture:lower">Повний протез — Нижня щелепа</option>
                  <option value="partial-denture:upper">Частковий протез — Верхня щелепа</option>
                  <option value="partial-denture:lower">Частковий протез — Нижня щелепа</option>
                  <option value="other">Інша робота</option>
                </Select>
              </div>
            {constructions.length === 0 ? (
              <div className="p-7 text-center space-y-2.5">
                <div className="w-12 h-12 rounded-2xl accent-soft-bg accent-text mx-auto flex items-center justify-center">
                  <Layers className="w-6 h-6" />
                </div>
                <div className="font-display font-bold text-sm text-slate-800 dark:text-white">
                  Робіт ще немає
                </div>
                <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                  Виберіть зуб у формулі, щоб призначити роботу або додати його до моста.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/10">
                {constructions.map((grp) => {
                  const isHighlighted = highlightedGroupId === grp.groupId;
                  const isBridge = grp.constructionType === 'bridge';
                  return (
                    <div
                      key={grp.groupId}
                      style={{ borderLeftColor: grp.color }}
                      className={cn(
                        'p-4 space-y-3 border-l-4 transition-colors',
                        isHighlighted && 'bg-blue-500/5 dark:bg-blue-400/10',
                      )}
                    >
                      {/* Group Title + Color + Delete */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0 shadow-xs"
                            style={{ backgroundColor: grp.color }}
                          />
                          {editingGroupNameId === grp.groupId ? (
                            <input
                              autoFocus
                              value={grp.groupName}
                              onChange={(e) => updateGroup(grp.groupId, { groupName: e.target.value })}
                              onBlur={() => setEditingGroupNameId(null)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') setEditingGroupNameId(null);
                              }}
                              className="flex-1 h-8 px-2.5 rounded-xl text-sm font-bold bg-white dark:bg-slate-900 border border-[var(--accent)] focus:outline-none"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => setEditingGroupNameId(grp.groupId)}
                              className="font-display font-extrabold text-sm sm:text-base text-slate-900 dark:text-white truncate text-left inline-flex items-center gap-1.5 hover:accent-text cursor-pointer"
                              title="Перейменувати конструкцію"
                            >
                              <span className="truncate">{grp.groupName}</span>
                              <Edit3 className="w-3 h-3 opacity-45 shrink-0" />
                            </button>
                          )}
                          {isBridge && (
                            <Badge color={grp.color} className="text-[10px]">
                              <GitBranch className="w-2.5 h-2.5" /> Міст
                            </Badge>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {customToothColors.slice(0, 4).map((cc) => (
                            <button
                              key={cc.id}
                              type="button"
                              title={`Колір: ${cc.name}`}
                              onClick={() =>
                                updateGroup(grp.groupId, {
                                  color: cc.color,
                                  teeth: grp.teeth.map((tooth) => ({ ...tooth, color: cc.color })),
                                })
                              }
                              style={{ backgroundColor: cc.color }}
                              className={cn(
                                'w-4.5 h-4.5 rounded-full border border-white/60 cursor-pointer transition-transform hover:scale-110',
                                grp.color.toLowerCase() === cc.color.toLowerCase() && 'ring-2 ring-slate-900 dark:ring-white',
                              )}
                            />
                          ))}
                          <label
                            className="w-6.5 h-6.5 rounded-full border border-slate-300 dark:border-white/20 overflow-hidden cursor-pointer flex items-center justify-center"
                            title="Змінити колір конструкції"
                          >
                            <span
                              className="block w-full h-full"
                              style={{ backgroundColor: grp.color }}
                            />
                            <input
                              type="color"
                              value={grp.color}
                              onChange={(e) => updateGroup(grp.groupId, { color: e.target.value, teeth: grp.teeth.map((tooth) => ({ ...tooth, color: e.target.value })) })}
                              className="sr-only"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => deleteGroup(grp.groupId)}
                            className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer transition"
                            title="Видалити конструкцію"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <DentureIllustration type={grp.constructionType} />

                      {grp.constructionType === 'partial-denture' && (
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Зуби часткового протезу ({(grp.jaw || 'upper') === 'upper' ? 'Верхня щелепа' : 'Нижня щелепа'}):
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const opening = dentureEditGroupId !== grp.groupId;
                                if (opening) {
                                  setConnectOpen(false);
                                  setPendingConnectTooth(null);
                                }
                                setDentureEditGroupId(opening ? grp.groupId : null);
                                if (opening) setMobileTab('formula');
                              }}
                              className={cn(
                                'shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer transition',
                                dentureEditGroupId === grp.groupId
                                  ? 'text-white border-transparent'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[var(--accent)]',
                              )}
                              style={dentureEditGroupId === grp.groupId ? { backgroundColor: grp.color } : undefined}
                            >
                              {dentureEditGroupId === grp.groupId ? 'Готово' : 'Обрати на формулі'}
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {(
                              (grp.jaw || 'upper') === 'upper'
                                ? ['18', '17', '16', '15', '14', '13', '12', '11', '21', '22', '23', '24', '25', '26', '27', '28']
                                : ['48', '47', '46', '45', '44', '43', '42', '41', '31', '32', '33', '34', '35', '36', '37', '38']
                            ).map((tc) => {
                              const picked = (grp.dentureTeeth || []).includes(tc);
                              return (
                                <button
                                  key={tc}
                                  type="button"
                                  onClick={() => {
                                    const cur = new Set(grp.dentureTeeth || []);
                                    if (cur.has(tc)) cur.delete(tc);
                                    else cur.add(tc);
                                    updateGroup(grp.groupId, {
                                      dentureTeeth: Array.from(cur).sort((a, b) => Number(a) - Number(b)),
                                    });
                                  }}
                                  style={picked ? { backgroundColor: grp.color, borderColor: grp.color, color: '#fff' } : undefined}
                                  className={cn(
                                    'px-1.5 py-0.5 rounded-md text-[10px] font-mono-num font-bold border transition cursor-pointer',
                                    !picked && 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500',
                                  )}
                                >
                                  {tc}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Assigned Teeth List inside this Construction */}
                      {grp.teeth.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {grp.teeth.map((t) => (
                            <div
                              key={t.toothCode}
                              style={{
                                backgroundColor: `${grp.color}14`,
                                borderColor: `${grp.color}45`,
                              }}
                              className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-xl border text-xs"
                            >
                              <button
                                type="button"
                                onClick={() => setActiveToothModal(t.toothCode)}
                                className="inline-flex items-center gap-1.5 text-left cursor-pointer hover:opacity-80"
                                title="Змінити призначення зуба"
                              >
                                <span
                                  className="font-mono-num font-extrabold px-1.5 py-0.2 rounded-md text-white text-[11px]"
                                  style={{ backgroundColor: grp.color }}
                                >
                                  {t.toothCode}
                                </span>
                                <span className="font-semibold text-slate-800 dark:text-slate-100">
                                  {t.workTypeName}
                                </span>
                                {t.roleName && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-slate-900/10 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                                    {t.role === 'abutment' ? 'Опора' : t.role === 'pontic' ? 'Понтик' : t.roleName}
                                  </span>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleClearTooth(t.toothCode)}
                                className="p-0.5 rounded-full text-slate-400 hover:text-rose-500 cursor-pointer"
                                title={`Стерти призначення зуба ${t.toothCode}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* MANUAL TECHNICIAN PAYMENT INPUT (hidden for doctors) */}
                      {!isDoctor && (
                        <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                            <Wallet className="w-3.5 h-3.5 accent-text" />
                            Оплата техніку ({currency})
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={grp.manualTechPayText}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateGroup(grp.groupId, {
                                manualTechPayText: val,
                                manualTechPay: val.trim() !== '' ? Math.max(0, Number(val) || 0) : null,
                              });
                            }}
                            placeholder="Наприклад, 400"
                            className="w-full h-10 px-3 rounded-xl text-sm font-extrabold tabular-nums bg-white dark:bg-slate-950/90 border border-slate-200/90 dark:border-white/15 text-slate-900 dark:text-white placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent)]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            Технік для цієї роботи
                          </label>
                          <select
                            value={grp.assignedTechnicianId}
                            onChange={(e) =>
                              updateGroup(grp.groupId, { assignedTechnicianId: e.target.value })
                            }
                            className="w-full h-10 px-2.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-950/90 border border-slate-200/90 dark:border-white/15 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[var(--accent)]"
                          >
                            <option value="">За замовчуванням (основний технік)</option>
                            {[...technicians]
                              .sort(
                                (a: any, b: any) =>
                                  Number(!technicianIds.includes(a.id)) - Number(!technicianIds.includes(b.id)),
                              )
                              .map((e: any) => (
                                <option key={e.id} value={e.id}>
                                  {e.user.fullName}
                                  {technicianIds.includes(e.id) ? ' · у наряді' : ''}
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>

                      {grp.manualTechPayText.trim() !== '' && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between pt-0.5">
                          <span>Фіксована оплата техніку за роботу</span>
                          <span className="font-display font-extrabold text-sm text-blue-600 dark:text-blue-400 tabular-nums">
                            {formatMoney(Number(grp.manualTechPayText) || 0, currency)}
                          </span>
                        </div>
                      )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            </div>
          </CollapsibleSection>
        </div>
      </div>

      {/* ================================================================= */}
      {/* STICKY LIQUID GLASS BOTTOM SAVE BAR (No auto-summing of money!)   */}
      {/* ================================================================= */}
      <div className="fixed bottom-3 inset-x-3 lg:left-[286px] lg:right-6 z-25 flex justify-center pointer-events-none">
        <div className="pointer-events-auto w-full max-w-3xl liquid-glass-dock rounded-full px-4 py-2 flex items-center justify-between gap-3">
          <div className="pl-1.5 min-w-0">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold truncate">
              {constructions.length > 0
                ? `Конструкцій: ${constructions.length} · Зубів: ${totalAssignedTeeth}${existingBridges.length > 0 ? ` · Мостів: ${existingBridges.length}` : ''}`
                : 'Додайте роботи до наряду'}
            </div>
            <div className="text-xs font-bold text-slate-800 dark:text-white truncate">
              {!isDoctor && totalTechPayText.trim() && Number(totalTechPayText.replace(',', '.')) > 0
                ? `Всього до виплати: ${formatMoney(Number(totalTechPayText.replace(',', '.')), currency)}`
                : constructions.length > 0
                  ? constructions.map((c) => c.groupName).join(' · ')
                  : isDoctor
                    ? 'Перевірте дані та відправте в лабораторію'
                    : 'Вартість роботи не вказано'}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isPendingDoctorOrder && can(PERMISSIONS.ORDERS_VIEW_ALL) && (
              <Button
                pill
                size="md"
                onClick={() => handleSubmit({ approveAfterSave: true })}
                disabled={saving}
                className="!bg-emerald-600 hover:!bg-emerald-700 !text-white"
              >
                <Check className="w-4 h-4" />
                <span>Схвалити</span>
              </Button>
            )}
            <Button pill size="md" onClick={() => handleSubmit()} disabled={saving} className="shrink-0">
              <Check className="w-4 h-4" />
              <span>
                {saving
                  ? 'Збереження...'
                  : isEditing
                    ? 'Зберегти'
                    : isDoctor
                      ? 'Відправити наряд у лабораторію'
                      : 'Створити наряд'}
              </span>
            </Button>
          </div>
        </div>
      </div>

      {/* PER-TOOTH POPUP MODAL ("Яку роботу виконати?") */}
      <ToothWorkModal
        open={Boolean(activeToothModal)}
        toothCode={activeToothModal}
        toothCodes={activeToothModalCodes}
        existingAssignment={activeModalAssignment}
        existingBridges={existingBridges}
        workOptions={workOptions}
        constructionTypes={constructionTypes}
        bridgeRoles={bridgeRoles}
        currency={currency}
        onClose={() => {
          setActiveToothModal(null);
          setActiveToothModalCodes([]);
        }}
        onSave={handleSaveToothAssignment}
        onClearTooth={handleClearTooth}
      />

      {/* QUICK-CREATE MODALS */}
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
          if (emp?.id) addTechnician(emp.id);
        }}
      />
    </div>
  );
};
