import React, { useMemo, useState } from 'react';
import { X, Search, Check, Plus } from 'lucide-react';
import { formatToothRanges } from '@dentallab/shared';
import { cn, formatMoney } from '@/lib/format';
import { VitaShadePicker } from './DentalChart';

export interface CatalogWorkOption {
  id: string;
  name: string;
  code?: string;
  doctorPrice: number;
  defaultColor?: string;
  categoryColor?: string;
  categoryName?: string;
  unit?: string;
}

/**
 * DentBridge-inspired Dark Navy Quick-Assign Panel (directly modeled after Screenshot #5).
 * Appears smoothly when teeth are selected on the dental arch, allowing 2-tap assignment
 * of prosthesis type, VITA shade, and optional note.
 */
export const ToothWorkAssignPanel: React.FC<{
  selectedTeeth: string[];
  works: CatalogWorkOption[];
  currency: string;
  currentShade: string;
  onShadeChange: (shade: string) => void;
  onAssign: (payload: { workItemId: string; shade: string; note: string }) => void;
  onClose: () => void;
}> = ({
  selectedTeeth,
  works,
  currency,
  currentShade,
  onShadeChange,
  onAssign,
  onClose,
}) => {
  const [selectedWorkId, setSelectedWorkId] = useState<string>('');
  const [showAllWorks, setShowAllWorks] = useState(false);
  const [searchWork, setSearchWork] = useState('');
  const [note, setNote] = useState('');
  const [showBleach, setShowBleach] = useState(false);

  const filteredWorks = useMemo(() => {
    const q = searchWork.trim().toLowerCase();
    if (!q) return works;
    return works.filter(
      (w) =>
        w.name.toLowerCase().includes(q) ||
        (w.categoryName || '').toLowerCase().includes(q) ||
        (w.code || '').toLowerCase().includes(q),
    );
  }, [works, searchWork]);

  const INITIAL_VISIBLE = 6;
  const displayedWorks = showAllWorks || searchWork.trim() ? filteredWorks : filteredWorks.slice(0, INITIAL_VISIBLE);
  const remainingCount = Math.max(0, filteredWorks.length - INITIAL_VISIBLE);

  if (selectedTeeth.length === 0) return null;

  const handleConfirm = () => {
    const wid = selectedWorkId || displayedWorks[0]?.id;
    if (!wid) return;
    onAssign({ workItemId: wid, shade: currentShade, note: note.trim() });
    setNote('');
  };

  const countWord =
    selectedTeeth.length === 1
      ? 'зуб'
      : selectedTeeth.length >= 2 && selectedTeeth.length <= 4
        ? 'зуби'
        : 'зубів';

  return (
    <div className="rounded-[24px] bg-[#1B2B4B] text-white p-4 sm:p-5 shadow-[0_14px_38px_rgba(15,23,42,0.28)] space-y-4 animate-slideUp">
      {/* Top grab handle + Selected Range Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-display font-extrabold text-lg sm:text-xl tracking-tight leading-tight">
            {formatToothRanges(selectedTeeth)}
          </div>
          <div className="text-xs text-slate-300/80 mt-0.5">
            {selectedTeeth.length} {countWord} обрано
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-8.5 h-8.5 rounded-full bg-white/12 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition shrink-0"
          title="Скинути виділення"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Prosthesis / Work Type Chips */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300/75">
            Тип протезування
          </span>
          {(showAllWorks || works.length > INITIAL_VISIBLE) && (
            <div className="relative w-44">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={searchWork}
                onChange={(e) => setSearchWork(e.target.value)}
                placeholder="Пошук роботи..."
                className="w-full h-7.5 pl-8 pr-2.5 rounded-full text-xs bg-white/10 border border-white/12 text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-400"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto pr-1">
          {displayedWorks.map((w) => {
            const active = selectedWorkId === w.id;
            const dotColor = w.defaultColor || w.categoryColor || '#3B82F6';
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => setSelectedWorkId(w.id)}
                className={cn(
                  'inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs sm:text-[13px] font-semibold transition cursor-pointer border text-left',
                  active
                    ? 'bg-blue-500 text-white border-blue-400 shadow-md'
                    : 'bg-white/10 hover:bg-white/16 text-white/95 border-white/10',
                )}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: active ? '#FFFFFF' : dotColor }}
                />
                <span className="truncate max-w-[230px]">{w.name}</span>
                <span className="text-[11px] opacity-75 tabular-nums shrink-0">
                  {formatMoney(w.doctorPrice, currency)}
                </span>
              </button>
            );
          })}

          {!showAllWorks && !searchWork.trim() && remainingCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllWorks(true)}
              className="inline-flex items-center justify-center px-3.5 py-2 rounded-full text-xs font-bold border border-white/25 text-white/90 hover:bg-white/12 cursor-pointer transition"
            >
              +{remainingCount}
            </button>
          )}
        </div>
      </div>

      {/* VITA Color Tiles */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300/75">
            Колір VITA {currentShade ? `· ${currentShade}` : ''}
          </span>
          <button
            type="button"
            onClick={() => setShowBleach((v) => !v)}
            className="text-[11px] text-blue-300 hover:text-white font-semibold cursor-pointer"
          >
            {showBleach ? 'Приховати Bleach' : '+ Bleach (BL)'}
          </button>
        </div>
        <VitaShadePicker
          value={currentShade}
          onChange={onShadeChange}
          darkSurface
          includeBleach={showBleach}
        />
      </div>

      {/* Optional Note */}
      <div className="space-y-1.5">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-300/75">
          Нотатка
        </label>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Необов’язково (напр. плечова маса, прозорий край)..."
          className="w-full h-10 px-3.5 rounded-2xl text-sm bg-white/8 border border-white/15 text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-400"
        />
      </div>

      {/* Confirm Assign CTA */}
      <button
        type="button"
        onClick={handleConfirm}
        disabled={!selectedWorkId && displayedWorks.length === 0}
        className="w-full h-11 px-5 rounded-full bg-blue-500 hover:bg-blue-400 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-blue-900/30 transition cursor-pointer disabled:opacity-40 active:scale-[0.99]"
      >
        {selectedWorkId ? <Check className="w-4 h-4 shrink-0" /> : <Plus className="w-4 h-4 shrink-0" />}
        <span className="truncate">
          {selectedWorkId
            ? `Призначити «${works.find((w) => w.id === selectedWorkId)?.name}» (${selectedTeeth.length} ${countWord})`
            : `Оберіть вид роботи вище та призначте`}
        </span>
      </button>
    </div>
  );
};
