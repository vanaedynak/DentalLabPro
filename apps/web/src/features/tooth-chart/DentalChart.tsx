import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PERMANENT_TEETH,
  PRIMARY_TEETH,
  VITA_SHADE_COLORS,
  formatToothCode,
  formatToothRanges,
  getConnectedGroupForTooth,
  getSegmentTeeth,
  normalizeToothConnections,
  toothConnectionKey,
  type DentalChartVariant,
  type DentitionType,
  type OrderWorkGroupMeta,
  type ToothConnection,
  type ToothMetadata,
  type ToothNumberingSystem,
  type ToothState,
} from '@dentallab/shared';
import { RotateCcw, SlidersHorizontal, ChevronDown, Check, Copy, Hand, CircleDot, Rows3 } from 'lucide-react';
import { cn } from '@/lib/format';
import { useAuthStore } from '@/store/auth';
import { apiRequest } from '@/lib/api';
import { shadeTextColor, useCustomShades } from '@/lib/shades';
import {
  AnatomicalToothSvg,
  buildPermanentArchLayout,
  buildPrimaryArchLayout,
  contrastTextColor,
} from './AnatomicalToothSvg';

export interface ToothAnnotation {
  toothCode: string;
  dentition: DentitionType;
  state: ToothState;
  colorHex?: string | null;
  comment?: string | null;
}

export interface ToothVisualInfo {
  color: string;
  workLabel: string;
  shortLabel?: string;
  bridgeLabel?: string; // e.g. "М1", "М2"
  role?: string; // 'abutment' | 'pontic'
  roleShort?: string; // 'Оп' | 'Понт'
  groupName?: string;
}

const STATE_COLORS: Record<ToothState, string> = {
  present: '#3B82F6',
  abutment: '#2563EB',
  pontic: '#7C3AED',
  implant: '#D97706',
  missing: '#94A3B8',
  root: '#E11D48',
};

const PERMANENT_LAYOUT = buildPermanentArchLayout();
const PRIMARY_LAYOUT = buildPrimaryArchLayout();

const DEFAULT_PARTIAL_TEETH = {
  upper: ['16', '15', '14', '24', '25', '26'],
  lower: ['46', '45', '44', '34', '35', '36'],
};

/**
 * `exactDentureTeeth`: show exactly the teeth picked for a partial denture (used while
 * editing an order). Otherwise an empty pick falls back to a typical set, as older orders
 * were saved without a tooth list.
 */
function extractJawDentures(constructions: OrderWorkGroupMeta[], exactDentureTeeth = false) {
  const result: {
    upperFull?: OrderWorkGroupMeta;
    lowerFull?: OrderWorkGroupMeta;
    upperPartial?: OrderWorkGroupMeta;
    lowerPartial?: OrderWorkGroupMeta;
  } = {};
  for (let grp of constructions) {
    if (grp.constructionType !== 'full-denture' && grp.constructionType !== 'partial-denture') continue;
    const nameLower = (grp.groupName || '').toLowerCase();
    const inferredJaw =
      grp.jaw ||
      (nameLower.includes('нижн') ? 'lower' : nameLower.includes('верхн') ? 'upper' : 'upper');
    const isFull = grp.constructionType === 'full-denture';
    if (!isFull && !exactDentureTeeth && !grp.dentureTeeth?.length) {
      grp = {
        ...grp,
        dentureTeeth:
          inferredJaw === 'both'
            ? [...DEFAULT_PARTIAL_TEETH.upper, ...DEFAULT_PARTIAL_TEETH.lower]
            : DEFAULT_PARTIAL_TEETH[inferredJaw === 'lower' ? 'lower' : 'upper'],
      };
    }
    if (inferredJaw === 'upper' || inferredJaw === 'both') {
      if (isFull) result.upperFull = grp;
      else result.upperPartial = grp;
    }
    if (inferredJaw === 'lower' || inferredJaw === 'both') {
      if (isFull) result.lowerFull = grp;
      else result.lowerPartial = grp;
    }
  }
  return result;
}

export const DentalChart: React.FC<{
  selectedTeeth: string[];
  onSelectionChange?: (codes: string[]) => void;
  activeTooth?: string | null;
  onActiveToothChange?: (code: string | null) => void;
  onToothClick?: (code: string) => void;
  onMultiToothSelect?: (codes: string[]) => void;
  annotations: ToothAnnotation[];
  onAnnotationsChange?: (next: ToothAnnotation[]) => void;
  workColorByTooth?: Record<string, string>;
  workLabelByTooth?: Record<string, string>;
  workCodeByTooth?: Record<string, string>;
  toothVisuals?: Record<string, ToothVisualInfo>;
  constructions?: OrderWorkGroupMeta[];
  onConstructionClick?: (groupId: string) => void;
  toothConnections?: ToothConnection[];
  connectMode?: boolean;
  pendingConnectTooth?: string | null;
  onConnectToothTap?: (code: string) => void;
  onConnectSequence?: (codes: string[]) => void;
  onConnectionRemove?: (from: string, to: string) => void;
  variant?: DentalChartVariant;
  onVariantChange?: (v: DentalChartVariant) => void;
  copyModeLabel?: string | null;
  onCopyTargetClick?: (code: string) => void;
  readOnly?: boolean;
  compact?: boolean;
  /** Show exactly the picked partial-denture teeth (no typical-set fallback). */
  exactDentureTeeth?: boolean;
}> = ({
  selectedTeeth,
  onSelectionChange,
  activeTooth: controlledActiveTooth,
  onActiveToothChange,
  onToothClick,
  onMultiToothSelect,
  annotations,
  onAnnotationsChange,
  workColorByTooth = {},
  workLabelByTooth = {},
  workCodeByTooth = {},
  toothVisuals = {},
  constructions = [],
  onConstructionClick,
  toothConnections = [],
  connectMode = false,
  pendingConnectTooth = null,
  onConnectToothTap,
  onConnectSequence,
  onConnectionRemove,
  variant: controlledVariant,
  onVariantChange,
  copyModeLabel = null,
  onCopyTargetClick,
  readOnly = false,
  compact = false,
  exactDentureTeeth = false,
}) => {
  const { t } = useTranslation();
  const { preferences, setPreferences } = useAuthStore();
  const defaultSystem = preferences.toothNumbering || 'FDI';
  const customToothColors = preferences.customToothColors || [];

  const [dentition, setDentition] = useState<DentitionType>('permanent');
  const [numbering, setNumbering] = useState<ToothNumberingSystem>(defaultSystem);
  const [internalVariant, setInternalVariant] = useState<DentalChartVariant>(
    preferences.dentalChartVariant === 'compact' ? 'compact' : 'arch',
  );
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [hoveredTooth, setHoveredTooth] = useState<string | null>(null);
  const [hoveredConnectionKey, setHoveredConnectionKey] = useState<string | null>(null);
  const [internalActiveTooth, setInternalActiveTooth] = useState<string | null>(null);
  const [touchBrushMode, setTouchBrushMode] = useState(false);
  const [swipePreview, setSwipePreview] = useState<string[]>([]);
  const archSvgRef = useRef<SVGSVGElement | null>(null);
  const archSwipeRef = useRef<{
    pointerId: number;
    codes: Set<string>;
    ordered: string[];
    mode: 'assign' | 'connect';
    moved: boolean;
    x: number;
    y: number;
  } | null>(null);

  const chartVariant: DentalChartVariant =
    controlledVariant === 'compact' ? 'compact' : controlledVariant === 'arch' ? 'arch' : internalVariant;
  const handleVariantChange = (next: DentalChartVariant) => {
    setInternalVariant(next);
    onVariantChange?.(next);
    if (!controlledVariant) {
      setPreferences({ ...preferences, dentalChartVariant: next });
      apiRequest('/settings/preferences', {
        method: 'PATCH',
        body: { dentalChartVariant: next },
      }).catch(() => {});
    }
  };

  const activeToothForEdit =
    controlledActiveTooth !== undefined ? controlledActiveTooth : internalActiveTooth;

  const setActiveToothForEdit = (code: string | null) => {
    setInternalActiveTooth(code);
    onActiveToothChange?.(code);
  };

  // Unified click handler: when onToothClick is supplied, EVERY tooth click opens the work popup!
  const handleDirectToothClick = (code: string) => {
    setActiveToothForEdit(code);
    if (readOnly) return;
    if (onToothClick) {
      onToothClick(code);
      return;
    }
    applySelectionMode(code, 'toggle');
  };

  // Mouse drag-to-select & scroll-safe touch tap detection
  const draggingRef = useRef<{ active: boolean; mode: 'add' | 'remove' }>({
    active: false,
    mode: 'add',
  });
  const touchTapRef = useRef<{
    code: string;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  const lastClickedToothRef = useRef<string | null>(null);

  const teethList = dentition === 'permanent' ? PERMANENT_TEETH : PRIMARY_TEETH;
  const layoutMap = dentition === 'permanent' ? PERMANENT_LAYOUT : PRIMARY_LAYOUT;

  const annotationMap = useMemo(
    () => new Map(annotations.map((a) => [a.toothCode, a])),
    [annotations],
  );
  const selectedSet = useMemo(
    () => new Set([...selectedTeeth, ...swipePreview]),
    [selectedTeeth, swipePreview],
  );
  const jawDentures = useMemo(
    () => extractJawDentures(constructions, exactDentureTeeth),
    [constructions, exactDentureTeeth],
  );
  const normalizedConnections = useMemo(
    () => normalizeToothConnections(toothConnections),
    [toothConnections],
  );
  const highlightedGroupSet = useMemo(() => {
    const result = new Set<string>();
    const seeds = new Set<string>();
    if (connectMode && pendingConnectTooth) seeds.add(pendingConnectTooth);
    if (hoveredTooth) seeds.add(hoveredTooth);
    if (activeToothForEdit && !connectMode) seeds.add(activeToothForEdit);
    for (const seed of seeds) {
      for (const code of getConnectedGroupForTooth(seed, normalizedConnections)) {
        result.add(code);
      }
    }
    return result;
  }, [connectMode, pendingConnectTooth, hoveredTooth, activeToothForEdit, normalizedConnections]);
  const highlightedConnectionKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const conn of normalizedConnections) {
      if (highlightedGroupSet.has(conn.from) && highlightedGroupSet.has(conn.to)) {
        const key = toothConnectionKey(conn.from, conn.to);
        if (key) keys.add(key);
      }
    }
    return keys;
  }, [normalizedConnections, highlightedGroupSet]);
  const activeArchConnections = useMemo(
    () =>
      normalizedConnections
        .map((conn) => {
          const slotA = layoutMap[conn.from];
          const slotB = layoutMap[conn.to];
          if (!slotA || !slotB) return null;
          const dx = slotB.x - slotA.x;
          const dy = slotB.y - slotA.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 1) return null;
          const mx = (slotA.x + slotB.x) / 2;
          const my = (slotA.y + slotB.y) / 2;
          const radA = (slotA.angle * Math.PI) / 180;
          const radB = (slotB.angle * Math.PI) / 180;
          const nAx = Math.sin(radA);
          const nAy = -Math.cos(radA);
          const nBx = Math.sin(radB);
          const nBy = -Math.cos(radB);
          let nx = nAx + nBx;
          let ny = nAy + nBy;
          const nLen = Math.hypot(nx, ny);
          if (nLen > 0.001) {
            nx /= nLen;
            ny /= nLen;
          } else {
            nx = 0;
            ny = 0;
          }
          const cosDiff = Math.max(-1, Math.min(1, nAx * nBx + nAy * nBy));
          const halfTurn = Math.acos(cosDiff) / 2;
          const sagitta = Math.min(3.2, Math.max(0.4, (dist / 2) * Math.tan(halfTurn / 2)));
          const cx = mx + nx * sagitta;
          const cy = my + ny * sagitta;
          const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
          const key = `${conn.from}-${conn.to}`;
          const colorA = toothVisuals[conn.from]?.color || workColorByTooth[conn.from] || null;
          const colorB = toothVisuals[conn.to]?.color || workColorByTooth[conn.to] || null;
          return {
            ...conn,
            key,
            cx,
            cy,
            angleDeg,
            dist,
            linkLen: Math.min(19, Math.max(12, dist * 0.4)),
            colorA,
            colorB,
            solidColor: colorA || colorB || '#16A34A',
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    [normalizedConnections, layoutMap, toothVisuals, workColorByTooth],
  );
  const [isDarkDoc, setIsDarkDoc] = useState(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'),
  );
  React.useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const sync = () => setIsDarkDoc(document.documentElement.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, [preferences.theme]);

  const connectionGradPrefix = React.useId().replace(/:/g, '');
  const softShadowId = `${connectionGradPrefix}-toothSoftShadow`;
  const selGlowId = `${connectionGradPrefix}-toothSelGlow`;
  const connShadowId = `${connectionGradPrefix}-connSoftShadow`;

  React.useEffect(() => {
    const svg = archSvgRef.current;
    if (!svg || readOnly || chartVariant !== 'arch') return;
    const onTouchMove = (e: TouchEvent) => {
      if (archSwipeRef.current || draggingRef.current.active) {
        e.preventDefault();
      }
    };
    svg.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => svg.removeEventListener('touchmove', onTouchMove);
  }, [readOnly, chartVariant]);

  const applySelectionMode = (code: string, mode: 'toggle' | 'add' | 'remove') => {
    setActiveToothForEdit(code);
    if (readOnly || !onSelectionChange) return;
    const next = new Set(selectedTeeth);
    if (mode === 'toggle') {
      if (next.has(code)) next.delete(code);
      else next.add(code);
    } else if (mode === 'add') {
      next.add(code);
    } else {
      next.delete(code);
    }
    onSelectionChange(Array.from(next).sort());
  };

  const selectRangeBetween = (fromCode: string, toCode: string) => {
    if (readOnly || !onSelectionChange) return;
    const upperOrder = dentition === 'permanent'
      ? ['18','17','16','15','14','13','12','11','21','22','23','24','25','26','27','28']
      : ['55','54','53','52','51','61','62','63','64','65'];
    const lowerOrder = dentition === 'permanent'
      ? ['48','47','46','45','44','43','42','41','31','32','33','34','35','36','37','38']
      : ['85','84','83','82','81','71','72','73','74','75'];
    const arch = upperOrder.includes(fromCode) && upperOrder.includes(toCode)
      ? upperOrder
      : lowerOrder.includes(fromCode) && lowerOrder.includes(toCode)
        ? lowerOrder
        : null;
    if (!arch) {
      applySelectionMode(toCode, 'add');
      return;
    }
    const i1 = arch.indexOf(fromCode);
    const i2 = arch.indexOf(toCode);
    const [start, end] = i1 <= i2 ? [i1, i2] : [i2, i1];
    const next = new Set(selectedTeeth);
    for (let i = start; i <= end; i++) next.add(arch[i]);
    setActiveToothForEdit(toCode);
    onSelectionChange(Array.from(next).sort());
  };

  const selectSegment = (
    seg: 'upper_jaw' | 'lower_jaw' | 'upper_front' | 'lower_front' | 'q1' | 'q2' | 'q3' | 'q4',
  ) => {
    if (readOnly || !onSelectionChange) return;
    const segCodes = getSegmentTeeth(seg, dentition);
    const allAlready = segCodes.every((c) => selectedSet.has(c));
    const next = new Set(selectedTeeth);
    if (allAlready) {
      for (const c of segCodes) next.delete(c);
    } else {
      for (const c of segCodes) next.add(c);
    }
    onSelectionChange(Array.from(next).sort());
  };

  const applyStateToSelected = (state: ToothState) => {
    if (readOnly || !onAnnotationsChange) return;
    const targets =
      selectedTeeth.length > 0 ? selectedTeeth : activeToothForEdit ? [activeToothForEdit] : [];
    if (targets.length === 0) return;
    const map = new Map(annotations.map((a) => [a.toothCode, a]));
    for (const code of targets) {
      const prev = map.get(code) || { toothCode: code, dentition, state: 'present' as ToothState };
      map.set(code, {
        ...prev,
        state,
        colorHex: state === 'missing' ? null : STATE_COLORS[state],
      });
    }
    onAnnotationsChange(Array.from(map.values()));
  };

  const applyCustomColorToSelected = (colorHex: string, label: string) => {
    if (readOnly || !onAnnotationsChange) return;
    const targets =
      selectedTeeth.length > 0 ? selectedTeeth : activeToothForEdit ? [activeToothForEdit] : [];
    if (targets.length === 0) return;
    const map = new Map(annotations.map((a) => [a.toothCode, a]));
    for (const code of targets) {
      const prev = map.get(code) || { toothCode: code, dentition, state: 'present' as ToothState };
      map.set(code, {
        ...prev,
        colorHex,
        comment: prev.comment || label,
      });
    }
    onAnnotationsChange(Array.from(map.values()));
  };

  const updateToothComment = (code: string, comment: string) => {
    if (readOnly || !onAnnotationsChange) return;
    const cur = annotationMap.get(code) || {
      toothCode: code,
      dentition,
      state: 'present' as ToothState,
      colorHex: null,
      comment: '',
    };
    const others = annotations.filter((a) => a.toothCode !== code);
    onAnnotationsChange([...others, { ...cur, comment }]);
  };

  const hoveredMeta: ToothMetadata | undefined = hoveredTooth
    ? teethList.find((x) => x.fdi === hoveredTooth)
    : undefined;

  const inspectedTooth = activeToothForEdit
    ? teethList.find((x) => x.fdi === activeToothForEdit) ||
      PERMANENT_TEETH.find((x) => x.fdi === activeToothForEdit)
    : null;
  const inspectedAnn = activeToothForEdit ? annotationMap.get(activeToothForEdit) : undefined;

  const isUpperAllSelected = getSegmentTeeth('upper_jaw', dentition).every((c) =>
    selectedSet.has(c),
  );
  const isLowerAllSelected = getSegmentTeeth('lower_jaw', dentition).every((c) =>
    selectedSet.has(c),
  );

  return (
    <div
      className="select-none space-y-3"
      onPointerUp={() => {
        draggingRef.current.active = false;
      }}
      onPointerLeave={() => {
        draggingRef.current.active = false;
      }}
    >
      {/* 2-Variant Formula Switcher (Дуга & Сітка) + Quick Options Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center p-1 rounded-full liquid-glass-pill border border-slate-200/70 dark:border-white/12">
          {(
            [
              { id: 'arch' as const, label: 'Дуга', icon: CircleDot },
              { id: 'compact' as const, label: 'Сітка', icon: Rows3 },
            ]
          ).map((v) => {
            const Icon = v.icon;
            const active = chartVariant === v.id;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => handleVariantChange(v.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer',
                  active
                    ? 'primary-bg shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white',
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{v.label}</span>
              </button>
            );
          })}
        </div>

        {!readOnly && (
          <div className="flex items-center gap-1.5">
            {!onToothClick && chartVariant === 'arch' && (
              <button
                type="button"
                onClick={() => setTouchBrushMode((v) => !v)}
                title="Режим малювання виділення на сенсорному екрані"
                className={cn(
                  'lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer border',
                  touchBrushMode
                    ? 'accent-bg border-transparent'
                    : 'surface-card border-slate-200/80 dark:border-slate-700 text-slate-500',
                )}
              >
                <Hand className="w-3.5 h-3.5" />
                <span>{touchBrushMode ? 'Проведення' : 'Дотик'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Параметри</span>
              <ChevronDown className={cn('w-3.5 h-3.5 transition', advancedOpen && 'rotate-180')} />
            </button>
          </div>
        )}
      </div>

      {/* Legacy quick segment bar only when NOT in per-tooth popup mode */}
      {!readOnly && !onToothClick && (
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'upper_jaw' as const, label: 'Верхня', active: isUpperAllSelected },
            { id: 'lower_jaw' as const, label: 'Нижня', active: isLowerAllSelected },
            { id: 'upper_front' as const, label: 'Фронт В', active: false },
            { id: 'lower_front' as const, label: 'Фронт Н', active: false },
            { id: 'q1' as const, label: 'Q1', active: false },
            { id: 'q2' as const, label: 'Q2', active: false },
            { id: 'q3' as const, label: 'Q3', active: false },
            { id: 'q4' as const, label: 'Q4', active: false },
          ].map((seg) => (
            <button
              key={seg.id}
              type="button"
              onClick={() => selectSegment(seg.id)}
              className={cn(
                'px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer border',
                seg.active
                  ? 'primary-bg border-transparent shadow-xs'
                  : 'surface-card border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:border-[var(--accent)]',
              )}
            >
              {seg.label}
            </button>
          ))}
          {selectedTeeth.length > 0 && (
            <button
              type="button"
              onClick={() => onSelectionChange?.([])}
              className="px-3 py-1.5 rounded-full text-xs font-semibold text-rose-600 bg-rose-500/10 hover:bg-rose-500/15 inline-flex items-center gap-1 cursor-pointer transition"
            >
              <RotateCcw className="w-3 h-3" /> Скинути ({selectedTeeth.length})
            </button>
          )}
        </div>
      )}

      {/* Copy Assignment Mode Banner */}
      {copyModeLabel && !readOnly && (
        <div className="px-3.5 py-2 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-200 text-xs font-semibold flex items-center justify-between gap-2 animate-fadeIn">
          <span className="inline-flex items-center gap-1.5">
            <Copy className="w-3.5 h-3.5 shrink-0" />
            Режим копіювання: натисніть на зуби, щоб скопіювати «{copyModeLabel}»
          </span>
        </div>
      )}

      {/* Collapsible Advanced Options (Dentition, Numbering, States, Note) */}
      {!readOnly && advancedOpen && (
        <div className="surface-card border border-slate-200/70 dark:border-slate-800 p-3.5 space-y-3 animate-fadeIn">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex bg-slate-100 dark:bg-slate-900 rounded-full p-0.5">
              {(['permanent', 'primary'] as const).map((d) => (
                <button
                  type="button"
                  key={d}
                  onClick={() => setDentition(d)}
                  className={cn(
                    'px-3 py-1 text-xs font-semibold rounded-full transition cursor-pointer',
                    dentition === d ? 'primary-bg' : 'text-slate-500',
                  )}
                >
                  {t(`teeth.${d}`)}
                </button>
              ))}
            </div>

            <div className="inline-flex bg-slate-100 dark:bg-slate-900 rounded-full p-0.5">
              {(['FDI', 'UNIVERSAL', 'PALMER'] as const).map((sys) => (
                <button
                  type="button"
                  key={sys}
                  onClick={() => setNumbering(sys)}
                  className={cn(
                    'px-2.5 py-1 text-[11px] font-bold rounded-full transition cursor-pointer',
                    numbering === sys
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'text-slate-500',
                  )}
                >
                  {sys}
                </button>
              ))}
            </div>
          </div>

          {/* Tooth clinical state buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
              Стан:
            </span>
            {(['present', 'abutment', 'pontic', 'implant', 'missing', 'root'] as ToothState[]).map(
              (st) => (
                <button
                  type="button"
                  key={st}
                  onClick={() => applyStateToSelected(st)}
                  disabled={selectedTeeth.length === 0 && !activeToothForEdit}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100/90 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer transition"
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: STATE_COLORS[st] }}
                  />
                  {t(`teeth.states.${st}`)}
                </button>
              ),
            )}
          </div>

          {customToothColors.length > 0 && onAnnotationsChange && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                Мої кольори:
              </span>
              {customToothColors.map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => applyCustomColorToSelected(col.color, col.name)}
                  disabled={selectedTeeth.length === 0 && !activeToothForEdit}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100/90 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer transition"
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: col.color }} />
                  {col.name}
                </button>
              ))}
            </div>
          )}

          {inspectedTooth && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Зуб {formatToothCode(inspectedTooth.fdi, numbering)}:
              </span>
              <input
                value={inspectedAnn?.comment || ''}
                onChange={(e) => updateToothComment(inspectedTooth.fdi, e.target.value)}
                placeholder="Нотатка до зуба (контакт, опора, імплант)..."
                className="flex-1 min-w-[180px] h-8.5 px-3 rounded-full text-xs bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* VARIANT 2: COMPACT INTERACTIVE GRID (Сітка)                       */}
      {/* ================================================================= */}
      {chartVariant === 'compact' && (
        <InteractiveCompactChart
          dentition={dentition}
          numbering={numbering}
          toothVisuals={toothVisuals}
          workColorByTooth={workColorByTooth}
          workLabelByTooth={workLabelByTooth}
          selectedSet={selectedSet}
          activeTooth={activeToothForEdit}
          constructions={constructions}
          jawDentures={jawDentures}
          connections={normalizedConnections}
          highlightedGroupSet={highlightedGroupSet}
          highlightedConnectionKeys={highlightedConnectionKeys}
          connectMode={connectMode && !readOnly}
          pendingConnectTooth={pendingConnectTooth}
          hoveredConnectionKey={hoveredConnectionKey}
          onHoverTooth={setHoveredTooth}
          onHoverConnection={setHoveredConnectionKey}
          onToothClick={(code) => {
            if (connectMode && !readOnly) {
              onConnectToothTap?.(code);
              return;
            }
            handleDirectToothClick(code);
          }}
          onConnectionRemove={onConnectionRemove}
          onConstructionClick={onConstructionClick}
          readOnly={readOnly}
        />
      )}

      {/* ================================================================= */}
      {/* VARIANT 1: ANATOMICAL CURVED OCCLUSAL ARCH (Дуга)                 */}
      {/* ================================================================= */}
      {chartVariant === 'arch' && (
      <div
        className={cn(
          'relative flex flex-col items-center justify-center',
          compact ? 'py-1' : 'py-1.5',
        )}
      >
        <svg
          ref={archSvgRef}
          viewBox="0 0 420 620"
          data-arch-surface="true"
          className={cn(
            'w-full h-auto select-none',
            !readOnly ? 'touch-none' : 'touch-pan-y',
            compact ? 'max-w-[340px] mx-auto' : 'max-w-[430px] mx-auto',
          )}
          role="img"
          aria-label="Інтерактивна зубна формула FDI"
          onPointerMove={(e) => {
            if (archSwipeRef.current && e.pointerId === archSwipeRef.current.pointerId) {
              const swipe = archSwipeRef.current;
              const dist = Math.hypot(e.clientX - swipe.x, e.clientY - swipe.y);
              const steps = Math.max(1, Math.ceil(dist / 6));
              const prevCount = swipe.codes.size;
              for (let s = 1; s <= steps; s++) {
                const px = swipe.x + ((e.clientX - swipe.x) * s) / steps;
                const py = swipe.y + ((e.clientY - swipe.y) * s) / steps;
                const target = document.elementFromPoint(px, py);
                const code = target?.closest('[data-quick-tooth]')?.getAttribute('data-quick-tooth');
                if (code) {
                  swipe.codes.add(code);
                  if (swipe.ordered[swipe.ordered.length - 1] !== code) {
                    swipe.ordered.push(code);
                  }
                }
              }
              if (dist > 8 || swipe.codes.size > 1) swipe.moved = true;
              swipe.x = e.clientX;
              swipe.y = e.clientY;
              if (swipe.codes.size !== prevCount) {
                setSwipePreview([...swipe.codes]);
              }
              return;
            }
            if (touchTapRef.current) {
              const dx = Math.abs(e.clientX - touchTapRef.current.x);
              const dy = Math.abs(e.clientY - touchTapRef.current.y);
              if (dx > 10 || dy > 10) {
                touchTapRef.current.moved = true;
              }
            }
          }}
          onPointerUp={(e) => {
            if (archSwipeRef.current && e.pointerId === archSwipeRef.current.pointerId) {
              const swipe = archSwipeRef.current;
              archSwipeRef.current = null;
              setSwipePreview([]);
              const codes = [...swipe.codes];
              if (swipe.mode === 'connect') {
                if (swipe.ordered.length === 1 && !swipe.moved) {
                  onConnectToothTap?.(swipe.ordered[0]);
                } else if (swipe.ordered.length >= 2) {
                  onConnectSequence?.(swipe.ordered);
                }
                return;
              }
              if (codes.length === 1 && !swipe.moved) {
                handleDirectToothClick(codes[0]);
              } else if (codes.length > 1) {
                if (onMultiToothSelect) onMultiToothSelect(codes);
                else if (onToothClick) onToothClick(codes[0]);
              }
            }
          }}
          onPointerCancel={() => {
            draggingRef.current.active = false;
            touchTapRef.current = null;
            archSwipeRef.current = null;
            setSwipePreview([]);
          }}
        >
          <defs>
            <filter id={softShadowId} x="-22%" y="-22%" width="144%" height="144%">
              <feDropShadow dx="0" dy="1.4" stdDeviation="1.5" floodColor={isDarkDoc ? '#020617' : '#334155'} floodOpacity={isDarkDoc ? '0.45' : '0.18'} />
            </filter>

            <filter id={selGlowId} x="-35%" y="-35%" width="170%" height="170%">
              <feDropShadow dx="0" dy="1.8" stdDeviation="3.4" floodColor="#2563EB" floodOpacity="0.48" />
            </filter>

            <filter id={connShadowId} x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow dx="0" dy="1" stdDeviation="1.4" floodColor="#0F172A" floodOpacity="0.28" />
            </filter>

            {activeArchConnections.map((conn) =>
              conn.colorA && conn.colorB && conn.colorA.toLowerCase() !== conn.colorB.toLowerCase() ? (
                <linearGradient
                  key={`grad-${conn.key}`}
                  id={`${connectionGradPrefix}-${conn.key}`}
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="0%"
                >
                  <stop offset="0%" stopColor={conn.colorA} />
                  <stop offset="100%" stopColor={conn.colorB} />
                </linearGradient>
              ) : null,
            )}
          </defs>

          {/* Subtle anatomical midline & quadrant hint */}
          <line
            x1="210"
            y1="40"
            x2="210"
            y2="582"
            stroke="currentColor"
            strokeOpacity="0.06"
            strokeWidth="1"
            strokeDasharray="4 4"
          />

          {/* Center jaw labels inside the arch whitespace */}
          <text
            x="210"
            y="224"
            textAnchor="middle"
            className="fill-slate-400/75 dark:fill-slate-500/70 text-[10px] font-bold uppercase tracking-[0.16em]"
          >
            Верхня
          </text>
          <text
            x="210"
            y="404"
            textAnchor="middle"
            className="fill-slate-400/75 dark:fill-slate-500/70 text-[10px] font-bold uppercase tracking-[0.16em]"
          >
            Нижня
          </text>

          {/* Upper Jaw Full Denture Visual Overlay */}
          {jawDentures.upperFull && (
            <g
              onClick={() => onConstructionClick?.(jawDentures.upperFull!.groupId)}
              className="cursor-pointer"
            >
              <path
                d="M 48,288 C 44,146 92,38 210,38 C 328,38 376,146 372,288 C 344,292 322,254 314,202 C 300,130 260,100 210,100 C 160,100 120,130 106,202 C 98,254 76,292 48,288 Z"
                fill={jawDentures.upperFull.color || '#9F4074'}
                fillOpacity="0.18"
                stroke={jawDentures.upperFull.color || '#9F4074'}
                strokeWidth="2.2"
              />
              <path
                d="M 106,202 C 124,126 164,100 210,100 C 256,100 296,126 314,202 C 280,244 248,262 210,262 C 172,262 140,244 106,202 Z"
                fill={jawDentures.upperFull.color || '#9F4074'}
                fillOpacity="0.12"
                stroke={jawDentures.upperFull.color || '#9F4074'}
                strokeWidth="1.2"
                strokeDasharray="4 3"
              />
              <g transform="translate(210, 166)">
                <rect x="-74" y="-13" width="148" height="24" rx="12" fill={jawDentures.upperFull.color || '#9F4074'} />
                <text x="0" y="3" textAnchor="middle" fill={contrastTextColor(jawDentures.upperFull.color || '#9F4074')} className="text-[10px] font-extrabold">
                  Повний протез (ВЩ)
                </text>
              </g>
            </g>
          )}

          {/* Upper Jaw Partial Denture Visual Overlay */}
          {jawDentures.upperPartial && (
            <g
              onClick={() => onConstructionClick?.(jawDentures.upperPartial!.groupId)}
              className="cursor-pointer"
            >
              {(jawDentures.upperPartial.dentureTeeth || []).map((code) => {
                const s = layoutMap[code];
                if (!s) return null;
                return (
                  <g key={`upd-${code}`} transform={`translate(${s.x}, ${s.y}) rotate(${s.angle})`}>
                    <rect
                      x="-19"
                      y="-18"
                      width="38"
                      height="36"
                      rx="13"
                      fill={jawDentures.upperPartial!.color || '#0D9488'}
                      fillOpacity="0.2"
                      stroke={jawDentures.upperPartial!.color || '#0D9488'}
                      strokeWidth="1.6"
                      strokeDasharray="3 2"
                    />
                  </g>
                );
              })}
              <path
                d="M 92,204 C 128,164 170,154 210,154 C 250,154 292,164 328,204"
                fill="none"
                stroke={jawDentures.upperPartial.color || '#0D9488'}
                strokeWidth="3"
                strokeLinecap="round"
                opacity="0.72"
              />
              <g transform="translate(210, 154)">
                <rect x="-80" y="-12" width="160" height="22" rx="11" fill={jawDentures.upperPartial.color || '#0D9488'} />
                <text x="0" y="3" textAnchor="middle" fill={contrastTextColor(jawDentures.upperPartial.color || '#0D9488')} className="text-[10px] font-extrabold">
                  Частковий протез (ВЩ)
                </text>
              </g>
            </g>
          )}

          {/* Lower Jaw Full Denture Visual Overlay */}
          {jawDentures.lowerFull && (
            <g
              onClick={() => onConstructionClick?.(jawDentures.lowerFull!.groupId)}
              className="cursor-pointer"
            >
              <path
                d="M 52,334 C 46,472 94,582 210,582 C 326,582 374,472 368,334 C 340,330 318,366 310,418 C 296,488 258,520 210,520 C 162,520 124,488 110,418 C 102,366 80,330 52,334 Z"
                fill={jawDentures.lowerFull.color || '#9F4074'}
                fillOpacity="0.18"
                stroke={jawDentures.lowerFull.color || '#9F4074'}
                strokeWidth="2.2"
              />
              <g transform="translate(210, 456)">
                <rect x="-74" y="-13" width="148" height="24" rx="12" fill={jawDentures.lowerFull.color || '#9F4074'} />
                <text x="0" y="3" textAnchor="middle" fill={contrastTextColor(jawDentures.lowerFull.color || '#9F4074')} className="text-[10px] font-extrabold">
                  Повний протез (НЩ)
                </text>
              </g>
            </g>
          )}

          {/* Lower Jaw Partial Denture Visual Overlay */}
          {jawDentures.lowerPartial && (
            <g
              onClick={() => onConstructionClick?.(jawDentures.lowerPartial!.groupId)}
              className="cursor-pointer"
            >
              {(jawDentures.lowerPartial.dentureTeeth || []).map((code) => {
                const s = layoutMap[code];
                if (!s) return null;
                return (
                  <g key={`lpd-${code}`} transform={`translate(${s.x}, ${s.y}) rotate(${s.angle})`}>
                    <rect
                      x="-19"
                      y="-18"
                      width="38"
                      height="36"
                      rx="13"
                      fill={jawDentures.lowerPartial!.color || '#0D9488'}
                      fillOpacity="0.2"
                      stroke={jawDentures.lowerPartial!.color || '#0D9488'}
                      strokeWidth="1.6"
                      strokeDasharray="3 2"
                    />
                  </g>
                );
              })}
              <path
                d="M 94,426 C 132,458 170,468 210,468 C 250,468 288,458 326,426"
                fill="none"
                stroke={jawDentures.lowerPartial.color || '#0D9488'}
                strokeWidth="3"
                strokeLinecap="round"
                opacity="0.72"
              />
              <g transform="translate(210, 466)">
                <rect x="-80" y="-12" width="160" height="22" rx="11" fill={jawDentures.lowerPartial.color || '#0D9488'} />
                <text x="0" y="3" textAnchor="middle" fill={contrastTextColor(jawDentures.lowerPartial.color || '#0D9488')} className="text-[10px] font-extrabold">
                  Частковий протез (НЩ)
                </text>
              </g>
            </g>
          )}

          {/* Subtle R / L orientation markers */}
          <text
            x="24"
            y="314"
            textAnchor="middle"
            className="fill-slate-400/70 dark:fill-slate-500 text-[11px] font-extrabold"
          >
            R
          </text>
          <text
            x="396"
            y="314"
            textAnchor="middle"
            className="fill-slate-400/70 dark:fill-slate-500 text-[11px] font-extrabold"
          >
            L
          </text>

          {/* Center live selection summary pill inside arch */}
          {selectedTeeth.length > 0 && !readOnly && (
            <g transform="translate(210, 310)">
              <rect
                x="-62"
                y="-17"
                width="124"
                height="34"
                rx="17"
                fill="var(--primary)"
                opacity="0.95"
              />
              <text
                x="0"
                y="4"
                textAnchor="middle"
                fill="var(--primary-fg)"
                className="text-[12px] font-bold"
              >
                Обрано: {selectedTeeth.length}
              </text>
            </g>
          )}

          {/* Render every tooth along the anatomical horseshoe curve */}
          {teethList.map((tooth) => {
            const slot = layoutMap[tooth.fdi];
            if (!slot) return null;

            const ann = annotationMap.get(tooth.fdi);
            const visual = toothVisuals[tooth.fdi];
            const state = (visual?.role as ToothState) || ann?.state || 'present';
            const isSel = selectedSet.has(tooth.fdi);
            const isGroupHighlighted = highlightedGroupSet.has(tooth.fdi);
            const isConnectAnchor = Boolean(connectMode && !readOnly && pendingConnectTooth === tooth.fdi);
            const isActiveFocus = !connectMode && activeToothForEdit === tooth.fdi;
            const isUpperJaw = tooth.quadrant === 1 || tooth.quadrant === 2 || tooth.quadrant === 5 || tooth.quadrant === 6;
            const jawFullDenture = isUpperJaw ? jawDentures.upperFull : jawDentures.lowerFull;
            const jawPartialDenture = isUpperJaw ? jawDentures.upperPartial : jawDentures.lowerPartial;
            const partialCoversTooth = Boolean(
              jawPartialDenture &&
                ((jawPartialDenture.dentureTeeth || []).includes(tooth.fdi) &&
                  !visual &&
                  !workColorByTooth[tooth.fdi]),
            );
            const workColor =
              visual?.color ||
              workColorByTooth[tooth.fdi] ||
              (state !== 'present' ? ann?.colorHex : undefined) ||
              (jawFullDenture ? jawFullDenture.color || '#9F4074' : undefined) ||
              (partialCoversTooth ? jawPartialDenture?.color || '#0D9488' : undefined);
            const workCode = visual?.bridgeLabel || visual?.shortLabel || workCodeByTooth[tooth.fdi];
            const labelText = formatToothCode(tooth.fdi, numbering);
            const workLabel = visual?.workLabel || workLabelByTooth[tooth.fdi];
            const pillFill = isSel ? '#2563EB' : workColor || '#243B64';
            const pillTextColor = contrastTextColor(pillFill);

            return (
              <g
                key={tooth.fdi}
                data-quick-tooth={tooth.fdi}
                className={cn(!readOnly && 'cursor-pointer')}
                onPointerDown={(e) => {
                  if (readOnly) {
                    setActiveToothForEdit(tooth.fdi);
                    return;
                  }
                  if (connectMode) {
                    if (e.pointerType === 'mouse' && e.button !== 0) return;
                    e.preventDefault();
                    e.stopPropagation();
                    archSwipeRef.current = {
                      pointerId: e.pointerId,
                      codes: new Set([tooth.fdi]),
                      ordered: [tooth.fdi],
                      mode: 'connect',
                      moved: false,
                      x: e.clientX,
                      y: e.clientY,
                    };
                    try {
                      archSvgRef.current?.setPointerCapture(e.pointerId);
                    } catch {}
                    setSwipePreview([tooth.fdi]);
                    return;
                  }
                  // In per-tooth popup mode, support single tap AND smooth touch-drag across multiple teeth!
                  if (onToothClick) {
                    if (e.pointerType === 'touch') {
                      e.preventDefault();
                      archSwipeRef.current = {
                        pointerId: e.pointerId,
                        codes: new Set([tooth.fdi]),
                        ordered: [tooth.fdi],
                        mode: 'assign',
                        moved: false,
                        x: e.clientX,
                        y: e.clientY,
                      };
                      try {
                        archSvgRef.current?.setPointerCapture(e.pointerId);
                      } catch {}
                      setSwipePreview([tooth.fdi]);
                      return;
                    }
                    if (e.pointerType === 'mouse' && e.button !== 0) return;
                    handleDirectToothClick(tooth.fdi);
                    return;
                  }
                  // Touch in default mode: do NOT preventDefault so vertical/horizontal scroll works smoothly!
                  if (e.pointerType === 'touch' && !touchBrushMode) {
                    touchTapRef.current = {
                      code: tooth.fdi,
                      x: e.clientX,
                      y: e.clientY,
                      moved: false,
                    };
                    return;
                  }
                  // Mouse or explicit brush mode
                  if (e.pointerType === 'mouse' && e.button !== 0) return;
                  if (copyModeLabel && onCopyTargetClick) {
                    onCopyTargetClick(tooth.fdi);
                    setActiveToothForEdit(tooth.fdi);
                    return;
                  }
                  if (e.shiftKey && lastClickedToothRef.current) {
                    selectRangeBetween(lastClickedToothRef.current, tooth.fdi);
                    lastClickedToothRef.current = tooth.fdi;
                    return;
                  }
                  const nextMode = selectedSet.has(tooth.fdi) ? 'remove' : 'add';
                  draggingRef.current = { active: true, mode: nextMode };
                  lastClickedToothRef.current = tooth.fdi;
                  applySelectionMode(tooth.fdi, nextMode);
                }}
                onPointerUp={(e) => {
                  if (readOnly) return;
                  if (e.pointerType === 'touch' && !touchBrushMode && touchTapRef.current) {
                    const tap = touchTapRef.current;
                    touchTapRef.current = null;
                    const dx = Math.abs(e.clientX - tap.x);
                    const dy = Math.abs(e.clientY - tap.y);
                    if (!tap.moved && dx < 12 && dy < 12 && tap.code === tooth.fdi) {
                      if (onToothClick) {
                        handleDirectToothClick(tooth.fdi);
                      } else if (copyModeLabel && onCopyTargetClick) {
                        onCopyTargetClick(tooth.fdi);
                        setActiveToothForEdit(tooth.fdi);
                      } else {
                        lastClickedToothRef.current = tooth.fdi;
                        applySelectionMode(tooth.fdi, 'toggle');
                      }
                    }
                  }
                }}
                onPointerEnter={(e) => {
                  setHoveredTooth(tooth.fdi);
                  if (!readOnly && draggingRef.current.active && (e.pointerType !== 'touch' || touchBrushMode)) {
                    applySelectionMode(tooth.fdi, draggingRef.current.mode);
                  }
                }}
                onPointerLeave={() => {
                  if (hoveredTooth === tooth.fdi) setHoveredTooth(null);
                }}
              >
                <title>
                  {`${tooth.fdi} — ${tooth.nameUk}${workLabel ? ` · ${workLabel}` : ''}${
                    ann?.comment ? ` (${ann.comment})` : ''
                  }`}
                </title>

                {/* Tooth Crown Group */}
                <g
                  transform={`translate(${slot.x}, ${slot.y}) rotate(${slot.angle}) scale(${
                    isSel ? slot.scale * 1.07 : slot.scale
                  })`}
                  filter={isSel ? `url(#${selGlowId})` : `url(#${softShadowId})`}
                  style={{ transition: 'transform 140ms ease' }}
                >
                  {/* Generous invisible hit circle for effortless mobile tapping */}
                  <circle cx="0" cy="0" r="20" fill="transparent" />

                  {/* Soft work-color ambient halo so multi-work assignments pop organically */}
                  {workColor && !isSel && state !== 'missing' && (
                    <circle
                      cx="0"
                      cy="0"
                      r="18"
                      fill={workColor}
                      opacity="0.14"
                      pointerEvents="none"
                    />
                  )}

                  {/* Connected group subtle outer ring */}
                  {isGroupHighlighted && !isConnectAnchor && (
                    <circle
                      cx="0"
                      cy="0"
                      r="19.5"
                      fill="none"
                      stroke={workColor || 'var(--btn-bg, #6D28D9)'}
                      strokeWidth="2.3"
                      opacity="0.72"
                    />
                  )}

                  {/* Active anchor ring in connection mode */}
                  {isConnectAnchor && (
                    <>
                      <circle
                        cx="0"
                        cy="0"
                        r="21"
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth="3.2"
                        opacity="0.92"
                      />
                      <circle
                        cx="0"
                        cy="0"
                        r="21"
                        fill="none"
                        stroke="var(--btn-bg, #6D28D9)"
                        strokeWidth="2.2"
                      />
                    </>
                  )}

                  {/* Active keyboard/editing focus halo */}
                  {isActiveFocus && !readOnly && (
                    <circle
                      cx="0"
                      cy="0"
                      r="20"
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth="2.2"
                      strokeDasharray="4 2.5"
                      opacity="0.92"
                    />
                  )}

                  {/* Active selection outer halo */}
                  {isSel && (
                    <circle
                      cx="0"
                      cy="0"
                      r="18.5"
                      fill="none"
                      stroke="#3B82F6"
                      strokeWidth="2.2"
                      opacity="0.4"
                    />
                  )}

                  {/* Abutment precision outer ring */}
                  {state === 'abutment' && (
                    <circle
                      cx="0"
                      cy="0"
                      r="17.5"
                      fill="none"
                      stroke={workColor || '#2563EB'}
                      strokeWidth="1.8"
                      strokeDasharray="3 2"
                    />
                  )}

                  {/* Implant amber precision ring */}
                  {state === 'implant' && (
                    <circle
                      cx="0"
                      cy="0"
                      r="17.5"
                      fill="none"
                      stroke="#D97706"
                      strokeWidth="2.2"
                    />
                  )}

                  <AnatomicalToothSvg
                    idPrefix={connectionGradPrefix}
                    toothCode={tooth.fdi}
                    shape={slot.shape}
                    mirror={slot.mirror}
                    isDark={isDarkDoc}
                    workColor={workColor}
                    isSelected={isSel}
                    state={state}
                  />

                  {/* Missing tooth crisp X */}
                  {state === 'missing' && (
                    <g stroke="#EF4444" strokeWidth="2.2" strokeLinecap="round">
                      <line x1="-7" y1="-7" x2="7" y2="7" />
                      <line x1="7" y1="-7" x2="-7" y2="7" />
                    </g>
                  )}

                  {/* Root post dot */}
                  {state === 'root' && (
                    <circle cx="0" cy="0" r="3.5" fill="#E11D48" stroke="#FFFFFF" strokeWidth="1.2" />
                  )}

                  {/* Assigned work bridge badge (keep single crowns free of center dot so anatomy shines!) */}
                  {workColor && !isSel && state !== 'missing' && visual?.bridgeLabel && (
                    <g pointerEvents="none" transform={`rotate(${-slot.angle})`}>
                      <rect x="-10" y="-6.2" width="20" height="12.4" rx="6.2" fill="rgba(15,23,42,0.82)" stroke="rgba(255,255,255,0.65)" strokeWidth="0.9" />
                      <text
                        x="0"
                        y="2.9"
                        textAnchor="middle"
                        fill="#FFFFFF"
                        className="font-mono-num text-[7.5px] font-extrabold"
                      >
                        {visual.bridgeLabel}
                      </text>
                    </g>
                  )}
                  {workCode && <title>{workCode}</title>}
                </g>

                {/* Crisp FDI Tooth Number positioned radially around arch */}
                <g transform={`translate(${slot.labelX}, ${slot.labelY})`} pointerEvents="none">
                  {(isSel || workColor) && (
                    <rect
                      x="-11"
                      y="-7.5"
                      width="22"
                      height="15"
                      rx="7.5"
                      fill={pillFill}
                    />
                  )}
                  <text
                    x="0"
                    y="3.5"
                    textAnchor="middle"
                    style={isSel || workColor ? { fill: pillTextColor } : undefined}
                    className={cn(
                      'font-mono-num text-[9.5px] font-bold',
                      !(isSel || workColor) && 'fill-slate-500 dark:fill-slate-400',
                    )}
                  >
                    {labelText}
                  </text>
                </g>
              </g>
            );
          })}

          {/* Individual Crown Connections Overlay (follows arch curve, zero solid fill between crowns) */}
          {activeArchConnections.length > 0 && (
            <g className="tooth-connections-layer">
              {activeArchConnections.map((conn) => {
                const isGroupHl = highlightedConnectionKeys.has(conn.key);
                const isRemovableHover = connectMode && !readOnly && hoveredConnectionKey === conn.key;
                const hasGradient =
                  conn.colorA &&
                  conn.colorB &&
                  conn.colorA.toLowerCase() !== conn.colorB.toLowerCase();
                const fill = isRemovableHover
                  ? '#EF4444'
                  : hasGradient
                    ? `url(#${connectionGradPrefix}-${conn.key})`
                    : conn.solidColor;
                const linkThick = isRemovableHover ? 8.8 : isGroupHl ? 7.6 : 6.4;
                const linkLen = isRemovableHover ? conn.linkLen + 1.5 : conn.linkLen;
                return (
                  <g
                    key={conn.key}
                    data-connection-key={conn.key}
                    transform={`translate(${conn.cx}, ${conn.cy}) rotate(${conn.angleDeg})`}
                    className={connectMode && !readOnly ? 'cursor-pointer' : undefined}
                    style={{
                      pointerEvents: connectMode && !readOnly ? 'auto' : 'none',
                      transition: 'opacity 140ms ease',
                    }}
                    onPointerEnter={() => {
                      if (connectMode && !readOnly) setHoveredConnectionKey(conn.key);
                    }}
                    onPointerLeave={() => {
                      setHoveredConnectionKey((prev) => (prev === conn.key ? null : prev));
                    }}
                    onPointerDown={(e) => {
                      if (!connectMode || readOnly) return;
                      e.preventDefault();
                      e.stopPropagation();
                      setHoveredConnectionKey(null);
                      onConnectionRemove?.(conn.from, conn.to);
                    }}
                  >
                    <title>
                      {connectMode && !readOnly
                        ? `З'єднання ${conn.from}–${conn.to} · натисніть, щоб роз'єднати`
                        : `З'єднано: ${conn.from}–${conn.to}`}
                    </title>
                    {connectMode && !readOnly && (
                      <circle cx="0" cy="0" r="10.5" fill="transparent" />
                    )}
                    {isGroupHl && !isRemovableHover && (
                      <rect
                        x={-linkLen / 2 - 2.2}
                        y={-linkThick / 2 - 2.2}
                        width={linkLen + 4.4}
                        height={linkThick + 4.4}
                        rx={(linkThick + 4.4) / 2}
                        fill="none"
                        stroke={conn.solidColor}
                        strokeWidth="2.2"
                        opacity="0.45"
                      />
                    )}
                    <rect
                      x={-linkLen / 2}
                      y={-linkThick / 2}
                      width={linkLen}
                      height={linkThick}
                      rx={linkThick / 2}
                      fill={fill}
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                      filter={`url(#${connShadowId})`}
                    />
                    {isRemovableHover ? (
                      <g stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round">
                        <line x1="-2.2" y1="-2.2" x2="2.2" y2="2.2" />
                        <line x1="2.2" y1="-2.2" x2="-2.2" y2="2.2" />
                      </g>
                    ) : (
                      <circle
                        cx="0"
                        cy="0"
                        r={isGroupHl ? 1.85 : 1.45}
                        fill="#FFFFFF"
                        opacity="0.92"
                        pointerEvents="none"
                      />
                    )}
                  </g>
                );
              })}
            </g>
          )}
        </svg>

        {/* Subtle Hover / Active Tooth Caption */}
        <div className="min-h-6 flex flex-wrap items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 text-center px-2">
          {connectMode && !readOnly ? (
            hoveredConnectionKey ? (
              <span className="font-semibold text-rose-600 dark:text-rose-400">
                Натисніть, щоб видалити з'єднання {hoveredConnectionKey}
              </span>
            ) : pendingConnectTooth ? (
              <span>
                Обрано зуб{' '}
                <strong className="font-mono-num text-slate-900 dark:text-white">
                  {formatToothCode(pendingConnectTooth, numbering)}
                </strong>{' '}
                — натисніть сусідній зуб, щоб з'єднати
              </span>
            ) : (
              <span>Торкніться або проведіть по сусідніх зубах, щоб з'єднати коронки</span>
            )
          ) : hoveredMeta ? (
            <span>
              <strong className="font-mono-num text-slate-800 dark:text-white">
                {hoveredMeta.fdi}
              </strong>{' '}
              · {hoveredMeta.nameUk}
              {workLabelByTooth[hoveredMeta.fdi] && (
                <span className="accent-text font-semibold ml-1.5">
                  ({workLabelByTooth[hoveredMeta.fdi]})
                </span>
              )}
            </span>
          ) : inspectedTooth ? (
            <span>
              Редагується зуб:{' '}
              <strong className="font-mono-num text-amber-600 dark:text-amber-400">
                {formatToothCode(inspectedTooth.fdi, numbering)}
              </strong>{' '}
              · {inspectedTooth.nameUk}
              {workLabelByTooth[inspectedTooth.fdi] && (
                <span className="accent-text font-semibold ml-1.5">
                  [{workLabelByTooth[inspectedTooth.fdi]}]
                </span>
              )}
            </span>
          ) : selectedTeeth.length > 0 ? (
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Обрано: <span className="font-mono-num accent-text">{formatToothRanges(selectedTeeth)}</span>
            </span>
          ) : !readOnly ? (
            <span>
              {onToothClick
                ? 'Виберіть зуб, щоб призначити роботу'
                : 'Оберіть зуб(и) на формулі або використовуйте ← → та Пробіл'}
            </span>
          ) : null}
        </div>
      </div>
      )}
    </div>
  );
};

/**
 * VARIANT 2: Interactive Compact Quadrant Grid (Сітка)
 * Responsive on every screen width without shifting when Quick Assignment toggles.
 */
const InteractiveCompactChart: React.FC<{
  dentition: DentitionType;
  numbering: ToothNumberingSystem;
  toothVisuals: Record<string, ToothVisualInfo>;
  workColorByTooth: Record<string, string>;
  workLabelByTooth: Record<string, string>;
  selectedSet: Set<string>;
  activeTooth: string | null;
  constructions: OrderWorkGroupMeta[];
  jawDentures: ReturnType<typeof extractJawDentures>;
  connections: ToothConnection[];
  highlightedGroupSet: Set<string>;
  highlightedConnectionKeys: Set<string>;
  connectMode: boolean;
  pendingConnectTooth: string | null;
  hoveredConnectionKey: string | null;
  onHoverTooth: (code: string | null) => void;
  onHoverConnection: (key: string | null) => void;
  onToothClick: (code: string) => void;
  onConnectionRemove?: (from: string, to: string) => void;
  onConstructionClick?: (groupId: string) => void;
  readOnly?: boolean;
}> = ({
  dentition,
  numbering,
  toothVisuals,
  workColorByTooth,
  workLabelByTooth,
  selectedSet,
  activeTooth,
  constructions,
  jawDentures,
  connections,
  highlightedGroupSet,
  highlightedConnectionKeys,
  connectMode,
  pendingConnectTooth,
  hoveredConnectionKey,
  onHoverTooth,
  onHoverConnection,
  onToothClick,
  onConnectionRemove,
  onConstructionClick,
  readOnly,
}) => {
  const upperRight = dentition === 'permanent' ? ['18', '17', '16', '15', '14', '13', '12', '11'] : ['55', '54', '53', '52', '51'];
  const upperLeft = dentition === 'permanent' ? ['21', '22', '23', '24', '25', '26', '27', '28'] : ['61', '62', '63', '64', '65'];
  const lowerRight = dentition === 'permanent' ? ['48', '47', '46', '45', '44', '43', '42', '41'] : ['85', '84', '83', '82', '81'];
  const lowerLeft = dentition === 'permanent' ? ['31', '32', '33', '34', '35', '36', '37', '38'] : ['71', '72', '73', '74', '75'];
  const colsClass = dentition === 'permanent' ? 'grid-cols-8' : 'grid-cols-5';
  const connectionSet = useMemo(
    () => new Set(connections.map((c) => `${c.from}-${c.to}`)),
    [connections],
  );

  const renderConnectorDot = (fromCode: string, toCode: string, className: string) => {
    const key = toothConnectionKey(fromCode, toCode);
    if (!key || !connectionSet.has(key)) return null;
    const isHl = highlightedConnectionKeys.has(key);
    const isRemHover = connectMode && hoveredConnectionKey === key;
    const color =
      isRemHover
        ? '#EF4444'
        : toothVisuals[fromCode]?.color ||
          workColorByTooth[fromCode] ||
          toothVisuals[toCode]?.color ||
          workColorByTooth[toCode] ||
          '#16A34A';
    return (
      <button
        type="button"
        aria-label={connectMode ? `Роз'єднати ${fromCode}–${toCode}` : `З'єднано ${fromCode}–${toCode}`}
        title={connectMode ? `З'єднання ${fromCode}–${toCode} · натисніть, щоб роз'єднати` : `З'єднано: ${fromCode}–${toCode}`}
        onPointerEnter={() => connectMode && onHoverConnection(key)}
        onPointerLeave={() => onHoverConnection(null)}
        onClick={(e) => {
          if (!connectMode) return;
          e.stopPropagation();
          onHoverConnection(null);
          onConnectionRemove?.(fromCode, toCode);
        }}
        style={{ backgroundColor: color }}
        className={cn(
          'absolute top-1/2 -translate-y-1/2 z-10 rounded-full border-2 border-white shadow-sm transition-transform flex items-center justify-center',
          isHl || isRemHover ? 'w-3.5 h-3 scale-110' : 'w-3 h-2.5',
          connectMode ? 'cursor-pointer pointer-events-auto' : 'pointer-events-none',
          className,
        )}
      >
        {isRemHover && <span className="text-[7px] leading-none font-black text-white">×</span>}
      </button>
    );
  };

  const renderCell = (code: string, jaw: 'upper' | 'lower', nextCode?: string) => {
    const vis = toothVisuals[code];
    const jawFull = jaw === 'upper' ? jawDentures.upperFull : jawDentures.lowerFull;
    const jawPartial = jaw === 'upper' ? jawDentures.upperPartial : jawDentures.lowerPartial;
    const isPartialTooth = Boolean(
      jawPartial &&
        !vis &&
        !workColorByTooth[code] &&
        (jawPartial.dentureTeeth || []).includes(code),
    );
    const col =
      vis?.color ||
      workColorByTooth[code] ||
      (jawFull ? jawFull.color || '#9F4074' : undefined) ||
      (isPartialTooth ? jawPartial?.color || '#0D9488' : undefined);
    const isGroupHl = highlightedGroupSet.has(code);
    const isAnchor = connectMode && pendingConnectTooth === code;
    const isActive = (!connectMode && activeTooth === code) || selectedSet.has(code);
    const label = formatToothCode(code, numbering);
    const shortTag = vis?.bridgeLabel || vis?.shortLabel || (jawFull ? 'ПП' : isPartialTooth ? 'ЧП' : '·');

    return (
      <div key={code} className="relative min-w-0">
        <button
          data-quick-tooth={code}
          type="button"
          onClick={() => onToothClick(code)}
          onPointerEnter={() => onHoverTooth(code)}
          onPointerLeave={() => onHoverTooth(null)}
          title={vis?.workLabel || workLabelByTooth[code] || (jawFull ? jawFull.groupName : isPartialTooth ? jawPartial?.groupName : `Зуб ${code}`)}
          className={cn(
            'w-full flex flex-col items-center justify-center gap-0.5 sm:gap-1 py-1.5 sm:py-2 px-0.5 rounded-xl border transition-all min-w-0',
            !readOnly && 'cursor-pointer hover:border-[var(--accent)] active:scale-95',
            col
              ? 'text-white border-transparent shadow-xs'
              : 'bg-slate-100/80 dark:bg-white/[0.05] border-slate-200/70 dark:border-white/10 text-slate-700 dark:text-slate-300',
            isGroupHl && !isAnchor && 'ring-2 ring-[var(--btn-bg)]/80 ring-offset-1',
            isAnchor && 'ring-2 ring-[var(--btn-bg)] ring-offset-2 scale-[1.03]',
            isActive && !isAnchor && 'ring-2 ring-amber-400',
            (vis?.role === 'pontic' || isPartialTooth) && 'border-dashed border-2 border-white/80',
          )}
          style={col ? { backgroundColor: col } : undefined}
        >
          {jaw === 'upper' ? (
            <>
              <span className="font-mono-num text-[10px] sm:text-[11px] font-extrabold leading-none">{label}</span>
              <span className="text-[7px] sm:text-[8px] font-bold leading-none opacity-90 truncate max-w-full">
                {shortTag}
              </span>
            </>
          ) : (
            <>
              <span className="text-[7px] sm:text-[8px] font-bold leading-none opacity-90 truncate max-w-full">
                {shortTag}
              </span>
              <span className="font-mono-num text-[10px] sm:text-[11px] font-extrabold leading-none">{label}</span>
            </>
          )}
        </button>
        {nextCode && renderConnectorDot(code, nextCode, '-right-[8px]')}
      </div>
    );
  };

  const upperDenture = jawDentures.upperFull || jawDentures.upperPartial;
  const lowerDenture = jawDentures.lowerFull || jawDentures.lowerPartial;

  return (
    <div className="space-y-3 min-w-0">
      <div className="w-full py-1 space-y-2.5">
        <div
          className={cn(
            'space-y-1.5 rounded-2xl transition-colors',
            upperDenture && 'p-2.5 border-2',
          )}
          style={
            upperDenture
              ? {
                  borderColor: upperDenture.color || '#9F4074',
                  backgroundColor: `${upperDenture.color || '#9F4074'}14`,
                }
              : undefined
          }
        >
          {upperDenture && (
            <button
              type="button"
              onClick={() => onConstructionClick?.(upperDenture.groupId)}
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold text-white cursor-pointer"
              style={{ backgroundColor: upperDenture.color || '#9F4074' }}
            >
              <span>Верхня щелепа · {upperDenture.groupName}</span>
            </button>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_2px_1fr] items-center gap-1.5 sm:gap-2">
            <div className={cn('grid gap-1', colsClass)}>
              {upperRight.map((c, idx) => renderCell(c, 'upper', upperRight[idx + 1]))}
            </div>
            <div className="relative hidden sm:block h-11 bg-slate-300 dark:bg-slate-700 rounded-full">
              {renderConnectorDot(upperRight[upperRight.length - 1], upperLeft[0], 'left-1/2 -translate-x-1/2')}
            </div>
            <div className={cn('grid gap-1', colsClass)}>
              {upperLeft.map((c, idx) => renderCell(c, 'upper', upperLeft[idx + 1]))}
            </div>
          </div>
        </div>

        <div className="h-px bg-slate-200 dark:bg-slate-800" />

        <div
          className={cn(
            'space-y-1.5 rounded-2xl transition-colors',
            lowerDenture && 'p-2.5 border-2',
          )}
          style={
            lowerDenture
              ? {
                  borderColor: lowerDenture.color || '#9F4074',
                  backgroundColor: `${lowerDenture.color || '#9F4074'}14`,
                }
              : undefined
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_2px_1fr] items-center gap-1.5 sm:gap-2">
            <div className={cn('grid gap-1', colsClass)}>
              {lowerRight.map((c, idx) => renderCell(c, 'lower', lowerRight[idx + 1]))}
            </div>
            <div className="relative hidden sm:block h-11 bg-slate-300 dark:bg-slate-700 rounded-full">
              {renderConnectorDot(lowerRight[lowerRight.length - 1], lowerLeft[0], 'left-1/2 -translate-x-1/2')}
            </div>
            <div className={cn('grid gap-1', colsClass)}>
              {lowerLeft.map((c, idx) => renderCell(c, 'lower', lowerLeft[idx + 1]))}
            </div>
          </div>
          {lowerDenture && (
            <button
              type="button"
              onClick={() => onConstructionClick?.(lowerDenture.groupId)}
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold text-white cursor-pointer"
              style={{ backgroundColor: lowerDenture.color || '#9F4074' }}
            >
              <span>Нижня щелепа · {lowerDenture.groupName}</span>
            </button>
          )}
        </div>
      </div>

      {constructions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {constructions.map((gr) => (
            <button
              key={gr.groupId}
              type="button"
              onClick={() => onConstructionClick?.(gr.groupId)}
              style={{ backgroundColor: `${gr.color}1C`, borderColor: `${gr.color}55`, color: gr.color }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold cursor-pointer"
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: gr.color }} />
              {gr.teeth.length > 0 && (
                <span className="font-mono-num">{gr.teeth.map((t) => t.toothCode).join(', ')} ·</span>
              )}
              <span>{gr.groupName}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * Compact DentBridge-style Tooth Summary Grid (inspired by Screenshot #4):
 * Displays 18..11 | 21..28 over 48..41 | 31..38 with colored dots under assigned teeth
 * and a clean legend underneath.
 */
export const CompactToothGrid: React.FC<{
  workColorByTooth: Record<string, string>;
  legend?: Array<{
    title: string;
    color: string;
    toothCodes: string[];
    shade?: string | null;
  }>;
  className?: string;
}> = ({ workColorByTooth, legend = [], className }) => {
  const upperRight = ['18', '17', '16', '15', '14', '13', '12', '11'];
  const upperLeft = ['21', '22', '23', '24', '25', '26', '27', '28'];
  const lowerRight = ['48', '47', '46', '45', '44', '43', '42', '41'];
  const lowerLeft = ['31', '32', '33', '34', '35', '36', '37', '38'];

  const renderCell = (code: string, position: 'upper' | 'lower') => {
    const col = workColorByTooth[code];
    return (
      <div key={code} className="flex flex-col items-center gap-1 min-w-0">
        {position === 'upper' ? (
          <>
            <span
              className={cn(
                'text-[10px] sm:text-[11px] font-mono-num leading-none',
                col
                  ? 'font-extrabold text-slate-900 dark:text-white'
                  : 'font-medium text-slate-400 dark:text-slate-600',
              )}
            >
              {code}
            </span>
            <span
              className={cn('w-2 h-2 rounded-full transition', !col && 'opacity-0')}
              style={col ? { backgroundColor: col } : undefined}
            />
          </>
        ) : (
          <>
            <span
              className={cn('w-2 h-2 rounded-full transition', !col && 'opacity-0')}
              style={col ? { backgroundColor: col } : undefined}
            />
            <span
              className={cn(
                'text-[10px] sm:text-[11px] font-mono-num leading-none',
                col
                  ? 'font-extrabold text-slate-900 dark:text-white'
                  : 'font-medium text-slate-400 dark:text-slate-600',
              )}
            >
              {code}
            </span>
          </>
        )}
      </div>
    );
  };

  return (
    <div className={cn('space-y-3', className)}>
      <div className="overflow-x-auto no-scrollbar">
        <div className="min-w-[300px]">
          {/* Upper */}
          <div className="grid grid-cols-[1fr_1px_1fr] items-end gap-2 pb-2">
            <div className="grid grid-cols-8 gap-0.5">{upperRight.map((c) => renderCell(c, 'upper'))}</div>
            <div className="h-6 bg-slate-200 dark:bg-slate-700/80" />
            <div className="grid grid-cols-8 gap-0.5">{upperLeft.map((c) => renderCell(c, 'upper'))}</div>
          </div>

          <div className="h-px bg-slate-200/80 dark:bg-slate-800" />

          {/* Lower */}
          <div className="grid grid-cols-[1fr_1px_1fr] items-start gap-2 pt-2">
            <div className="grid grid-cols-8 gap-0.5">{lowerRight.map((c) => renderCell(c, 'lower'))}</div>
            <div className="h-6 bg-slate-200 dark:bg-slate-700/80" />
            <div className="grid grid-cols-8 gap-0.5">{lowerLeft.map((c) => renderCell(c, 'lower'))}</div>
          </div>
        </div>
      </div>

      {/* Work Legend (like Screenshot #4 bottom) */}
      {legend.length > 0 && (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
          {legend.map((item, i) => (
            <div key={i} className="flex items-start justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {item.title}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono-num font-bold text-slate-700 dark:text-slate-300">
                  {formatToothRanges(item.toothCodes) || '—'}
                </span>
                {item.shade && (
                  <span
                    className="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold text-slate-800 border border-black/10 inline-flex items-center gap-1"
                    style={{ backgroundColor: VITA_SHADE_COLORS[item.shade] || '#F2D6A0' }}
                  >
                    {item.shade}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * Interactive VITA Porcelain Shade Picker Grid (inspired by Screenshot #5!)
 */
export const VitaShadePicker: React.FC<{
  value: string;
  onChange: (shade: string) => void;
  darkSurface?: boolean;
  includeBleach?: boolean;
}> = ({ value, onChange, darkSurface = false, includeBleach = false }) => {
  const shades = includeBleach
    ? ['A1', 'A2', 'A3', 'A3.5', 'A4', 'B1', 'B2', 'B3', 'B4', 'C1', 'C2', 'C3', 'C4', 'D2', 'D3', 'D4', 'BL1', 'BL2', 'BL3', 'BL4']
    : ['A1', 'A2', 'A3', 'A3.5', 'A4', 'B1', 'B2', 'B3', 'B4', 'C1', 'C2', 'C3', 'C4', 'D2', 'D3', 'D4'];
  const customShades = useCustomShades();
  const customByName = new Map(customShades.map((c) => [c.name, c.color]));
  const allShades = [...shades, ...customShades.map((c) => c.name).filter((n) => !shades.includes(n))];
  // Keep a shade that is no longer in the palette (e.g. a deleted custom one) visible while selected.
  if (value && !allShades.includes(value)) allShades.push(value);

  return (
    <div className="grid grid-cols-8 gap-1.5">
      {allShades.map((sh) => {
        const active = value === sh;
        const bg = VITA_SHADE_COLORS[sh] || customByName.get(sh) || '#F2D6A0';
        return (
          <button
            key={sh}
            type="button"
            title={sh}
            onClick={() => onChange(active ? '' : sh)}
            style={{ backgroundColor: bg, color: VITA_SHADE_COLORS[sh] ? '#0F172A' : shadeTextColor(bg) }}
            className={cn(
              'h-9 sm:h-10 px-1 rounded-xl text-[11px] sm:text-xs font-extrabold flex items-center justify-center relative transition cursor-pointer min-w-0',
              active
                ? darkSurface
                  ? 'ring-2 ring-white ring-offset-2 ring-offset-[#1C2B4B] scale-[1.06] shadow-lg'
                  : 'ring-2 ring-[var(--primary)] ring-offset-2 scale-[1.06] shadow-md'
                : 'opacity-90 hover:opacity-100 hover:scale-[1.03]',
            )}
          >
            <span className="truncate">{sh}</span>
            {active && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-blue-500 text-white flex items-center justify-center shadow">
                <Check className="w-2.5 h-2.5" />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
