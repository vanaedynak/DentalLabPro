import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PERMANENT_TEETH,
  PRIMARY_TEETH,
  formatToothCode,
  getSegmentTeeth,
  type DentitionType,
  type ToothMetadata,
  type ToothNumberingSystem,
  type ToothState,
} from '@dentallab/shared';
import { MessageSquare, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/format';
import { useAuthStore } from '@/store/auth';

export interface ToothAnnotation {
  toothCode: string;
  dentition: DentitionType;
  state: ToothState;
  colorHex?: string | null;
  comment?: string | null;
}

const STATE_COLORS: Record<ToothState, string> = {
  present: '#0D9488',
  abutment: '#2563EB',
  pontic: '#7C3AED',
  implant: '#D97706',
  missing: '#94A3B8',
  root: '#E11D48',
};

const QUICK_COLORS = ['#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#D97706', '#059669', '#EF4444'];

function ToothSvg({
  tooth,
  isSelected,
  annotation,
  workColor,
}: {
  tooth: ToothMetadata;
  isSelected: boolean;
  annotation?: ToothAnnotation;
  workColor?: string;
}) {
  const state = annotation?.state || 'present';
  const fillColor =
    state === 'missing'
      ? 'transparent'
      : annotation?.colorHex || workColor || (isSelected ? 'var(--accent)' : '');
  const isUpper = tooth.jaw === 'upper';

  // Anatomically distinct crown silhouettes by tooth type
  const crownPath =
    tooth.kind === 'molar'
      ? 'M6,10 C6,4 13,3 17,6 C21,3 28,4 28,10 L27,25 C27,30 22,32 17,30 C12,32 7,30 7,25 Z'
      : tooth.kind === 'premolar'
        ? 'M8,9 C8,4 14,3 17,5 C20,3 26,4 26,9 L25,25 C25,30 20,31 17,30 C14,31 9,30 9,25 Z'
        : tooth.kind === 'canine'
          ? 'M9,11 C9,6 14,2 17,2 C20,2 25,6 25,11 L23,26 C22,30 19,31 17,31 C15,31 12,30 11,26 Z'
          : 'M9,6 C12,4 22,4 25,6 L24,27 C24,30 21,31 17,31 C13,31 10,30 10,27 Z';

  return (
    <svg
      viewBox="0 0 34 40"
      className={cn(
        'w-7 h-9 sm:w-8 sm:h-10 transition-transform duration-150',
        isUpper ? '' : 'scale-y-[-1]',
      )}
    >
      {/* Implant screw indicator */}
      {state === 'implant' && (
        <g stroke="#D97706" strokeWidth="1.6" fill="none">
          <line x1="17" y1="29" x2="17" y2="39" />
          <line x1="13" y1="32" x2="21" y2="32" />
          <line x1="13.5" y1="35" x2="20.5" y2="35" />
          <line x1="14.5" y1="38" x2="19.5" y2="38" />
        </g>
      )}

      {/* Abutment outer precision ring */}
      {state === 'abutment' && (
        <rect
          x="3"
          y="2"
          width="28"
          height="32"
          rx="8"
          fill="none"
          stroke="#2563EB"
          strokeWidth="2"
          strokeDasharray="3 2"
        />
      )}

      {/* Crown path */}
      <path
        d={crownPath}
        fill={fillColor || (state === 'missing' ? 'none' : 'currentColor')}
        fillOpacity={
          state === 'missing' ? 0 : fillColor ? (state === 'pontic' ? 0.45 : 0.85) : 0.08
        }
        stroke={
          isSelected
            ? 'var(--accent)'
            : fillColor || (state === 'missing' ? '#94A3B8' : 'currentColor')
        }
        strokeWidth={isSelected ? 2.4 : 1.4}
        strokeDasharray={state === 'pontic' || state === 'missing' ? '3 2' : undefined}
        className="text-slate-400 dark:text-slate-500"
      />

      {/* Missing cross */}
      {state === 'missing' && (
        <g stroke="#EF4444" strokeWidth="2" strokeLinecap="round">
          <line x1="8" y1="8" x2="26" y2="28" />
          <line x1="26" y1="8" x2="8" y2="28" />
        </g>
      )}

      {/* Root/Post marker */}
      {state === 'root' && (
        <path d="M17,9 L17,27 M13,17 L21,17" stroke="#E11D48" strokeWidth="2.2" strokeLinecap="round" />
      )}
    </svg>
  );
}

export const DentalChart: React.FC<{
  selectedTeeth: string[];
  onSelectionChange?: (codes: string[]) => void;
  annotations: ToothAnnotation[];
  onAnnotationsChange?: (next: ToothAnnotation[]) => void;
  workColorByTooth?: Record<string, string>;
  readOnly?: boolean;
}> = ({
  selectedTeeth,
  onSelectionChange,
  annotations,
  onAnnotationsChange,
  workColorByTooth = {},
  readOnly = false,
}) => {
  const { t } = useTranslation();
  const defaultSystem = useAuthStore((s) => s.preferences.toothNumbering || 'FDI');

  const [dentition, setDentition] = useState<DentitionType>('permanent');
  const [numbering, setNumbering] = useState<ToothNumberingSystem>(defaultSystem);
  const [activeToothForEdit, setActiveToothForEdit] = useState<string | null>(null);

  const teethList = dentition === 'permanent' ? PERMANENT_TEETH : PRIMARY_TEETH;
  const upperTeeth = useMemo(() => teethList.filter((x) => x.jaw === 'upper'), [teethList]);
  const lowerTeeth = useMemo(() => teethList.filter((x) => x.jaw === 'lower'), [teethList]);

  const annotationMap = useMemo(
    () => new Map(annotations.map((a) => [a.toothCode, a])),
    [annotations],
  );
  const selectedSet = useMemo(() => new Set(selectedTeeth), [selectedTeeth]);

  const toggleTooth = (code: string) => {
    setActiveToothForEdit(code);
    if (readOnly || !onSelectionChange) return;
    const next = new Set(selectedTeeth);
    if (next.has(code)) next.delete(code);
    else next.add(code);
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

  const updateToothAnnotation = (code: string, patch: Partial<ToothAnnotation>) => {
    if (readOnly || !onAnnotationsChange) return;
    const cur = annotationMap.get(code) || {
      toothCode: code,
      dentition,
      state: 'present' as ToothState,
      colorHex: null,
      comment: '',
    };
    const merged: ToothAnnotation = { ...cur, ...patch };
    const others = annotations.filter((a) => a.toothCode !== code);
    onAnnotationsChange([...others, merged]);
  };

  const applyStateToSelected = (state: ToothState, colorHex?: string) => {
    if (readOnly || !onAnnotationsChange) return;
    const targets = selectedTeeth.length > 0 ? selectedTeeth : activeToothForEdit ? [activeToothForEdit] : [];
    if (targets.length === 0) return;
    const map = new Map(annotations.map((a) => [a.toothCode, a]));
    for (const code of targets) {
      const prev = map.get(code) || { toothCode: code, dentition, state: 'present' as ToothState };
      map.set(code, {
        ...prev,
        state,
        colorHex: colorHex ?? (state === 'missing' ? null : STATE_COLORS[state]),
      });
    }
    onAnnotationsChange(Array.from(map.values()));
  };

  const renderRow = (row: ToothMetadata[], isUpper: boolean) => {
    const mid = row.length / 2;
    return (
      <div className="flex items-center justify-center gap-0.5 sm:gap-1 overflow-x-auto py-1">
        {row.map((tooth, idx) => {
          const ann = annotationMap.get(tooth.fdi);
          const isSel = selectedSet.has(tooth.fdi);
          const wColor = workColorByTooth[tooth.fdi];
          const label = formatToothCode(tooth.fdi, numbering);
          return (
            <React.Fragment key={tooth.fdi}>
              {idx === mid && (
                <div className="w-0.5 self-stretch bg-slate-300 dark:bg-slate-700 mx-1 sm:mx-1.5 rounded-full" />
              )}
              <button
                type="button"
                onClick={() => toggleTooth(tooth.fdi)}
                title={`${tooth.fdi} — ${tooth.nameUk}${ann?.comment ? ` (${ann.comment})` : ''}`}
                className={cn(
                  'group relative flex flex-col items-center p-1 rounded-xl border transition-all cursor-pointer shrink-0',
                  isSel
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-xs scale-[1.04]'
                    : 'border-transparent hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-100/70 dark:hover:bg-slate-800/60',
                )}
              >
                {isUpper && (
                  <span
                    className={cn(
                      'text-[10px] font-mono-num font-bold mb-0.5',
                      isSel ? 'accent-text' : 'text-slate-500 dark:text-slate-400',
                    )}
                  >
                    {label}
                  </span>
                )}
                <ToothSvg
                  tooth={tooth}
                  isSelected={isSel}
                  annotation={ann}
                  workColor={wColor}
                />
                {!isUpper && (
                  <span
                    className={cn(
                      'text-[10px] font-mono-num font-bold mt-0.5',
                      isSel ? 'accent-text' : 'text-slate-500 dark:text-slate-400',
                    )}
                  >
                    {label}
                  </span>
                )}
                {ann?.comment && (
                  <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-500 text-white flex items-center justify-center">
                    <MessageSquare className="w-2 h-2" />
                  </span>
                )}
              </button>
            </React.Fragment>
          );
        })}
      </div>
    );
  };

  const inspectedTooth = activeToothForEdit
    ? teethList.find((x) => x.fdi === activeToothForEdit) || PERMANENT_TEETH.find((x) => x.fdi === activeToothForEdit)
    : null;
  const inspectedAnn = activeToothForEdit ? annotationMap.get(activeToothForEdit) : undefined;

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 sm:p-4 space-y-3">
      {/* Toolbar: Dentition + Numbering + Segment Selectors */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-0.5">
            {(['permanent', 'primary'] as const).map((d) => (
              <button
                type="button"
                key={d}
                onClick={() => setDentition(d)}
                className={cn(
                  'px-2.5 py-1 text-xs font-semibold rounded-lg transition cursor-pointer',
                  dentition === d ? 'accent-bg text-white' : 'text-slate-500',
                )}
              >
                {t(`teeth.${d}`)}
              </button>
            ))}
          </div>

          <div className="inline-flex bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-0.5">
            {(['FDI', 'UNIVERSAL', 'PALMER'] as const).map((sys) => (
              <button
                type="button"
                key={sys}
                onClick={() => setNumbering(sys)}
                className={cn(
                  'px-2 py-1 text-[11px] font-bold rounded-lg transition cursor-pointer',
                  numbering === sys ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-500',
                )}
              >
                {sys}
              </button>
            ))}
          </div>
        </div>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-1">
            {[
              { id: 'upper_jaw', label: t('teeth.upperJaw') },
              { id: 'lower_jaw', label: t('teeth.lowerJaw') },
              { id: 'upper_front', label: `${t('teeth.upperFront')} (13–23)` },
              { id: 'lower_front', label: `${t('teeth.lowerFront')} (33–43)` },
              { id: 'q1', label: 'Q1' },
              { id: 'q2', label: 'Q2' },
              { id: 'q3', label: 'Q3' },
              { id: 'q4', label: 'Q4' },
            ].map((seg) => (
              <button
                type="button"
                key={seg.id}
                onClick={() => selectSegment(seg.id as any)}
                className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-[var(--accent)] text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {seg.label}
              </button>
            ))}
            {selectedTeeth.length > 0 && (
              <button
                type="button"
                onClick={() => onSelectionChange?.([])}
                className="px-2 py-1 text-[11px] font-semibold rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> {t('teeth.clear')}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Interactive Dental Arch */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-2.5 sm:p-4 space-y-2">
        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2">
          <span>R (Право) — Q{dentition === 'permanent' ? '1' : '5'}</span>
          <span>Верхня щелепа</span>
          <span>Q{dentition === 'permanent' ? '2' : '6'} — L (Ліво)</span>
        </div>
        {renderRow(upperTeeth, true)}
        <div className="border-t border-dashed border-slate-200 dark:border-slate-800 my-1" />
        {renderRow(lowerTeeth, false)}
        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2">
          <span>R (Право) — Q{dentition === 'permanent' ? '4' : '8'}</span>
          <span>Нижня щелепа</span>
          <span>Q{dentition === 'permanent' ? '3' : '7'} — L (Ліво)</span>
        </div>
      </div>

      {/* State & Color Bar for Selected Teeth */}
      {!readOnly && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-500 mr-1">
              {t('teeth.selected')}: <strong className="accent-text font-mono-num">{selectedTeeth.length}</strong>
              {selectedTeeth.length > 0 && (
                <span className="ml-1.5 font-mono-num text-[11px] text-slate-400">
                  [{selectedTeeth.join(', ')}]
                </span>
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['present', 'abutment', 'pontic', 'implant', 'missing', 'root'] as ToothState[]).map(
              (st) => (
                <button
                  type="button"
                  key={st}
                  onClick={() => applyStateToSelected(st)}
                  disabled={selectedTeeth.length === 0 && !activeToothForEdit}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-[var(--accent)] disabled:opacity-40 cursor-pointer"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: STATE_COLORS[st] }}
                  />
                  {t(`teeth.states.${st}`)}
                </button>
              ),
            )}
          </div>
        </div>
      )}

      {/* Specific Tooth Comment & Color Inspector */}
      {inspectedTooth && (
        <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
          <div className="min-w-[160px]">
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              Зуб #{formatToothCode(inspectedTooth.fdi, numbering)} (FDI {inspectedTooth.fdi})
            </div>
            <div className="text-[11px] text-slate-500">{inspectedTooth.nameUk}</div>
          </div>

          {!readOnly ? (
            <>
              <div className="flex items-center gap-1">
                {QUICK_COLORS.map((hex) => (
                  <button
                    type="button"
                    key={hex}
                    onClick={() => updateToothAnnotation(inspectedTooth.fdi, { colorHex: hex })}
                    className={cn(
                      'w-5 h-5 rounded-full border-2 cursor-pointer',
                      inspectedAnn?.colorHex === hex ? 'border-slate-900 dark:border-white scale-110' : 'border-transparent',
                    )}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <input
                value={inspectedAnn?.comment || ''}
                onChange={(e) =>
                  updateToothAnnotation(inspectedTooth.fdi, { comment: e.target.value })
                }
                placeholder={`Коментар до зуба ${inspectedTooth.fdi} (напр. опора, контакт, прикус)...`}
                className="flex-1 min-w-[200px] h-8 px-2.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-[var(--accent)]"
              />
            </>
          ) : (
            <div className="text-xs text-slate-600 dark:text-slate-300">
              Стан: <strong>{t(`teeth.states.${inspectedAnn?.state || 'present'}`)}</strong>
              {inspectedAnn?.comment && <span className="ml-3">Коментар: {inspectedAnn.comment}</span>}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
