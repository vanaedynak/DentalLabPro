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
  Wallet,
  Edit3,
  Sparkles,
} from 'lucide-react';
import {
  BRIDGE_COLOR_PALETTE,
  DEFAULT_BRIDGE_ROLES,
  DEFAULT_CONSTRUCTION_TYPES,
  DEFAULT_TOOTH_WORK_OPTIONS,
  PERMISSIONS,
  TOOTH_BY_FDI,
  VITA_SHADE_COLORS,
  formatToothRanges,
  type OrderWorkGroupMeta,
  type ToothAssignmentEntry,
  type ToothState,
} from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn, formatMoney, toInputDate } from '@/lib/format';
import {
  Badge,
  Button,
  CollapsibleSection,
  GroupedSection,
  IconCircleButton,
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
import { PatientFormModal } from '@/components/forms/PatientFormModal';
import { DoctorFormModal } from '@/components/forms/DoctorFormModal';
import { EmployeeFormModal } from '@/components/forms/EmployeeFormModal';
import { toast } from 'sonner';

interface ConstructionDraft extends OrderWorkGroupMeta {
  manualTechPayText: string;
  assignedTechnicianId: string;
  notes: string;
}

interface WorkspaceSnapshot {
  constructions: ConstructionDraft[];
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
            workTypeName: t.workTypeName || it.titleSnapshot || 'Конструкция',
            shortLabel: t.shortLabel || (t.workTypeName || it.titleSnapshot || '').slice(0, 8),
            role: t.role || '',
            roleName: t.roleName || '',
            color: t.color || meta.color,
            note: t.note || '',
          }))
        : codes.map((code) => {
            const ann = orderTeethMap.get(code);
            const role = ann?.state === 'abutment' ? 'abutment' : ann?.state === 'pontic' ? 'pontic' : '';
            return {
              toothCode: code,
              workTypeId: 'legacy',
              workTypeName: it.titleSnapshot || 'Конструкция',
              shortLabel: (it.titleSnapshot || '').slice(0, 8),
              role,
              roleName:
                role === 'abutment'
                  ? 'Опорный зуб'
                  : role === 'pontic'
                    ? 'Промежуточный зуб (понтик)'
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
      groupName: meta.groupName || it.titleSnapshot || (isBridge ? `Мост №${idx + 1}` : 'Конструкция'),
      constructionType: meta.constructionType || (isBridge ? 'bridge' : 'single'),
      constructionTypeName:
        meta.constructionTypeName ||
        (isBridge ? 'Мостовидная конструкция' : 'Одиночная коронка'),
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

  const { activeLaboratory, can, activeMembership } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';
  const isEditing = Boolean(editingId);

  const [mobileTab, setMobileTab] = useState<MobileTab>('formula');
  const detailsRef = useRef<HTMLDivElement>(null);
  const constructionsRef = useRef<HTMLDivElement>(null);

  // Queries
  const { data: editingOrder } = useQuery({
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

  const { data: patients = [] } = useQuery({
    queryKey: ['patients'],
    queryFn: () => apiRequest('/patients'),
  });

  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => apiRequest('/employees'),
  });

  const { data: statuses = [] } = useQuery({
    queryKey: ['statuses'],
    queryFn: () => apiRequest('/orders/statuses'),
  });

  // Owner-configurable options from laboratory settings (with full defaults)
  const labConfig = settingsData?.config || activeLaboratory?.settings || {};
  const workOptions = useMemo(
    () =>
      Array.isArray(labConfig.toothWorkOptions) && labConfig.toothWorkOptions.length > 0
        ? labConfig.toothWorkOptions
        : DEFAULT_TOOTH_WORK_OPTIONS,
    [labConfig.toothWorkOptions],
  );
  const constructionTypes = useMemo(
    () =>
      Array.isArray(labConfig.constructionTypes) && labConfig.constructionTypes.length > 0
        ? labConfig.constructionTypes
        : DEFAULT_CONSTRUCTION_TYPES,
    [labConfig.constructionTypes],
  );
  const bridgeRoles = useMemo(
    () =>
      Array.isArray(labConfig.bridgeRoles) && labConfig.bridgeRoles.length > 0
        ? labConfig.bridgeRoles
        : DEFAULT_BRIDGE_ROLES,
    [labConfig.bridgeRoles],
  );

  // Core Order Fields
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

  // Constructions & Per-Tooth Assignments
  const [constructions, setConstructions] = useState<ConstructionDraft[]>([]);
  const [activeToothModal, setActiveToothModal] = useState<string | null>(null);
  const [highlightedGroupId, setHighlightedGroupId] = useState<string | null>(null);
  const [editingGroupNameId, setEditingGroupNameId] = useState<string | null>(null);

  // Undo / Redo
  const [undoStack, setUndoStack] = useState<WorkspaceSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<WorkspaceSnapshot[]>([]);

  // Photos & Quick-create modals
  const [draftPhotos, setDraftPhotos] = useState<MediaItem[]>([]);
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

  const [saving, setSaving] = useState(false);
  const [initialized, setInitialized] = useState(false);

  // Hydrate when editing or from query params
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
      setConstructions(hydrateConstructionsFromOrder(editingOrder));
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

  // Undo / Redo helpers
  const cloneConstructions = (list: ConstructionDraft[]): ConstructionDraft[] =>
    list.map((c) => ({ ...c, teeth: c.teeth.map((t) => ({ ...t })) }));

  const pushUndoSnapshot = useCallback(() => {
    setUndoStack((prev) => [
      ...prev.slice(-29),
      { constructions: cloneConstructions(constructions), toothShade },
    ]);
    setRedoStack([]);
  }, [constructions, toothShade]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, { constructions: cloneConstructions(constructions), toothShade }]);
    setUndoStack((u) => u.slice(0, -1));
    setConstructions(prev.constructions);
    setToothShade(prev.toothShade);
    toast.info('Действие отменено');
  }, [undoStack, constructions, toothShade]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, { constructions: cloneConstructions(constructions), toothShade }]);
    setRedoStack((r) => r.slice(0, -1));
    setConstructions(next.constructions);
    setToothShade(next.toothShade);
    toast.info('Действие повторено');
  }, [redoStack, constructions, toothShade]);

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
        const col = grp.color || t.color || '#16A34A';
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

  // Save a tooth assignment from ToothWorkModal!
  const handleSaveToothAssignment = (payload: ToothWorkModalSavePayload) => {
    pushUndoSnapshot();
    const parsedPay =
      payload.manualTechPay !== '' ? Math.max(0, Number(payload.manualTechPay) || 0) : null;

    const newEntry: ToothAssignmentEntry = {
      toothCode: payload.toothCode,
      workTypeId: payload.workTypeId,
      workTypeName: payload.workTypeName,
      shortLabel: payload.shortLabel,
      role: payload.role,
      roleName: payload.roleName,
      color: payload.color,
      note: payload.note,
    };

    setConstructions((prev) => {
      // 1. Remove toothCode from any previous group (so a tooth belongs cleanly to one construction)
      let next = prev
        .map((grp) => {
          const remaining = grp.teeth.filter((t) => t.toothCode !== payload.toothCode);
          return { ...grp, teeth: remaining };
        })
        .filter((grp) => grp.teeth.length > 0 || grp.constructionType === 'other');

      if (payload.constructionType === 'bridge') {
        if (payload.bridgeGroupId && payload.bridgeGroupId !== 'NEW_BRIDGE') {
          const targetIdx = next.findIndex((g) => g.groupId === payload.bridgeGroupId);
          if (targetIdx >= 0) {
            const target = next[targetIdx];
            next[targetIdx] = {
              ...target,
              teeth: sortTeeth([...target.teeth, newEntry]),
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
          groupName: `Мост №${bridgeNumber}`,
          constructionType: 'bridge',
          constructionTypeName: payload.constructionTypeName,
          bridgeNumber,
          color: payload.color,
          teeth: [newEntry],
          manualTechPay: parsedPay,
          manualTechPayText: payload.manualTechPay,
          assignedTechnicianId: '',
          notes: '',
        });
        return next;
      }

      // Single crown or other per-tooth construction -> own independent editable card!
      next.push({
        groupId: `work-${payload.toothCode}-${Date.now()}`,
        groupName: `${payload.workTypeName} (зуб ${payload.toothCode})`,
        constructionType: payload.constructionType,
        constructionTypeName: payload.constructionTypeName,
        bridgeNumber: null,
        color: payload.color,
        teeth: [newEntry],
        manualTechPay: parsedPay,
        manualTechPayText: payload.manualTechPay,
        assignedTechnicianId: '',
        notes: payload.note,
      });
      return next;
    });

    setActiveToothModal(null);
    toast.success(`Зуб ${payload.toothCode}: назначено «${payload.workTypeName}»`);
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
        .filter((grp) => grp.teeth.length > 0 || grp.constructionType === 'other'),
    );
    toast.success(`Назначение зуба ${toothCode} очищено`);
  };

  // Add a non-tooth work manually (e.g. removable denture / splint / repair)
  const handleAddStandaloneWork = () => {
    pushUndoSnapshot();
    const color = QUICK_GROUP_COLORS[constructions.length % QUICK_GROUP_COLORS.length];
    const newIdStr = `other-${Date.now()}`;
    setConstructions((prev) => [
      ...prev,
      {
        groupId: newIdStr,
        groupName: 'Другая конструкция',
        constructionType: 'other',
        constructionTypeName: 'Другая конструкция',
        bridgeNumber: null,
        color,
        teeth: [],
        manualTechPay: null,
        manualTechPayText: '',
        assignedTechnicianId: '',
        notes: '',
      },
    ]);
    setEditingGroupNameId(newIdStr);
  };

  const updateGroup = (groupId: string, patch: Partial<ConstructionDraft>) => {
    setConstructions((prev) =>
      prev.map((g) => (g.groupId === groupId ? { ...g, ...patch } : g)),
    );
  };

  const deleteGroup = (groupId: string) => {
    pushUndoSnapshot();
    setConstructions((prev) => prev.filter((g) => g.groupId !== groupId));
    toast.success('Конструкцию удалено');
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
      toast.success(`Добавлено файлов: ${files.length}`);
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
      toast.success('Файл удалён');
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

  const setQuickDueDays = (days: number) => {
    const baseMs = issuedDate ? new Date(issuedDate).getTime() : Date.now();
    setDueDate(toInputDate(new Date(baseMs + days * 86400000)));
  };

  const handleSubmit = useCallback(async () => {
    const resolvedName = patientName.trim();
    if (!resolvedName) {
      toast.error('Укажите ФИО пациента');
      setMobileTab('details');
      detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!doctorId && activeMembership?.roleCode !== 'DOCTOR') {
      toast.error('Выберите врача');
      setMobileTab('details');
      detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (constructions.length === 0) {
      toast.error('Нажмите на зубы на формуле и назначьте хотя бы одну конструкцию');
      setMobileTab('formula');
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
        version: editingOrder?.version,
        teeth: derivedAnnotations,
        items: constructions.map((grp) => {
          const parsedPay =
            grp.manualTechPayText.trim() !== ''
              ? Math.max(0, Number(grp.manualTechPayText) || 0)
              : null;
          return {
            workItemId: null,
            titleSnapshot: grp.groupName.trim() || 'Конструкция',
            unit: grp.teeth.length > 0 ? 'tooth' : 'piece',
            quantity: grp.teeth.length > 0 ? grp.teeth.length : 1,
            toothCodes: grp.teeth.map((t) => t.toothCode),
            manualTechPay: parsedPay,
            assignedTechnicianId: grp.assignedTechnicianId || technicianId || null,
            notes: grp.notes || null,
            metadata: {
              groupId: grp.groupId,
              groupName: grp.groupName.trim() || 'Конструкция',
              constructionType: grp.constructionType,
              constructionTypeName: grp.constructionTypeName,
              bridgeNumber: grp.bridgeNumber ?? null,
              color: grp.color,
              teeth: grp.teeth,
              manualTechPay: parsedPay,
            } satisfies OrderWorkGroupMeta,
          };
        }),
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
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      if (isEditing) {
        toast.success(`Наряд ${saved.orderNumber || ''} обновлён`);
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
      toast.error(err.message || 'Ошибка сохранения наряда');
    } finally {
      setSaving(false);
    }
  }, [
    patientName,
    doctorId,
    activeMembership,
    constructions,
    patientId,
    patientAge,
    toothShade,
    technicianId,
    statusId,
    priority,
    issuedDate,
    dueDate,
    comment,
    editingOrder,
    derivedAnnotations,
    isEditing,
    editingId,
    draftPhotos,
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

  return (
    <div className="space-y-4 pb-28">
      {/* ================================================================= */}
      {/* TOP STICKY LIQUID GLASS TOOLBAR                                   */}
      {/* ================================================================= */}
      <div className="sticky top-0 lg:top-16 z-20 -mx-3 px-3 py-2.5 sm:mx-0 sm:px-0 liquid-glass-header flex flex-col gap-2.5 rounded-b-3xl sm:rounded-3xl">
        <div className="flex items-center justify-between gap-2.5 sm:px-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <IconCircleButton size="sm" onClick={() => navigate('/orders')} title="Назад к нарядам">
              <ChevronLeft className="w-5 h-5" />
            </IconCircleButton>
            <div className="min-w-0">
              <h1 className="font-display font-extrabold text-base sm:text-xl tracking-tight text-slate-900 dark:text-white truncate">
                {isEditing ? `Наряд ${editingOrder?.orderNumber || ''}` : 'Новый наряд'}
              </h1>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {patientName ? `Пациент: ${patientName}` : 'Нажмите на любой зуб на формуле, чтобы назначить работу'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Отменить (Ctrl+Z)"
              className="w-9 h-9 rounded-full surface-card border border-slate-200/80 dark:border-white/12 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-[var(--accent)] disabled:opacity-35 cursor-pointer transition"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Повторить (Ctrl+Y)"
              className="w-9 h-9 rounded-full surface-card border border-slate-200/80 dark:border-white/12 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-[var(--accent)] disabled:opacity-35 cursor-pointer transition"
            >
              <Redo2 className="w-4 h-4" />
            </button>

            <Button
              pill
              size="md"
              onClick={handleSubmit}
              disabled={saving}
              className="hidden sm:inline-flex"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'Сохранение...' : isEditing ? 'Сохранить изменения' : 'Сохранить наряд'}</span>
            </Button>
            <IconCircleButton
              active
              size="sm"
              onClick={handleSubmit}
              disabled={saving}
              title="Сохранить наряд"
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
              { id: 'constructions', label: 'Конструкции', count: constructions.length || undefined },
              { id: 'details', label: 'Детали' },
            ]}
          />
        </div>
      </div>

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
                  Врач *
                </label>
                {can(PERMISSIONS.DOCTORS_MANAGE) && (
                  <button
                    type="button"
                    onClick={() => setDoctorModal({ open: true, initialName: '' })}
                    className="text-[11px] font-bold accent-text hover:underline cursor-pointer"
                  >
                    + Новый
                  </button>
                )}
              </div>
              <SearchableSelect
                placeholder="Выбрать врача..."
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
                createLabel="Добавить нового врача"
              />
            </div>
          )}

          <div className="xl:col-span-4 space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Пациент *
              </label>
              <button
                type="button"
                onClick={() => setPatientModal({ open: true, initialName: patientName })}
                className="text-[11px] font-bold accent-text hover:underline cursor-pointer"
              >
                + Новый пациент
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <SearchableSelect
                placeholder="Поиск в базе..."
                value={patientId}
                onChange={handleSelectPatient}
                options={(patients as any[]).map((p) => ({
                  id: p.id,
                  label: p.fullName,
                  sublabel: p.phone || (p.age ? `${p.age} лет` : undefined),
                  meta: p.doctor?.fullName,
                }))}
                onCreateNew={(q) => setPatientModal({ open: true, initialName: q })}
                createLabel="Добавить нового пациента"
                allowEmpty
                emptyLabel="Ввести имя вручную"
              />
              <input
                value={patientName}
                onChange={(e) => {
                  setPatientName(e.target.value);
                  if (patientId) setPatientId('');
                }}
                placeholder="ФИО пациента *"
                className="w-full h-10.5 px-3.5 radius-control text-sm bg-white dark:bg-slate-950/90 border border-slate-200/90 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          <div className="xl:col-span-2 space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Техник
              </label>
              {can(PERMISSIONS.EMPLOYEES_MANAGE) && (
                <button
                  type="button"
                  onClick={() => setEmployeeModal({ open: true, initialName: '' })}
                  className="text-[11px] font-bold accent-text hover:underline cursor-pointer"
                >
                  + Новый
                </button>
              )}
            </div>
            <SearchableSelect
              placeholder="Не назначен"
              value={technicianId}
              onChange={setTechnicianId}
              allowEmpty
              emptyLabel="Не назначен"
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
              createLabel="Добавить нового техника"
            />
          </div>

          <div className="xl:col-span-3 grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Дата приёма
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
            <span className="text-[11px] font-semibold text-slate-400 mr-0.5">Срок:</span>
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
              <span>{priority === 'urgent' ? 'Срочный ⚡' : 'Срочно?'}</span>
            </button>

            <input
              type="number"
              min={1}
              max={120}
              value={patientAge}
              onChange={(e) => setPatientAge(e.target.value)}
              placeholder="Возраст"
              className="w-20 h-7.5 px-2.5 rounded-full text-xs bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-center"
            />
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
              {patientName || 'Указать пациента *'} ·{' '}
              {(doctors as any[]).find((d) => d.id === doctorId)?.fullName || 'Выбрать врача'}
            </div>
            <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
              <span>Приём: {issuedDate}</span>
              <span className="text-rose-500 font-semibold">Дедлайн: {dueDate}</span>
            </div>
          </div>
          <span className="text-xs font-bold accent-text shrink-0">Изменить</span>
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
            'xl:col-span-7 space-y-4',
            mobileTab !== 'formula' && 'hidden xl:block',
          )}
        >
          <div className="surface-card border border-slate-200/70 dark:border-white/10 p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-extrabold text-base sm:text-lg text-slate-900 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-4.5 h-4.5 accent-text" />
                  Зубная формула
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Нажмите на конкретный зуб — откроется окно «Что будет изготовлено?»
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge color="#2AABEE">Назначено зубов: {totalAssignedTeeth}</Badge>
                {existingBridges.length > 0 && (
                  <Badge color="#16A34A">Мостов: {existingBridges.length}</Badge>
                )}
              </div>
            </div>

            <DentalChart
              selectedTeeth={[]}
              activeTooth={activeToothModal}
              onToothClick={(code) => setActiveToothModal(code)}
              annotations={derivedAnnotations}
              workColorByTooth={workColorByTooth}
              workLabelByTooth={workLabelByTooth}
              toothVisuals={toothVisuals}
              constructions={constructions}
              onConstructionClick={(gid) => {
                setHighlightedGroupId(gid);
                setMobileTab('constructions');
                setTimeout(() => {
                  constructionsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }, 50);
              }}
            />
          </div>

          {/* VITA Shade Picker */}
          <div className="surface-card border border-slate-200/70 dark:border-white/10 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Оттенок зубов VITA
              </span>
              <span
                className="px-2.5 py-0.5 rounded-lg text-xs font-extrabold text-slate-900 border border-black/10"
                style={{ backgroundColor: VITA_SHADE_COLORS[toothShade] || '#F2D6A0' }}
              >
                {toothShade || 'Не выбран'}
              </span>
            </div>
            <VitaShadePicker value={toothShade} onChange={setToothShade} />
          </div>
        </div>

        {/* RIGHT: Independent Constructions, Bridges & Manual Technician Payment */}
        <div
          ref={constructionsRef}
          className={cn(
            'xl:col-span-5 space-y-4',
            mobileTab !== 'constructions' && 'hidden xl:block',
          )}
        >
          <GroupedSection
            title={`Конструкции и оплата технику (${constructions.length})`}
            action={
              <button
                type="button"
                onClick={handleAddStandaloneWork}
                className="inline-flex items-center gap-1 text-xs font-bold accent-text hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Другая работа
              </button>
            }
          >
            {constructions.length === 0 ? (
              <div className="p-7 text-center space-y-2.5">
                <div className="w-12 h-12 rounded-2xl accent-soft-bg accent-text mx-auto flex items-center justify-center">
                  <Layers className="w-6 h-6" />
                </div>
                <div className="font-display font-bold text-sm text-slate-800 dark:text-white">
                  Работы ещё не назначены
                </div>
                <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                  Нажмите на любой зуб на зубной формуле, чтобы выбрать конструкцию, объединить зубы в один или несколько мостов и указать оплату технику вручную.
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
                              title="Нажмите, чтобы переименовать конструкцию"
                            >
                              <span className="truncate">{grp.groupName}</span>
                              <Edit3 className="w-3 h-3 opacity-45 shrink-0" />
                            </button>
                          )}
                          {isBridge && (
                            <Badge color={grp.color} className="text-[10px]">
                              <GitBranch className="w-2.5 h-2.5" /> Мост
                            </Badge>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <label
                            className="w-6.5 h-6.5 rounded-full border border-slate-300 dark:border-white/20 overflow-hidden cursor-pointer flex items-center justify-center"
                            title="Изменить цвет конструкции"
                          >
                            <span
                              className="block w-full h-full"
                              style={{ backgroundColor: grp.color }}
                            />
                            <input
                              type="color"
                              value={grp.color}
                              onChange={(e) => updateGroup(grp.groupId, { color: e.target.value })}
                              className="sr-only"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => deleteGroup(grp.groupId)}
                            className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer transition"
                            title="Удалить эту конструкцию"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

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
                                title="Нажмите, чтобы изменить назначение этого зуба"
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
                                title={`Очистить зуб ${t.toothCode}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* MANUAL TECHNICIAN PAYMENT INPUT (Per Work — NO auto-calc, NO multiply, NO auto-sum!) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                            <Wallet className="w-3.5 h-3.5 accent-text" />
                            Оплата технику ({currency})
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
                            placeholder="Ввести вручную (напр. 400)"
                            className="w-full h-10 px-3 rounded-xl text-sm font-extrabold tabular-nums bg-white dark:bg-slate-950/90 border border-slate-200/90 dark:border-white/15 text-slate-900 dark:text-white placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent)]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            Техник для этой работы
                          </label>
                          <select
                            value={grp.assignedTechnicianId}
                            onChange={(e) =>
                              updateGroup(grp.groupId, { assignedTechnicianId: e.target.value })
                            }
                            className="w-full h-10 px-2.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-950/90 border border-slate-200/90 dark:border-white/15 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[var(--accent)]"
                          >
                            <option value="">По умолчанию (из наряда)</option>
                            {technicians.map((e: any) => (
                              <option key={e.id} value={e.id}>
                                {e.user.fullName}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {grp.manualTechPayText.trim() !== '' && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between pt-0.5">
                          <span>Фиксированная оплата технику за эту работу:</span>
                          <span className="font-display font-extrabold text-sm text-blue-600 dark:text-blue-400 tabular-nums">
                            {formatMoney(Number(grp.manualTechPayText) || 0, currency)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </GroupedSection>

          {/* Comment, Status & Photos / 3D STL */}
          <CollapsibleSection
            title="Комментарий, статус и фото / STL"
            subtitle="Примечания, фотопротокол, 3D-сканы"
            defaultOpen={isEditing}
          >
            <div className="space-y-3.5">
              <Textarea
                rows={2}
                label="Комментарий к наряду"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Пожелания по форме, окклюзии, контактам или доставке..."
              />

              <div className="grid grid-cols-2 gap-2.5">
                <Select
                  label="Статус наряда"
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
                  label="Приоритет"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as any)}
                >
                  <option value="low">Низкий</option>
                  <option value="normal">Обычный</option>
                  <option value="high">Высокий</option>
                  <option value="urgent">⚡ Срочный</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-500">Фотографии и STL</label>
                <PhotoManager
                  items={isEditing ? existingOrderPhotos : draftPhotos}
                  allowAllFiles
                  compact
                  emptyText="Фото с камеры или STL-скан"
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
      {/* STICKY LIQUID GLASS BOTTOM SAVE BAR (No auto-summing of money!)   */}
      {/* ================================================================= */}
      <div className="fixed bottom-3 inset-x-3 lg:left-[286px] lg:right-6 z-25 flex justify-center pointer-events-none">
        <div className="pointer-events-auto w-full max-w-3xl liquid-glass-dock rounded-full px-4 py-2 flex items-center justify-between gap-3">
          <div className="pl-1.5 min-w-0">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold truncate">
              {constructions.length > 0
                ? `Конструкций: ${constructions.length} · Зубов: ${totalAssignedTeeth}${existingBridges.length > 0 ? ` · Мостов: ${existingBridges.length}` : ''}`
                : 'Нажмите на зубы на формуле'}
            </div>
            <div className="text-xs font-bold text-slate-800 dark:text-white truncate">
              {constructions.length > 0
                ? constructions
                    .map((c) =>
                      c.manualTechPayText.trim()
                        ? `${c.groupName}: ${c.manualTechPayText} ${currency}`
                        : c.groupName,
                    )
                    .join(' · ')
                : 'Оплата технику указывается вручную для каждой работы'}
            </div>
          </div>

          <Button pill size="md" onClick={handleSubmit} disabled={saving} className="shrink-0">
            <Check className="w-4 h-4" />
            <span>{saving ? 'Сохранение...' : isEditing ? 'Сохранить' : 'Создать наряд'}</span>
          </Button>
        </div>
      </div>

      {/* PER-TOOTH POPUP MODAL ("Что будет изготовлено на этом зубе?") */}
      <ToothWorkModal
        open={Boolean(activeToothModal)}
        toothCode={activeToothModal}
        existingAssignment={activeModalAssignment}
        existingBridges={existingBridges}
        workOptions={workOptions}
        constructionTypes={constructionTypes}
        bridgeRoles={bridgeRoles}
        currency={currency}
        onClose={() => setActiveToothModal(null)}
        onSave={handleSaveToothAssignment}
        onClearTooth={handleClearTooth}
      />

      {/* QUICK-CREATE MODALS */}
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
