import React, { useEffect, useState } from 'react';
import { Keyboard, RotateCcw, Check, AlertTriangle } from 'lucide-react';
import {
  DEFAULT_HOTKEYS,
  HOTKEY_ACTIONS_META,
  type HotkeyAction,
  type HotkeyMap,
} from '@dentallab/shared';
import { useAuthStore } from '@/store/auth';
import { apiRequest } from '@/lib/api';
import { eventToHotkeyString, formatHotkeyLabel, mergeHotkeys, normalizeHotkeyCombo } from '@/lib/hotkeys';
import { Button, Card, Modal } from '@/components/ui/Primitives';
import { cn } from '@/lib/format';
import { toast } from 'sonner';

const GROUP_LABELS: Record<string, string> = {
  teeth: 'Навігація та вибір зубів',
  works: 'Категорії та призначення робіт',
  editing: 'Редагування та збереження',
  navigation: 'Етапи оформлення та довідка',
};

export const HotkeysEditorPanel: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { preferences, setPreferences } = useAuthStore();
  const hotkeys = mergeHotkeys(preferences.hotkeys);
  const [recordingAction, setRecordingAction] = useState<HotkeyAction | null>(null);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);

  const persistHotkeys = async (nextMap: HotkeyMap) => {
    const merged = { ...preferences, hotkeys: nextMap };
    setPreferences(merged);
    try {
      await apiRequest('/settings/preferences', {
        method: 'PATCH',
        body: { hotkeys: nextMap },
      });
    } catch {}
  };

  useEffect(() => {
    if (!recordingAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        setRecordingAction(null);
        setConflictMsg(null);
        return;
      }

      const combo = eventToHotkeyString(e);
      if (!combo) return;

      const norm = normalizeHotkeyCombo(combo);
      const conflictEntry = (Object.entries(hotkeys) as Array<[HotkeyAction, string]>).find(
        ([act, val]) => act !== recordingAction && normalizeHotkeyCombo(val) === norm,
      );

      if (conflictEntry) {
        const meta = HOTKEY_ACTIONS_META.find((m) => m.action === conflictEntry[0]);
        setConflictMsg(
          `Комбінація «${formatHotkeyLabel(combo)}» вже використовується для «${meta?.labelUk || conflictEntry[0]}»`,
        );
        return;
      }

      const next: HotkeyMap = { ...hotkeys, [recordingAction]: combo };
      persistHotkeys(next);
      setRecordingAction(null);
      setConflictMsg(null);
      toast.success(`Клавішу оновлено: ${formatHotkeyLabel(combo)}`);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordingAction, hotkeys]);

  const handleReset = () => {
    persistHotkeys({ ...DEFAULT_HOTKEYS });
    setRecordingAction(null);
    setConflictMsg(null);
    toast.success('Гарячі клавіші скинуто до стандартних');
  };

  const groups = ['teeth', 'works', 'editing', 'navigation'] as const;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-500">
          Натисніть на будь-яку комбінацію та натисніть нову клавішу (Esc — скасувати запис).
          Також у наряді працюють цифри <kbd className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 font-mono-num">1–9</kbd> для вибору роботи та <kbd className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 font-mono-num">Alt+1–9</kbd> для категорій.
        </div>
        <Button type="button" variant="outline" size="sm" pill onClick={handleReset}>
          <RotateCcw className="w-3.5 h-3.5" /> Скинути за замовчуванням
        </Button>
      </div>

      {conflictMsg && (
        <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-200 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{conflictMsg}</span>
        </div>
      )}

      <div className={cn('grid gap-3', compact ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1 lg:grid-cols-2')}>
        {groups.map((grp) => {
          const items = HOTKEY_ACTIONS_META.filter((m) => m.group === grp);
          return (
            <Card key={grp} padding="sm" className="space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 px-1">
                {GROUP_LABELS[grp]}
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {items.map((item) => {
                  const isRec = recordingAction === item.action;
                  const val = hotkeys[item.action];
                  return (
                    <div
                      key={item.action}
                      className="py-2 px-1 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100">
                          {item.labelUk}
                        </div>
                        {!compact && (
                          <div className="text-[11px] text-slate-400">{item.descriptionUk}</div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setConflictMsg(null);
                          setRecordingAction(isRec ? null : item.action);
                        }}
                        className={cn(
                          'px-3 py-1.5 rounded-xl font-mono-num text-xs font-bold border transition cursor-pointer shrink-0 min-w-[84px] text-center',
                          isRec
                            ? 'bg-amber-500 text-white border-amber-500 animate-pulse'
                            : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-[var(--accent)]',
                        )}
                      >
                        {isRec ? 'Натисніть...' : formatHotkeyLabel(val)}
                      </button>
                    </div>
                  );
                })}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
};

export const HotkeysHelpModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => (
  <Modal
    open={open}
    onClose={onClose}
    title="Гарячі клавіші робочого простору"
    subtitle="Швидке керування зубами, категоріями та нарядом — кожну клавішу можна переназначити"
    size="lg"
    footer={
      <Button pill onClick={onClose}>
        <Check className="w-4 h-4" /> Готово
      </Button>
    }
  >
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs text-slate-500 bg-slate-100/80 dark:bg-slate-900 p-3 rounded-2xl">
        <Keyboard className="w-4 h-4 accent-text shrink-0" />
        <span>
          Усі зміни гарячих клавіш автоматично зберігаються у вашому профілі та синхронізуються між пристроями.
        </span>
      </div>
      <HotkeysEditorPanel compact />
    </div>
  </Modal>
);
