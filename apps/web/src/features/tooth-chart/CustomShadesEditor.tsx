import React, { useState } from 'react';
import { Check, Pencil, Plus, X } from 'lucide-react';
import { PERMISSIONS, VITA_SHADE_COLORS, type CustomShade } from '@dentallab/shared';
import { useAuthStore } from '@/store/auth';
import { shadeTextColor, useCustomShades, useSaveCustomShades } from '@/lib/shades';
import { ConfirmDialog } from '@/components/ui/Primitives';
import { toast } from 'sonner';

const HEX_RE = /^#[0-9A-F]{6}$/;
const normalizeHex = (v: string) => {
  const t = v.trim().toUpperCase();
  return t.startsWith('#') ? t : `#${t}`;
};

/**
 * Lets the lab add its own tooth shades next to the VITA ones: a name plus a colour
 * (palette or HEX). Shades are shared by the whole laboratory. `onPick` selects the
 * freshly added shade in the order.
 */
export const CustomShadesEditor: React.FC<{ onPick?: (name: string) => void }> = ({ onPick }) => {
  const canEdit = useAuthStore((st) => st.can(PERMISSIONS.ORDERS_CREATE));
  const shades = useCustomShades();
  const save = useSaveCustomShades();

  const [name, setName] = useState('');
  const [hex, setHex] = useState('#E8C57B');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<CustomShade | null>(null);

  if (!canEdit) return null;

  const reset = () => {
    setName('');
    setHex('#E8C57B');
    setEditingId(null);
  };

  const submit = async () => {
    const cleanName = name.trim();
    const color = normalizeHex(hex);
    if (!cleanName) return toast.error('Вкажіть назву відтінку');
    if (!HEX_RE.test(color)) return toast.error('HEX має бути у форматі #RRGGBB');
    if (VITA_SHADE_COLORS[cleanName]) return toast.error(`«${cleanName}» вже є у палітрі VITA`);
    if (shades.some((s) => s.id !== editingId && s.name.toLowerCase() === cleanName.toLowerCase())) {
      return toast.error(`Відтінок «${cleanName}» вже є`);
    }
    const next = editingId
      ? shades.map((s) => (s.id === editingId ? { ...s, name: cleanName, color } : s))
      : [...shades, { id: `shade-${Date.now().toString(36)}`, name: cleanName, color }];
    setBusy(true);
    try {
      await save(next);
      toast.success(editingId ? 'Відтінок оновлено' : `Відтінок «${cleanName}» додано`);
      if (!editingId) onPick?.(cleanName);
      reset();
    } catch (err: any) {
      toast.error(err?.message || 'Не вдалося зберегти відтінок');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await save(shades.filter((s) => s.id !== toDelete.id));
      toast.success(`Відтінок «${toDelete.name}» видалено`);
      if (editingId === toDelete.id) reset();
      setToDelete(null);
    } catch (err: any) {
      toast.error(err?.message || 'Не вдалося видалити відтінок');
    } finally {
      setBusy(false);
    }
  };

  const pickerHex = HEX_RE.test(normalizeHex(hex)) ? normalizeHex(hex) : '#E8C57B';

  return (
    <div className="pt-2.5 border-t border-slate-100 dark:border-white/10 space-y-2">
      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
        {editingId ? 'Редагувати відтінок' : 'Свій відтінок'}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          aria-label="Назва відтінку"
          value={name}
          maxLength={24}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submit();
            }
          }}
          placeholder="Назва, напр. A2 світліше"
          className="flex-1 min-w-[9rem] h-9 px-3 radius-control text-xs font-semibold bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-[var(--accent)]"
        />
        <label
          className="relative w-9 h-9 rounded-lg border border-black/15 cursor-pointer shrink-0 overflow-hidden"
          style={{ backgroundColor: pickerHex }}
          title="Обрати колір з палітри"
        >
          <input
            type="color"
            aria-label="Колір з палітри"
            value={pickerHex}
            onChange={(e) => setHex(e.target.value.toUpperCase())}
            className="absolute inset-0 opacity-0 cursor-pointer"
          />
        </label>
        <input
          aria-label="HEX-код"
          value={hex}
          maxLength={7}
          onChange={(e) => setHex(e.target.value)}
          onBlur={() => setHex(normalizeHex(hex))}
          className="w-[5.5rem] h-9 px-2 radius-control text-xs font-mono font-bold uppercase bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-[var(--accent)]"
        />
        <button
          type="button"
          onClick={submit}
          disabled={busy}
          className="h-9 px-3.5 rounded-full text-xs font-bold text-white bg-[var(--accent)] hover:brightness-110 disabled:opacity-60 inline-flex items-center gap-1 cursor-pointer"
        >
          {editingId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          {editingId ? 'Зберегти' : 'Додати'}
        </button>
        {editingId && (
          <button
            type="button"
            onClick={reset}
            className="h-9 px-3 rounded-full text-xs font-bold text-slate-500 bg-slate-100 dark:bg-white/10 cursor-pointer"
          >
            Скасувати
          </button>
        )}
      </div>

      {shades.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {shades.map((s) => (
            <span
              key={s.id}
              className="inline-flex items-center gap-1 pl-2 pr-1 h-7 rounded-lg text-[11px] font-extrabold border border-black/15"
              style={{ backgroundColor: s.color, color: shadeTextColor(s.color) }}
            >
              <span className="max-w-[8rem] truncate">{s.name}</span>
              <button
                type="button"
                title="Редагувати"
                onClick={() => {
                  setEditingId(s.id);
                  setName(s.name);
                  setHex(s.color);
                }}
                className="w-5 h-5 rounded-md flex items-center justify-center hover:bg-black/15 cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
              </button>
              <button
                type="button"
                title="Видалити"
                onClick={() => setToDelete(s)}
                className="w-5 h-5 rounded-md flex items-center justify-center hover:bg-black/15 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toDelete)}
        onClose={() => !busy && setToDelete(null)}
        onConfirm={remove}
        loading={busy}
        title={`Видалити відтінок «${toDelete?.name || ''}»?`}
        description="Відтінок зникне з палітри для нових нарядів. У вже створених нарядах його назва залишиться."
        confirmLabel="Видалити"
      />
    </div>
  );
};
