import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PERMANENT_TEETH,
  PRIMARY_TEETH,
  VITA_SHADE_COLORS,
  formatToothCode,
  formatToothRanges,
  getSegmentTeeth,
  type DentalChartVariant,
  type DentitionType,
  type OrderWorkGroupMeta,
  type ToothMetadata,
  type ToothNumberingSystem,
  type ToothState,
} from '@dentallab/shared';
import { RotateCcw, SlidersHorizontal, ChevronDown, Check, Copy, Hand, LayoutGrid, CircleDot, Rows3 } from 'lucide-react';
import { cn } from '@/lib/format';
import { useAuthStore } from '@/store/auth';
import { apiRequest } from '@/lib/api';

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

interface ArchSlot {
  x: number;
  y: number;
  angle: number; // degrees, 0 = buccal pointing UP (for upper arch), 180 = buccal pointing DOWN
  scale: number;
  labelX: number;
  labelY: number;
  shape:
    | 'upper_central'
    | 'upper_lateral'
    | 'lower_incisor'
    | 'canine'
    | 'premolar'
    | 'upper_molar'
    | 'lower_molar'
    | 'wisdom';
}

/**
 * Anatomically proportioned horseshoe occlusal arch coordinates (420 x 610 canvas).
 * Upper arch (18..11 | 21..28) curves cleanly upward; lower arch (48..41 | 31..38) curves cleanly downward.
 */
function buildPermanentArchLayout(): Record<string, ArchSlot> {
  const CX = 210;
  // Right half of upper jaw: positions 1 (central incisor) to 8 (wisdom)
  // Coordinates are relative offsets from CX; left half mirrors dx -> -dx and angle -> -angle
  const upperHalf: Array<{
    pos: number;
    dx: number;
    y: number;
    angle: number;
    scale: number;
    shape: ArchSlot['shape'];
    labelOffset: number;
  }> = [
    { pos: 1, dx: -21, y: 66, angle: -8, scale: 1.05, shape: 'upper_central', labelOffset: 30 },
    { pos: 2, dx: -56, y: 76, angle: -23, scale: 0.92, shape: 'upper_lateral', labelOffset: 28 },
    { pos: 3, dx: -86, y: 97, angle: -40, scale: 0.96, shape: 'canine', labelOffset: 29 },
    { pos: 4, dx: -110, y: 126, angle: -56, scale: 0.98, shape: 'premolar', labelOffset: 29 },
    { pos: 5, dx: -128, y: 159, angle: -68, scale: 0.99, shape: 'premolar', labelOffset: 30 },
    { pos: 6, dx: -144, y: 199, angle: -78, scale: 1.15, shape: 'upper_molar', labelOffset: 34 },
    { pos: 7, dx: -155, y: 243, angle: -84, scale: 1.07, shape: 'upper_molar', labelOffset: 33 },
    { pos: 8, dx: -161, y: 282, angle: -88, scale: 0.89, shape: 'wisdom', labelOffset: 29 },
  ];

  // Lower jaw right half: positions 1 (central incisor) to 8 (wisdom)
  const lowerHalf: Array<{
    pos: number;
    dx: number;
    y: number;
    angle: number;
    scale: number;
    shape: ArchSlot['shape'];
    labelOffset: number;
  }> = [
    { pos: 1, dx: -15, y: 544, angle: 186, scale: 0.84, shape: 'lower_incisor', labelOffset: 27 },
    { pos: 2, dx: -44, y: 538, angle: 200, scale: 0.86, shape: 'lower_incisor', labelOffset: 27 },
    { pos: 3, dx: -73, y: 521, angle: 218, scale: 0.95, shape: 'canine', labelOffset: 28 },
    { pos: 4, dx: -99, y: 494, angle: 235, scale: 0.95, shape: 'premolar', labelOffset: 29 },
    { pos: 5, dx: -120, y: 461, angle: 249, scale: 0.98, shape: 'premolar', labelOffset: 30 },
    { pos: 6, dx: -138, y: 421, angle: 259, scale: 1.14, shape: 'lower_molar', labelOffset: 34 },
    { pos: 7, dx: -151, y: 376, angle: 265, scale: 1.06, shape: 'lower_molar', labelOffset: 33 },
    { pos: 8, dx: -159, y: 335, angle: 270, scale: 0.90, shape: 'wisdom', labelOffset: 29 },
  ];

  const layout: Record<string, ArchSlot> = {};

  for (const item of upperHalf) {
    // Q1 (Right upper, 11..18)
    const radR = ((item.angle + 180) * Math.PI) / 180;
    const xR = CX + item.dx;
    layout[`1${item.pos}`] = {
      x: xR,
      y: item.y,
      angle: item.angle,
      scale: item.scale,
      shape: item.shape,
      labelX: xR - Math.sin(radR) * item.labelOffset,
      labelY: item.y + Math.cos(radR) * item.labelOffset,
    };

    // Q2 (Left upper, 21..28) — exact horizontal mirror
    const angleL = -item.angle;
    const radL = ((angleL + 180) * Math.PI) / 180;
    const xL = CX - item.dx;
    layout[`2${item.pos}`] = {
      x: xL,
      y: item.y,
      angle: angleL,
      scale: item.scale,
      shape: item.shape,
      labelX: xL - Math.sin(radL) * item.labelOffset,
      labelY: item.y + Math.cos(radL) * item.labelOffset,
    };
  }

  for (const item of lowerHalf) {
    // Q4 (Right lower, 41..48)
    const radR = ((item.angle + 180) * Math.PI) / 180;
    const xR = CX + item.dx;
    layout[`4${item.pos}`] = {
      x: xR,
      y: item.y,
      angle: item.angle,
      scale: item.scale,
      shape: item.shape,
      labelX: xR - Math.sin(radR) * item.labelOffset,
      labelY: item.y + Math.cos(radR) * item.labelOffset,
    };

    // Q3 (Left lower, 31..38) — exact horizontal mirror
    const angleL = 360 - item.angle;
    const radL = ((angleL + 180) * Math.PI) / 180;
    const xL = CX - item.dx;
    layout[`3${item.pos}`] = {
      x: xL,
      y: item.y,
      angle: angleL,
      scale: item.scale,
      shape: item.shape,
      labelX: xL - Math.sin(radL) * item.labelOffset,
      labelY: item.y + Math.cos(radL) * item.labelOffset,
    };
  }

  return layout;
}

function buildPrimaryArchLayout(): Record<string, ArchSlot> {
  const CX = 210;
  const upperHalf: Array<{
    pos: number;
    dx: number;
    y: number;
    angle: number;
    scale: number;
    shape: ArchSlot['shape'];
    labelOffset: number;
  }> = [
    { pos: 1, dx: -22, y: 100, angle: -10, scale: 1.0, shape: 'upper_central', labelOffset: 30 },
    { pos: 2, dx: -59, y: 112, angle: -28, scale: 0.92, shape: 'upper_lateral', labelOffset: 29 },
    { pos: 3, dx: -92, y: 138, angle: -48, scale: 0.96, shape: 'canine', labelOffset: 30 },
    { pos: 4, dx: -119, y: 177, angle: -66, scale: 1.06, shape: 'upper_molar', labelOffset: 34 },
    { pos: 5, dx: -137, y: 226, angle: -80, scale: 1.12, shape: 'upper_molar', labelOffset: 35 },
  ];

  const lowerHalf: Array<{
    pos: number;
    dx: number;
    y: number;
    angle: number;
    scale: number;
    shape: ArchSlot['shape'];
    labelOffset: number;
  }> = [
    { pos: 1, dx: -18, y: 508, angle: 188, scale: 0.88, shape: 'lower_incisor', labelOffset: 28 },
    { pos: 2, dx: -52, y: 498, angle: 205, scale: 0.9, shape: 'lower_incisor', labelOffset: 28 },
    { pos: 3, dx: -85, y: 472, angle: 226, scale: 0.96, shape: 'canine', labelOffset: 29 },
    { pos: 4, dx: -114, y: 432, angle: 246, scale: 1.06, shape: 'lower_molar', labelOffset: 34 },
    { pos: 5, dx: -134, y: 382, angle: 262, scale: 1.12, shape: 'lower_molar', labelOffset: 35 },
  ];

  const layout: Record<string, ArchSlot> = {};
  for (const item of upperHalf) {
    const radR = ((item.angle + 180) * Math.PI) / 180;
    const xR = CX + item.dx;
    layout[`5${item.pos}`] = {
      x: xR,
      y: item.y,
      angle: item.angle,
      scale: item.scale,
      shape: item.shape,
      labelX: xR - Math.sin(radR) * item.labelOffset,
      labelY: item.y + Math.cos(radR) * item.labelOffset,
    };
    const angleL = -item.angle;
    const radL = ((angleL + 180) * Math.PI) / 180;
    const xL = CX - item.dx;
    layout[`6${item.pos}`] = {
      x: xL,
      y: item.y,
      angle: angleL,
      scale: item.scale,
      shape: item.shape,
      labelX: xL - Math.sin(radL) * item.labelOffset,
      labelY: item.y + Math.cos(radL) * item.labelOffset,
    };
  }
  for (const item of lowerHalf) {
    const radR = ((item.angle + 180) * Math.PI) / 180;
    const xR = CX + item.dx;
    layout[`8${item.pos}`] = {
      x: xR,
      y: item.y,
      angle: item.angle,
      scale: item.scale,
      shape: item.shape,
      labelX: xR - Math.sin(radR) * item.labelOffset,
      labelY: item.y + Math.cos(radR) * item.labelOffset,
    };
    const angleL = 360 - item.angle;
    const radL = ((angleL + 180) * Math.PI) / 180;
    const xL = CX - item.dx;
    layout[`7${item.pos}`] = {
      x: xL,
      y: item.y,
      angle: angleL,
      scale: item.scale,
      shape: item.shape,
      labelX: xL - Math.sin(radL) * item.labelOffset,
      labelY: item.y + Math.cos(radL) * item.labelOffset,
    };
  }
  return layout;
}

const PERMANENT_LAYOUT = buildPermanentArchLayout();
const PRIMARY_LAYOUT = buildPrimaryArchLayout();

/**
 * Renders an anatomically detailed occlusal tooth silhouette centered at (0,0),
 * with buccal/labial surface facing UP (-Y) and lingual/palatal facing DOWN (+Y).
 */
function OcclusalToothArtwork({
  shape,
  fill,
  stroke,
  strokeWidth,
  fissureStroke,
  dashed,
}: {
  shape: ArchSlot['shape'];
  fill: string;
  stroke: string;
  strokeWidth: number;
  fissureStroke: string;
  dashed?: boolean;
}) {
  const dashArr = dashed ? '3 2.5' : undefined;

  switch (shape) {
    case 'upper_central':
      return (
        <g>
          {/* Wide labial-rounded incisor crown */}
          <path
            d="M -15,-11 C -7,-14 7,-14 15,-11 C 17,-4 13,8 7,13 C 2,16 -2,16 -7,13 C -13,8 -17,-4 -15,-11 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArr}
            strokeLinejoin="round"
          />
          {/* Incisal edge ridge & lingual fossa contour */}
          <path
            d="M -11,-8 C -4,-10 4,-10 11,-8"
            fill="none"
            stroke={fissureStroke}
            strokeWidth="1.25"
            strokeLinecap="round"
          />
          <path
            d="M -10,-4 C -8,4 -4,9 0,10 C 4,9 8,4 10,-4"
            fill="none"
            stroke={fissureStroke}
            strokeWidth="1"
            strokeLinecap="round"
            opacity="0.72"
          />
        </g>
      );

    case 'upper_lateral':
      return (
        <g>
          <path
            d="M -13,-10 C -6,-13 6,-13 13,-10 C 15,-3 11,8 6,12 C 2,14 -2,14 -6,12 C -11,8 -15,-3 -13,-10 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArr}
            strokeLinejoin="round"
          />
          <path
            d="M -9,-7 C -3,-9 3,-9 9,-7"
            fill="none"
            stroke={fissureStroke}
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <path
            d="M -8,-3 C -6,4 -3,8 0,9 C 3,8 6,4 8,-3"
            fill="none"
            stroke={fissureStroke}
            strokeWidth="0.95"
            opacity="0.7"
          />
        </g>
      );

    case 'lower_incisor':
      return (
        <g>
          <path
            d="M -11,-10 C -5,-12 5,-12 11,-10 C 13,-2 9,8 5,12 C 2,14 -2,14 -5,12 C -9,8 -13,-2 -11,-10 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArr}
            strokeLinejoin="round"
          />
          <path
            d="M -7,-7 L 7,-7"
            fill="none"
            stroke={fissureStroke}
            strokeWidth="1.25"
            strokeLinecap="round"
          />
          <path
            d="M -6,-3 C -4,4 -2,8 0,9 C 2,8 4,4 6,-3"
            fill="none"
            stroke={fissureStroke}
            strokeWidth="0.95"
            opacity="0.65"
          />
        </g>
      );

    case 'canine':
      return (
        <g>
          <path
            d="M 0,-15 C 8,-14 14,-7 13,1 C 12,9 6,14 0,15 C -6,14 -12,9 -13,1 C -14,-7 -8,-14 0,-15 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArr}
            strokeLinejoin="round"
          />
          {/* Central cusp ridge */}
          <path
            d="M 0,-11 C 0,-3 0,4 0,10 M -8,-5 C -4,-7 4,-7 8,-5"
            fill="none"
            stroke={fissureStroke}
            strokeWidth="1.15"
            strokeLinecap="round"
            opacity="0.82"
          />
        </g>
      );

    case 'premolar':
      return (
        <g>
          <path
            d="M 0,-14 C 9,-14 15,-8 15,0 C 15,8 9,14 0,14 C -9,14 -15,8 -15,0 C -15,-8 -9,-14 0,-14 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArr}
          />
          {/* Mesiodistal central groove & cusp pits */}
          <path
            d="M -9,0 C -3,1.5 3,1.5 9,0 M -7,-2 L -10,-4 M -7,2 L -10,4 M 7,-2 L 10,-4 M 7,2 L 10,4"
            fill="none"
            stroke={fissureStroke}
            strokeWidth="1.15"
            strokeLinecap="round"
            opacity="0.85"
          />
        </g>
      );

    case 'upper_molar':
      return (
        <g>
          {/* Rhomboid 4-cusp maxillary molar */}
          <path
            d="M -11,-15 C -4,-17 5,-17 12,-14 C 17,-10 18,-2 16,6 C 14,13 7,17 -1,16 C -10,16 -16,12 -17,4 C -18,-4 -16,-12 -11,-15 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArr}
            strokeLinejoin="round"
          />
          {/* Occlusal H / oblique ridge fissures */}
          <path
            d="M -11,-1 C -4,0 4,-2 11,1 M -2,-11 C -1,-4 -1,3 -3,11 M 5,-10 C 3,-3 5,4 7,10"
            fill="none"
            stroke={fissureStroke}
            strokeWidth="1.25"
            strokeLinecap="round"
            opacity="0.88"
          />
          <circle cx="-1" cy="0" r="1.4" fill={fissureStroke} opacity="0.6" />
        </g>
      );

    case 'lower_molar':
      return (
        <g>
          {/* Broad 4/5-cusp mandibular molar */}
          <path
            d="M -13,-14 C -6,-17 6,-17 13,-14 C 18,-9 18,0 16,8 C 14,15 6,17 0,16 C -6,17 -14,15 -16,8 C -18,0 -18,-9 -13,-14 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArr}
            strokeLinejoin="round"
          />
          {/* Crisp anatomical cross fissure */}
          <path
            d="M -12,0 C -4,1.2 4,1.2 12,0 M 0,-12 C 0.8,-4 -0.8,4 0,12 M -7,-6 L -3,-2 M 7,-6 L 3,-2 M -6,6 L -2,2 M 6,6 L 2,2"
            fill="none"
            stroke={fissureStroke}
            strokeWidth="1.25"
            strokeLinecap="round"
            opacity="0.88"
          />
          <circle cx="0" cy="0.5" r="1.5" fill={fissureStroke} opacity="0.6" />
        </g>
      );

    case 'wisdom':
      return (
        <g>
          <path
            d="M -10,-12 C -3,-15 6,-14 11,-10 C 15,-5 15,3 12,9 C 8,14 -1,15 -8,12 C -14,8 -15,-1 -13,-7 C -12,-10 -11,-11 -10,-12 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArr}
            strokeLinejoin="round"
          />
          <path
            d="M -8,0 C -2,1 3,0 8,-1 M 0,-8 C 0,-2 -1,3 1,8"
            fill="none"
            stroke={fissureStroke}
            strokeWidth="1.15"
            strokeLinecap="round"
            opacity="0.82"
          />
        </g>
      );
  }
}

export const DentalChart: React.FC<{
  selectedTeeth: string[];
  onSelectionChange?: (codes: string[]) => void;
  activeTooth?: string | null;
  onActiveToothChange?: (code: string | null) => void;
  onToothClick?: (code: string) => void;
  annotations: ToothAnnotation[];
  onAnnotationsChange?: (next: ToothAnnotation[]) => void;
  workColorByTooth?: Record<string, string>;
  workLabelByTooth?: Record<string, string>;
  workCodeByTooth?: Record<string, string>;
  toothVisuals?: Record<string, ToothVisualInfo>;
  constructions?: OrderWorkGroupMeta[];
  onConstructionClick?: (groupId: string) => void;
  variant?: DentalChartVariant;
  onVariantChange?: (v: DentalChartVariant) => void;
  copyModeLabel?: string | null;
  onCopyTargetClick?: (code: string) => void;
  readOnly?: boolean;
  compact?: boolean;
}> = ({
  selectedTeeth,
  onSelectionChange,
  activeTooth: controlledActiveTooth,
  onActiveToothChange,
  onToothClick,
  annotations,
  onAnnotationsChange,
  workColorByTooth = {},
  workLabelByTooth = {},
  workCodeByTooth = {},
  toothVisuals = {},
  constructions = [],
  onConstructionClick,
  variant: controlledVariant,
  onVariantChange,
  copyModeLabel = null,
  onCopyTargetClick,
  readOnly = false,
  compact = false,
}) => {
  const { t } = useTranslation();
  const { preferences, setPreferences } = useAuthStore();
  const defaultSystem = preferences.toothNumbering || 'FDI';

  const [dentition, setDentition] = useState<DentitionType>('permanent');
  const [numbering, setNumbering] = useState<ToothNumberingSystem>(defaultSystem);
  const [internalVariant, setInternalVariant] = useState<DentalChartVariant>(
    preferences.dentalChartVariant || 'tiles',
  );
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [hoveredTooth, setHoveredTooth] = useState<string | null>(null);
  const [internalActiveTooth, setInternalActiveTooth] = useState<string | null>(null);
  const [touchBrushMode, setTouchBrushMode] = useState(false);

  const chartVariant: DentalChartVariant = controlledVariant || internalVariant;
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
  const selectedSet = useMemo(() => new Set(selectedTeeth), [selectedTeeth]);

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
      {/* 3-Variant Formula Switcher + Quick Options Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Variant Switcher: 1. Дуга | 2. Сітка | 3. Плитки */}
        <div className="inline-flex items-center p-1 rounded-full liquid-glass-pill border border-slate-200/70 dark:border-white/12">
          {(
            [
              { id: 'arch' as const, label: 'Дуга', icon: CircleDot },
              { id: 'compact' as const, label: 'Сітка', icon: Rows3 },
              { id: 'tiles' as const, label: 'Плитки', icon: LayoutGrid },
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
      {/* VARIANT 3: TILES DENTAL CHART (Directly modeled after Photo 1!)   */}
      {/* ================================================================= */}
      {chartVariant === 'tiles' && (
        <TilesDentalChart
          dentition={dentition}
          numbering={numbering}
          toothVisuals={toothVisuals}
          workColorByTooth={workColorByTooth}
          workLabelByTooth={workLabelByTooth}
          selectedSet={selectedSet}
          activeTooth={activeToothForEdit}
          constructions={constructions}
          onToothClick={handleDirectToothClick}
          onConstructionClick={onConstructionClick}
          readOnly={readOnly}
        />
      )}

      {/* ================================================================= */}
      {/* VARIANT 2: COMPACT INTERACTIVE GRID                               */}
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
          onToothClick={handleDirectToothClick}
          onConstructionClick={onConstructionClick}
          readOnly={readOnly}
        />
      )}

      {/* ================================================================= */}
      {/* VARIANT 1: ANATOMICAL CURVED OCCLUSAL ARCH                        */}
      {/* ================================================================= */}
      {chartVariant === 'arch' && (
      <div
        className={cn(
          'relative flex flex-col items-center justify-center',
          compact ? 'py-1' : 'py-1.5',
        )}
      >
        <svg
          viewBox="0 0 420 610"
          className={cn(
            'w-full h-auto',
            touchBrushMode ? 'touch-none' : 'touch-pan-y',
            compact ? 'max-w-[300px]' : 'max-w-[430px] mx-auto',
          )}
          role="img"
          aria-label="Інтерактивна зубна формула FDI"
          onPointerMove={(e) => {
            if (touchTapRef.current) {
              const dx = Math.abs(e.clientX - touchTapRef.current.x);
              const dy = Math.abs(e.clientY - touchTapRef.current.y);
              if (dx > 10 || dy > 10) {
                touchTapRef.current.moved = true;
              }
            }
          }}
          onPointerCancel={() => {
            draggingRef.current.active = false;
            touchTapRef.current = null;
          }}
        >
          <defs>
            {/* Silky porcelain tooth gradient — Light mode (DentBridge aesthetic) */}
            <radialGradient id="toothPearlLight" cx="38%" cy="32%" r="72%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="58%" stopColor="#EBEEF5" />
              <stop offset="100%" stopColor="#C9D1DF" />
            </radialGradient>

            {/* Silky porcelain tooth gradient — Dark mode */}
            <radialGradient id="toothPearlDark" cx="38%" cy="32%" r="72%">
              <stop offset="0%" stopColor="#42506B" />
              <stop offset="60%" stopColor="#2B364E" />
              <stop offset="100%" stopColor="#1D263A" />
            </radialGradient>

            {/* Selected vibrant blue-navy sheen */}
            <radialGradient id="toothSelectedGrad" cx="35%" cy="30%" r="75%">
              <stop offset="0%" stopColor="#60A5FA" />
              <stop offset="65%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#1D4ED8" />
            </radialGradient>

            <filter id="toothSoftShadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="1.5" stdDeviation="1.8" floodColor="#1E293B" floodOpacity="0.16" />
            </filter>

            <filter id="toothSelGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="2" stdDeviation="3.2" floodColor="#3B82F6" floodOpacity="0.45" />
            </filter>
          </defs>

          {/* Subtle anatomical midline & quadrant hint */}
          <line
            x1="210"
            y1="38"
            x2="210"
            y2="572"
            stroke="currentColor"
            strokeOpacity="0.06"
            strokeWidth="1"
            strokeDasharray="4 4"
          />

          {/* Center jaw labels inside the arch whitespace */}
          <text
            x="210"
            y="222"
            textAnchor="middle"
            className="fill-slate-400/75 dark:fill-slate-500/70 text-[10px] font-bold uppercase tracking-[0.16em]"
          >
            Верхня
          </text>
          <text
            x="210"
            y="396"
            textAnchor="middle"
            className="fill-slate-400/75 dark:fill-slate-500/70 text-[10px] font-bold uppercase tracking-[0.16em]"
          >
            Нижня
          </text>

          {/* Subtle R / L orientation markers */}
          <text
            x="26"
            y="310"
            textAnchor="middle"
            className="fill-slate-400/70 dark:fill-slate-500 text-[11px] font-extrabold"
          >
            R
          </text>
          <text
            x="394"
            y="310"
            textAnchor="middle"
            className="fill-slate-400/70 dark:fill-slate-500 text-[11px] font-extrabold"
          >
            L
          </text>

          {/* Center live selection summary pill inside arch */}
          {selectedTeeth.length > 0 && !readOnly && (
            <g transform="translate(210, 305)">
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
            const isActiveFocus = activeToothForEdit === tooth.fdi;
            const workColor =
              visual?.color || workColorByTooth[tooth.fdi] || (state !== 'present' ? ann?.colorHex : undefined);
            const workCode = visual?.bridgeLabel || visual?.shortLabel || workCodeByTooth[tooth.fdi];
            const isDarkDoc =
              typeof document !== 'undefined' &&
              document.documentElement.classList.contains('dark');

            const toothFill =
              state === 'missing'
                ? 'transparent'
                : isSel
                  ? 'url(#toothSelectedGrad)'
                  : workColor
                    ? workColor
                    : isDarkDoc
                      ? 'url(#toothPearlDark)'
                      : 'url(#toothPearlLight)';

            const toothStroke = isSel
              ? '#1D4ED8'
              : isActiveFocus
                ? '#F59E0B'
                : workColor
                  ? workColor
                  : state === 'missing'
                    ? '#94A3B8'
                    : isDarkDoc
                      ? '#64748B'
                      : '#7A8599';

            const fissureStroke = isSel
              ? 'rgba(255,255,255,0.65)'
              : workColor
                ? 'rgba(255,255,255,0.55)'
                : isDarkDoc
                  ? 'rgba(203,213,225,0.42)'
                  : 'rgba(100,116,139,0.58)';

            const labelText = formatToothCode(tooth.fdi, numbering);
            const workLabel = visual?.workLabel || workLabelByTooth[tooth.fdi];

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
                  // In per-tooth popup mode, every click opens the work selection modal directly!
                  if (onToothClick) {
                    if (e.pointerType === 'touch') {
                      touchTapRef.current = {
                        code: tooth.fdi,
                        x: e.clientX,
                        y: e.clientY,
                        moved: false,
                      };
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
                  filter={isSel ? 'url(#toothSelGlow)' : 'url(#toothSoftShadow)'}
                  style={{ transition: 'transform 140ms ease' }}
                >
                  {/* Generous invisible hit circle for effortless mobile tapping */}
                  <circle cx="0" cy="0" r="20" fill="transparent" />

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
                      r="17"
                      fill="none"
                      stroke="#2563EB"
                      strokeWidth="1.8"
                      strokeDasharray="3 2"
                    />
                  )}

                  {/* Implant amber precision ring */}
                  {state === 'implant' && (
                    <circle
                      cx="0"
                      cy="0"
                      r="17"
                      fill="none"
                      stroke="#D97706"
                      strokeWidth="2.2"
                    />
                  )}

                  <OcclusalToothArtwork
                    shape={slot.shape}
                    fill={toothFill}
                    stroke={toothStroke}
                    strokeWidth={isSel ? 2 : 1.45}
                    fissureStroke={fissureStroke}
                    dashed={state === 'missing' || state === 'pontic'}
                  />

                  {/* Subtle glossy porcelain specular highlight */}
                  {state !== 'missing' && (
                    <ellipse
                      cx="-3.5"
                      cy="-5.5"
                      rx="5.5"
                      ry="2.6"
                      fill="#FFFFFF"
                      opacity={isSel ? 0.3 : workColor ? 0.25 : 0.45}
                      pointerEvents="none"
                    />
                  )}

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

                  {/* Assigned work bridge/role short badge */}
                  {workColor && !isSel && state !== 'missing' && (
                    <g pointerEvents="none">
                      {visual?.bridgeLabel ? (
                        <>
                          <rect x="-10" y="-6" width="20" height="12" rx="6" fill="rgba(15,23,42,0.78)" />
                          <text
                            x="0"
                            y="3"
                            textAnchor="middle"
                            fill="#FFFFFF"
                            className="font-mono-num text-[7.5px] font-extrabold"
                          >
                            {visual.bridgeLabel}
                          </text>
                        </>
                      ) : (
                        <circle cx="0" cy="0" r="3.4" fill="#FFFFFF" opacity="0.92" />
                      )}
                      {workCode && <title>{workCode}</title>}
                    </g>
                  )}
                </g>

                {/* Crisp FDI Tooth Number positioned radially along inner arch */}
                <g transform={`translate(${slot.labelX}, ${slot.labelY})`} pointerEvents="none">
                  {(isSel || workColor) && (
                    <rect
                      x="-11"
                      y="-7.5"
                      width="22"
                      height="15"
                      rx="7.5"
                      fill={isSel ? '#2563EB' : workColor || '#243B64'}
                    />
                  )}
                  <text
                    x="0"
                    y="3.5"
                    textAnchor="middle"
                    className={cn(
                      'font-mono-num text-[9.5px] font-bold',
                      isSel || workColor
                        ? 'fill-white'
                        : 'fill-slate-500 dark:fill-slate-400',
                    )}
                  >
                    {labelText}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>

        {/* Subtle Hover / Active Tooth Caption */}
        <div className="min-h-6 flex flex-wrap items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 text-center px-2">
          {hoveredMeta ? (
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
 * VARIANT 3 (Photo 1): Clean Tile-Button Dental Formula!
 * Upper rows: 18..11, 21..28 | Lower rows: 48..41, 31..38
 * Each tooth is a crisp tactile button that displays assigned work color, bridge badge (М1/М2),
 * role (Оп/Понт), and short work label. Summary pills appear directly beneath!
 */
const TilesDentalChart: React.FC<{
  dentition: DentitionType;
  numbering: ToothNumberingSystem;
  toothVisuals: Record<string, ToothVisualInfo>;
  workColorByTooth: Record<string, string>;
  workLabelByTooth: Record<string, string>;
  selectedSet: Set<string>;
  activeTooth: string | null;
  constructions: OrderWorkGroupMeta[];
  onToothClick: (code: string) => void;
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
  onToothClick,
  onConstructionClick,
  readOnly,
}) => {
  const rows =
    dentition === 'permanent'
      ? [
          { label: 'Верхня права (18–11)', codes: ['18', '17', '16', '15', '14', '13', '12', '11'] },
          { label: 'Верхня ліва (21–28)', codes: ['21', '22', '23', '24', '25', '26', '27', '28'] },
          { label: 'Нижня права (48–41)', codes: ['48', '47', '46', '45', '44', '43', '42', '41'] },
          { label: 'Нижня ліва (31–38)', codes: ['31', '32', '33', '34', '35', '36', '37', '38'] },
        ]
      : [
          { label: 'Верхня права (55–51)', codes: ['55', '54', '53', '52', '51'] },
          { label: 'Верхня ліва (61–65)', codes: ['61', '62', '63', '64', '65'] },
          { label: 'Нижня права (85–81)', codes: ['85', '84', '83', '82', '81'] },
          { label: 'Нижня ліва (71–75)', codes: ['71', '72', '73', '74', '75'] },
        ];

  const renderRow = (codes: string[]) => (
    <div
      className={cn(
        'grid gap-1.5 sm:gap-2',
        dentition === 'permanent' ? 'grid-cols-8' : 'grid-cols-5',
      )}
    >
      {codes.map((code) => {
        const vis = toothVisuals[code];
        const color = vis?.color || workColorByTooth[code];
        const isAssigned = Boolean(color);
        const isActive = activeTooth === code || selectedSet.has(code);
        const label = formatToothCode(code, numbering);
        const workTitle = vis?.workLabel || workLabelByTooth[code];

        return (
          <button
            key={code}
            data-quick-tooth={code}
            type="button"
            disabled={readOnly && !isAssigned}
            onClick={() => onToothClick(code)}
            title={workTitle ? `${code}: ${workTitle}${vis?.roleShort ? ` (${vis.roleShort})` : ''}` : `Зуб ${code}`}
            style={
              isAssigned
                ? {
                    backgroundColor: color,
                    borderColor: color,
                    boxShadow: `0 6px 16px ${color}42`,
                  }
                : undefined
            }
            className={cn(
              'relative min-h-[52px] sm:min-h-[60px] rounded-xl sm:rounded-2xl border flex flex-col items-center justify-center px-1 py-1 transition-all duration-150 select-none',
              !readOnly && 'cursor-pointer active:scale-95 hover:scale-[1.03]',
              isAssigned
                ? 'text-white'
                : 'bg-slate-800/90 dark:bg-white/[0.08] border-slate-700/80 dark:border-white/12 text-slate-100 hover:bg-slate-700 dark:hover:bg-white/[0.14]',
              isActive && 'ring-2 ring-amber-400 ring-offset-2 ring-offset-white dark:ring-offset-slate-950',
              vis?.role === 'pontic' && 'border-dashed border-2 border-white/80',
            )}
          >
            {/* Bridge badge (М1, М2) */}
            {vis?.bridgeLabel && (
              <span className="absolute -top-1.5 -right-1 px-1.5 py-0.2 rounded-full bg-slate-950/90 text-white text-[9px] font-extrabold font-mono-num border border-white/25 shadow-xs">
                {vis.bridgeLabel}
              </span>
            )}

            {/* Tooth Number */}
            <span className="font-mono-num font-extrabold text-sm sm:text-base leading-none">
              {label}
            </span>

            {/* Short Work / Role Label */}
            {isAssigned && (vis?.shortLabel || vis?.roleShort) && (
              <span className="mt-1 text-[9px] sm:text-[10px] font-bold leading-none opacity-95 truncate max-w-full px-0.5">
                {vis?.roleShort ? `${vis.shortLabel || ''}·${vis.roleShort}` : vis.shortLabel}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-3.5">
      {/* Upper Jaw Block */}
      <div className="rounded-2xl bg-slate-950/95 dark:bg-black/45 border border-slate-800/90 dark:border-white/10 p-3 sm:p-4 space-y-2.5 shadow-inner">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Верхня щелепа
          </span>
          <span className="text-[10px] text-slate-500">18–11 / 21–28</span>
        </div>
        {renderRow(rows[0].codes)}
        {renderRow(rows[1].codes)}

        <div className="h-px bg-white/10 my-2" />

        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Нижня щелепа
          </span>
          <span className="text-[10px] text-slate-500">48–41 / 31–38</span>
        </div>
        {renderRow(rows[2].codes)}
        {renderRow(rows[3].codes)}

        {/* Construction Summary Pills directly beneath tiles (like Photo 1 green pill!) */}
        {constructions.length > 0 && (
          <div className="pt-2.5 flex flex-wrap gap-1.5">
            {constructions.map((gr) => {
              const codes = gr.teeth.map((t) => t.toothCode);
              return (
                <button
                  key={gr.groupId}
                  type="button"
                  onClick={() => onConstructionClick?.(gr.groupId)}
                  style={{
                    backgroundColor: `${gr.color}26`,
                    borderColor: `${gr.color}66`,
                    color: '#FFFFFF',
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-bold transition hover:brightness-110 cursor-pointer"
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: gr.color }}
                  />
                  <span className="font-mono-num">
                    {codes.length > 0 ? codes.join(', ') : 'Без прив’язки до зубів'}
                  </span>
                  <span className="opacity-70">—</span>
                  <span>{gr.groupName}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {!readOnly && (
        <div className="text-center text-xs text-slate-500 dark:text-slate-400">
          Виберіть зуб, щоб призначити роботу
        </div>
      )}
    </div>
  );
};

/**
 * VARIANT 2: Interactive Compact Quadrant Grid (18..11 | 21..28 over 48..41 | 31..38)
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
  onToothClick: (code: string) => void;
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
  onToothClick,
  onConstructionClick,
  readOnly,
}) => {
  const upperRight = dentition === 'permanent' ? ['18', '17', '16', '15', '14', '13', '12', '11'] : ['55', '54', '53', '52', '51'];
  const upperLeft = dentition === 'permanent' ? ['21', '22', '23', '24', '25', '26', '27', '28'] : ['61', '62', '63', '64', '65'];
  const lowerRight = dentition === 'permanent' ? ['48', '47', '46', '45', '44', '43', '42', '41'] : ['85', '84', '83', '82', '81'];
  const lowerLeft = dentition === 'permanent' ? ['31', '32', '33', '34', '35', '36', '37', '38'] : ['71', '72', '73', '74', '75'];
  const colsClass = dentition === 'permanent' ? 'grid-cols-8' : 'grid-cols-5';

  const renderCell = (code: string, jaw: 'upper' | 'lower') => {
    const vis = toothVisuals[code];
    const col = vis?.color || workColorByTooth[code];
    const isActive = activeTooth === code || selectedSet.has(code);
    const label = formatToothCode(code, numbering);

    return (
      <button
        key={code}
        data-quick-tooth={code}
        type="button"
        onClick={() => onToothClick(code)}
        title={vis?.workLabel || workLabelByTooth[code] || `Зуб ${code}`}
        className={cn(
          'flex flex-col items-center justify-center gap-1 py-2 px-0.5 rounded-xl border transition-all',
          !readOnly && 'cursor-pointer hover:border-[var(--accent)] active:scale-95',
          col
            ? 'text-white border-transparent shadow-xs'
            : 'bg-slate-100/80 dark:bg-white/[0.05] border-slate-200/70 dark:border-white/10 text-slate-700 dark:text-slate-300',
          isActive && 'ring-2 ring-amber-400',
          vis?.role === 'pontic' && 'border-dashed border-2 border-white/80',
        )}
        style={col ? { backgroundColor: col } : undefined}
      >
        {jaw === 'upper' ? (
          <>
            <span className="font-mono-num text-[11px] font-extrabold leading-none">{label}</span>
            <span className="text-[8px] font-bold leading-none opacity-90 truncate max-w-full">
              {vis?.bridgeLabel || vis?.shortLabel || '·'}
            </span>
          </>
        ) : (
          <>
            <span className="text-[8px] font-bold leading-none opacity-90 truncate max-w-full">
              {vis?.bridgeLabel || vis?.shortLabel || '·'}
            </span>
            <span className="font-mono-num text-[11px] font-extrabold leading-none">{label}</span>
          </>
        )}
      </button>
    );
  };

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto no-scrollbar py-1">
        <div className="quick-compact-chart min-w-[460px] space-y-2">
          <div className="grid grid-cols-[1fr_2px_1fr] items-center gap-2">
            <div className={cn('grid gap-1', colsClass)}>{upperRight.map((c) => renderCell(c, 'upper'))}</div>
            <div className="h-11 bg-slate-300 dark:bg-slate-700 rounded-full" />
            <div className={cn('grid gap-1', colsClass)}>{upperLeft.map((c) => renderCell(c, 'upper'))}</div>
          </div>

          <div className="h-px bg-slate-200 dark:bg-slate-800" />

          <div className="grid grid-cols-[1fr_2px_1fr] items-center gap-2">
            <div className={cn('grid gap-1', colsClass)}>{lowerRight.map((c) => renderCell(c, 'lower'))}</div>
            <div className="h-11 bg-slate-300 dark:bg-slate-700 rounded-full" />
            <div className={cn('grid gap-1', colsClass)}>{lowerLeft.map((c) => renderCell(c, 'lower'))}</div>
          </div>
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
              <span className="font-mono-num">{gr.teeth.map((t) => t.toothCode).join(', ')}</span>
              <span>· {gr.groupName}</span>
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

  return (
    <div className="grid grid-cols-8 gap-1.5">
      {shades.map((sh) => {
        const active = value === sh;
        return (
          <button
            key={sh}
            type="button"
            onClick={() => onChange(active ? '' : sh)}
            style={{ backgroundColor: VITA_SHADE_COLORS[sh] || '#F2D6A0' }}
            className={cn(
              'h-9 sm:h-10 rounded-xl text-[11px] sm:text-xs font-extrabold text-slate-900 flex items-center justify-center relative transition cursor-pointer',
              active
                ? darkSurface
                  ? 'ring-2 ring-white ring-offset-2 ring-offset-[#1C2B4B] scale-[1.06] shadow-lg'
                  : 'ring-2 ring-[var(--primary)] ring-offset-2 scale-[1.06] shadow-md'
                : 'opacity-90 hover:opacity-100 hover:scale-[1.03]',
            )}
          >
            {sh}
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
