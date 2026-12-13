import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  GitBranch,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  BRIDGE_COLOR_PALETTE,
  DEFAULT_BRIDGE_ROLES,
  DEFAULT_CONSTRUCTION_TYPES,
  DEFAULT_TOOTH_WORK_OPTIONS,
  TOOTH_BY_FDI,
  formatToothRanges,
  type BridgeRoleOption,
  type ConstructionTypeOption,
  type OrderWorkGroupMeta,
  type ToothAssignmentEntry,
  type ToothWorkOption,
} from '@dentallab/shared';
import { cn } from '@/lib/format';
import { useAuthStore } from '@/store/auth';
import { Button, OverlayPortal } from '@/components/ui/Primitives';

export interface ToothWorkModalSavePayload {
  toothCode: string;
  toothCodes?: string[];
  workTypeId: string;
  workTypeName: string;
  shortLabel: string;
  constructionType: string;
  constructionTypeName: string;
  role: string;
  roleName: string;
  bridgeGroupId: string | 'NEW_BRIDGE' | null;
  color: string;
  manualTechPay: string;
  note: string;
}

export const ToothWorkModal: React.FC<{
  open: boolean;
  toothCode: string | null;
  toothCodes?: string[];
  existingAssignment?: {
    group: OrderWorkGroupMeta;
    tooth: ToothAssignmentEntry;
  } | null;
  existingBridges: OrderWorkGroupMeta[];
  workOptions?: ToothWorkOption[];
  constructionTypes?: ConstructionTypeOption[];
  bridgeRoles?: BridgeRoleOption[];
  currency: string;
  onClose: () => void;
  onSave: (payload: ToothWorkModalSavePayload) => void;
  onClearTooth: (toothCode: string) => void;
}> = ({
  open,
  toothCode,
  toothCodes,
  existingAssignment,
  existingBridges,
  workOptions,
  constructionTypes,
  bridgeRoles,
  currency,
  onClose,
  onSave,
  onClearTooth,
}) => {
  const customToothColors = useAuthStore((s) => s.preferences.customToothColors || []);
  const effectiveWorks = useMemo(
    () =>
      (workOptions && workOptions.length > 0 ? workOptions : DEFAULT_TOOTH_WORK_OPTIONS).filter(
        (w) => w.isActive !== false,
      ),
    [workOptions],
  );
  const effectiveConstructions = useMemo(
    () =>
      constructionTypes && constructionTypes.length > 0
        ? constructionTypes
        : DEFAULT_CONSTRUCTION_TYPES,
    [constructionTypes],
  );
  const effectiveRoles = useMemo(
    () => (bridgeRoles && bridgeRoles.length > 0 ? bridgeRoles : DEFAULT_BRIDGE_ROLES),
    [bridgeRoles],
  );

  const [constructionType, setConstructionType] = useState<string>('single');
  const [selectedWorkId, setSelectedWorkId] = useState<string>('');
  const [customWorkName, setCustomWorkName] = useState<string>('');
  const [bridgeTarget, setBridgeTarget] = useState<string>('NEW_BRIDGE');
  const [bridgeRole, setBridgeRole] = useState<string>('abutment');
  const [selectedColor, setSelectedColor] = useState<string>('');
  const [manualTechPay, setManualTechPay] = useState<string>('');
  const [note, setNote] = useState<string>('');

  const nextBridgeNumber = useMemo(() => {
    const used = existingBridges
      .map((b) => Number(b.bridgeNumber) || 0)
      .filter((n) => n > 0);
    return used.length > 0 ? Math.max(...used) + 1 : 1;
  }, [existingBridges]);

  const nextBridgeColor = useMemo(
    () => BRIDGE_COLOR_PALETTE[existingBridges.length % BRIDGE_COLOR_PALETTE.length],
    [existingBridges.length],
  );

  useEffect(() => {
    if (!open || !toothCode) return;

    if (existingAssignment) {
      const { group, tooth } = existingAssignment;
      setConstructionType(group.constructionType || 'single');
      const matchedOpt = effectiveWorks.find(
        (w) => w.id === tooth.workTypeId || w.name === tooth.workTypeName,
      );
      if (matchedOpt) {
        setSelectedWorkId(matchedOpt.id);
        setCustomWorkName('');
      } else {
        const otherOpt = effectiveWorks.find((w) => w.id === 'other') || effectiveWorks[effectiveWorks.length - 1];
        setSelectedWorkId(otherOpt?.id || 'other');
        setCustomWorkName(tooth.workTypeName || '');
      }
      setBridgeTarget(group.constructionType === 'bridge' ? group.groupId : existingBridges[0]?.groupId || 'NEW_BRIDGE');
      setBridgeRole(tooth.role || 'abutment');
      setSelectedColor(tooth.color || group.color || '');
      setManualTechPay(group.manualTechPay != null ? String(group.manualTechPay) : '');
      setNote(tooth.note || '');
    } else {
      setConstructionType(toothCodes && toothCodes.length > 1 ? 'bridge' : 'single');
      setSelectedWorkId(effectiveWorks[0]?.id || '');
      setCustomWorkName('');
      setBridgeTarget(existingBridges.length > 0 ? existingBridges[existingBridges.length - 1].groupId : 'NEW_BRIDGE');
      setBridgeRole('abutment');
      setSelectedColor('');
      setManualTechPay('');
      setNote('');
    }
  }, [open, toothCode, toothCodes, existingAssignment, effectiveWorks, existingBridges]);

  // When switching target bridge, sync displayed bridge manualTechPay
  useEffect(() => {
    if (constructionType !== 'bridge') return;
    if (bridgeTarget === 'NEW_BRIDGE') {
      if (!existingAssignment || existingAssignment.group.constructionType !== 'bridge') {
        setManualTechPay('');
      }
    } else {
      const target = existingBridges.find((b) => b.groupId === bridgeTarget);
      if (target) {
        setManualTechPay(target.manualTechPay != null ? String(target.manualTechPay) : '');
      }
    }
  }, [constructionType, bridgeTarget, existingBridges, existingAssignment]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !toothCode) return null;

  const targetCodes = toothCodes && toothCodes.length > 0 ? toothCodes : [toothCode];
  const isMulti = targetCodes.length > 1;
  const toothMeta = TOOTH_BY_FDI[toothCode];
  const selectedWorkOpt = effectiveWorks.find((w) => w.id === selectedWorkId);
  const selectedConstructionOpt =
    effectiveConstructions.find((c) => c.code === constructionType) || effectiveConstructions[0];
  const selectedRoleOpt = effectiveRoles.find((r) => r.code === bridgeRole) || effectiveRoles[0];
  const isBridge = constructionType === 'bridge';
  const isOtherWork =
    selectedWorkOpt?.id === 'other' ||
    selectedWorkOpt?.defaultConstructionType === 'other' ||
    selectedWorkOpt?.name.toLowerCase().includes('друг') ||
    selectedWorkOpt?.name.toLowerCase().includes('інш');

  const handleSelectWorkOption = (opt: ToothWorkOption) => {
    setSelectedWorkId(opt.id);
    if (opt.defaultRole === 'pontic') {
      setConstructionType('bridge');
      setBridgeRole('pontic');
    } else if (opt.defaultRole === 'abutment') {
      setConstructionType('bridge');
      setBridgeRole('abutment');
    } else if (opt.defaultConstructionType === 'other') {
      setConstructionType('other');
    }
  };

  const handleSave = () => {
    const resolvedWorkName =
      isOtherWork && customWorkName.trim()
        ? customWorkName.trim()
        : selectedWorkOpt?.name || customWorkName.trim() || 'Конструкція';
    const resolvedShort =
      isOtherWork && customWorkName.trim()
        ? customWorkName.trim().slice(0, 8)
        : selectedWorkOpt?.shortLabel || resolvedWorkName.slice(0, 8);

    const existingTargetBridge =
      isBridge && bridgeTarget !== 'NEW_BRIDGE'
        ? existingBridges.find((b) => b.groupId === bridgeTarget)
        : null;

    const resolvedColor =
      selectedColor ||
      (isBridge
        ? existingTargetBridge?.color || nextBridgeColor
        : selectedWorkOpt?.color || '#16A34A');

    onSave({
      toothCode,
      toothCodes: targetCodes,
      workTypeId: selectedWorkOpt?.id || 'custom',
      workTypeName: resolvedWorkName,
      shortLabel: resolvedShort,
      constructionType: selectedConstructionOpt?.code || constructionType,
      constructionTypeName: selectedConstructionOpt?.name || 'Одиночна коронка',
      role: isBridge ? selectedRoleOpt?.code || bridgeRole : '',
      roleName: isBridge ? selectedRoleOpt?.name || '' : '',
      bridgeGroupId: isBridge ? bridgeTarget : null,
      color: resolvedColor,
      manualTechPay: manualTechPay.trim(),
      note: note.trim(),
    });
  };

  return (
    <OverlayPortal>
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-md animate-fadeIn"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl liquid-glass-modal rounded-t-[28px] sm:rounded-[28px] shadow-2xl flex flex-col max-h-[92vh] overflow-hidden animate-slideUp"
      >
        {/* Header */}
        <div className="px-5 pt-5 pb-3.5 border-b border-slate-200/60 dark:border-white/10 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center font-mono-num font-extrabold text-lg text-white shadow-md shrink-0"
              style={{
                backgroundColor:
                  selectedColor || existingAssignment?.group.color || selectedWorkOpt?.color || '#16A34A',
              }}
            >
              {isMulti ? `${targetCodes.length}з` : toothCode}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {isMulti
                  ? `Обрано зубів: ${formatToothRanges(targetCodes)}`
                  : `Зуб ${toothCode}${toothMeta ? ` · ${toothMeta.nameUk}` : ''}`}
              </div>
              <h3 className="font-display font-extrabold text-lg sm:text-xl text-slate-900 dark:text-white leading-tight mt-0.5">
                Яку роботу виконати?
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-slate-100/80 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-slate-500 dark:text-slate-300 flex items-center justify-center cursor-pointer shrink-0 transition"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {/* 1. Work / Material Selection Grid (Photo 1 inspired 2-column buttons!) */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Робота або матеріал
            </div>
            <div className="grid grid-cols-2 gap-2">
              {effectiveWorks.map((opt) => {
                const active = selectedWorkId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectWorkOption(opt)}
                    style={
                      active
                        ? {
                            backgroundColor: opt.color,
                            borderColor: opt.color,
                            color: '#FFFFFF',
                            boxShadow: `0 6px 20px ${opt.color}40`,
                          }
                        : undefined
                    }
                    className={cn(
                      'min-h-[48px] px-3.5 py-2.5 rounded-2xl border text-left transition-all duration-150 cursor-pointer flex items-center gap-2.5 active:scale-[0.98]',
                      active
                        ? 'font-bold'
                        : 'bg-white/75 dark:bg-white/[0.05] border-slate-200/80 dark:border-white/12 text-slate-800 dark:text-slate-100 hover:border-slate-300 dark:hover:border-white/25 font-semibold',
                    )}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: active ? '#FFFFFF' : opt.color }}
                    />
                    <span className="text-xs sm:text-sm leading-snug line-clamp-2 flex-1">
                      {opt.name}
                    </span>
                    {active && <Check className="w-4 h-4 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {isOtherWork && (
              <div className="pt-1 animate-fadeIn">
                <input
                  value={customWorkName}
                  onChange={(e) => setCustomWorkName(e.target.value)}
                  placeholder="Назва конструкції, наприклад куксова вкладка"
                  className="w-full h-10.5 px-3.5 rounded-2xl text-sm bg-white/80 dark:bg-white/[0.06] border border-slate-200 dark:border-white/15 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            )}
          </div>

          {/* 2. Construction Type Selector */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" /> Тип конструкції
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {effectiveConstructions.map((ct) => {
                const active = constructionType === ct.code;
                return (
                  <button
                    key={ct.id}
                    type="button"
                    onClick={() => setConstructionType(ct.code)}
                    className={cn(
                      'px-3 py-2.5 rounded-2xl border text-xs sm:text-[13px] font-bold transition cursor-pointer flex items-center justify-center gap-1.5 text-center leading-tight',
                      active
                        ? 'primary-bg border-transparent shadow-sm'
                        : 'bg-white/70 dark:bg-white/[0.04] border-slate-200/80 dark:border-white/12 text-slate-700 dark:text-slate-200 hover:border-[var(--accent)]',
                    )}
                  >
                    {ct.code === 'bridge' && <GitBranch className="w-3.5 h-3.5 shrink-0" />}
                    <span>{ct.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Bridge Group & Role Selector (ONLY when bridge construction is selected!) */}
          {isBridge && (
            <div className="p-4 rounded-2xl bg-slate-100/75 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 space-y-4 animate-fadeIn">
              {/* Choose existing bridge OR create new bridge */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Виберіть наявний міст або створіть новий
                </div>
                <div className="flex flex-wrap gap-2">
                  {existingBridges.map((br) => {
                    const active = bridgeTarget === br.groupId;
                    const codes = br.teeth.map((t) => t.toothCode);
                    return (
                      <button
                        key={br.groupId}
                        type="button"
                        onClick={() => setBridgeTarget(br.groupId)}
                        style={
                          active
                            ? { backgroundColor: br.color, borderColor: br.color, color: '#fff' }
                            : { borderColor: `${br.color}66` }
                        }
                        className={cn(
                          'px-3.5 py-2 rounded-full border text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer',
                          !active && 'bg-white/80 dark:bg-slate-900/80 text-slate-800 dark:text-slate-100',
                        )}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: active ? '#fff' : br.color }}
                        />
                        <span>{br.groupName}</span>
                        {codes.length > 0 && (
                          <span className={cn('font-mono-num text-[11px]', active ? 'opacity-90' : 'text-slate-400')}>
                            ({formatToothRanges(codes)})
                          </span>
                        )}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setBridgeTarget('NEW_BRIDGE')}
                    style={
                      bridgeTarget === 'NEW_BRIDGE'
                        ? { backgroundColor: nextBridgeColor, borderColor: nextBridgeColor, color: '#fff' }
                        : { borderColor: `${nextBridgeColor}80` }
                    }
                    className={cn(
                      'px-3.5 py-2 rounded-full border border-dashed text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer',
                      bridgeTarget !== 'NEW_BRIDGE' &&
                        'bg-white/70 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 hover:opacity-90',
                    )}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Новий міст №{nextBridgeNumber}</span>
                  </button>
                </div>
              </div>

              {/* Tooth Role inside Bridge */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Роль зуба {toothCode} в мосте
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {effectiveRoles.map((role) => {
                    const active = bridgeRole === role.code;
                    return (
                      <button
                        key={role.id}
                        type="button"
                        onClick={() => setBridgeRole(role.code)}
                        className={cn(
                          'px-3.5 py-2.5 rounded-2xl border text-xs sm:text-sm font-bold transition cursor-pointer flex items-center justify-center gap-2',
                          active
                            ? 'accent-bg border-transparent shadow-sm'
                            : 'bg-white/80 dark:bg-slate-900/80 border-slate-200 dark:border-white/12 text-slate-700 dark:text-slate-200 hover:border-[var(--accent)]',
                        )}
                      >
                        <span>{role.name}</span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 3.5. Custom & Palette Color Picker */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Колір у зубній формулі
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {BRIDGE_COLOR_PALETTE.map((hex) => {
                const active = (selectedColor || selectedWorkOpt?.color || '#16A34A').toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setSelectedColor(hex)}
                    style={{ backgroundColor: hex }}
                    className={cn(
                      'w-6.5 h-6.5 rounded-full cursor-pointer transition-transform hover:scale-110',
                      active && 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110',
                    )}
                    title={hex}
                  />
                );
              })}
              <label className="relative w-7 h-7 rounded-full border border-slate-300 dark:border-white/25 overflow-hidden cursor-pointer flex items-center justify-center" title="Довільний колір">
                <span
                  className="block w-full h-full"
                  style={{ backgroundColor: selectedColor || selectedWorkOpt?.color || '#16A34A' }}
                />
                <input
                  type="color"
                  value={selectedColor || selectedWorkOpt?.color || '#16A34A'}
                  onChange={(e) => setSelectedColor(e.target.value.toUpperCase())}
                  className="sr-only"
                />
              </label>
            </div>
            {customToothColors.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {customToothColors.map((cc) => {
                  const active = selectedColor.toLowerCase() === cc.color.toLowerCase();
                  return (
                    <button
                      key={cc.id}
                      type="button"
                      onClick={() => setSelectedColor(cc.color)}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition cursor-pointer',
                        active
                          ? 'border-[var(--accent)] accent-soft-bg accent-text font-bold'
                          : 'border-slate-200 dark:border-white/12 bg-white/70 dark:bg-white/[0.04]',
                      )}
                    >
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cc.color }} />
                      <span>{cc.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 4. Manual Technician Payment & Optional Tooth Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                {isBridge
                  ? `Оплата техніку за весь міст (${currency})`
                  : `Оплата техніку за роботу (${currency})`}
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={manualTechPay}
                onChange={(e) => setManualTechPay(e.target.value)}
                placeholder="Наприклад, 400"
                className="w-full h-11 px-3.5 rounded-2xl text-sm font-extrabold tabular-nums bg-white/85 dark:bg-white/[0.06] border border-slate-200/90 dark:border-white/15 text-slate-900 dark:text-white placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent)]"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                Вкажіть суму за всю позицію
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Нотатка до зуба {toothCode}
              </label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Необов’язково (плече, імплант, контакт)"
                className="w-full h-11 px-3.5 rounded-2xl text-sm bg-white/85 dark:bg-white/[0.06] border border-slate-200/90 dark:border-white/15 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200/60 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] flex flex-wrap items-center justify-between gap-2">
          <div>
            {existingAssignment && (
              <Button
                type="button"
                variant="danger"
                size="sm"
                pill
                onClick={() => {
                  onClearTooth(toothCode);
                  onClose();
                }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Стерти призначення зуба
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="md" pill onClick={onClose}>
              Скасувати
            </Button>
            <Button type="button" size="md" pill onClick={handleSave}>
              <Sparkles className="w-4 h-4" />
              {existingAssignment ? 'Оновити' : 'Зберегти'}
            </Button>
          </div>
        </div>
      </div>
    </div>
    </OverlayPortal>
  );
};
