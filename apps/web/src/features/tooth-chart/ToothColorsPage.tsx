import React, { useState } from 'react';
import { Palette, Plus, Edit3, Trash2, Check, X, Sparkles } from 'lucide-react';
import type { CustomToothColor } from '@dentallab/shared';
import { useAuthStore } from '@/store/auth';
import { apiRequest } from '@/lib/api';
import { cn } from '@/lib/format';
import { Button, GroupedSection, Input } from '@/components/ui/Primitives';
import { toast } from 'sonner';

const SUGGESTED_PALETTE = [
  '#16A34A',
  '#2563EB',
  '#7C3AED',
  '#EA580C',
  '#DB2777',
  '#0891B2',
  '#D97706',
  '#E11D48',
  '#0D9488',
  '#4F46E5',
  '#84CC16',
  '#F59E0B',
];

export const CustomToothColorsManager: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { preferences, setPreferences } = useAuthStore();
  const colors = preferences.customToothColors || [];

  const [name, setName] = useState('');
  const [hex, setHex] = useState('#2AABEE');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editHex, setEditHex] = useState('#2AABEE');

  const persistColors = (next: CustomToothColor[], message: string) => {
    setPreferences({ ...preferences, customToothColors: next });
    apiRequest('/settings/preferences', {
      method: 'PATCH',
      body: { customToothColors: next },
    }).catch(() => {});
    toast.success(message);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      toast.error('Вкажіть назву кольору');
      return;
    }
    const normalizedHex = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toUpperCase() : '#2AABEE';
    const next: CustomToothColor[] = [
      ...colors,
      {
        id: `tcol-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        color: normalizedHex,
      },
    ];
    persistColors(next, `Колір «${cleanName}» додано`);
    setName('');
  };

  const startEdit = (item: CustomToothColor) => {
    setEditingId(item.id);
    setEditName(item.name);
    setEditHex(item.color);
  };

  const saveEdit = () => {
    if (!editingId) return;
    const cleanName = editName.trim();
    if (!cleanName) {
      toast.error('Назва кольору не може бути порожньою');
      return;
    }
    const next = colors.map((c) =>
      c.id === editingId
        ? { ...c, name: cleanName, color: /^#[0-9a-fA-F]{6}$/.test(editHex) ? editHex.toUpperCase() : c.color }
        : c,
    );
    persistColors(next, 'Колір оновлено');
    setEditingId(null);
  };

  const removeColor = (id: string) => {
    const next = colors.filter((c) => c.id !== id);
    persistColors(next, 'Колір видалено');
  };

  return (
    <div className="space-y-4">
      <GroupedSection title="Додати власний колір для зубної формули">
        <form onSubmit={handleAdd} className="p-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
            <Input
              label="Назва кольору *"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Напр.: Золото, Імплант Ti, Гарантія, Повтор..."
            />

            <div className="flex items-center gap-2.5">
              <label className="relative w-11 h-11 rounded-2xl border-2 border-slate-200 dark:border-slate-700 overflow-hidden cursor-pointer shadow-xs shrink-0">
                <span className="block w-full h-full" style={{ backgroundColor: hex }} />
                <input
                  type="color"
                  value={hex}
                  onChange={(e) => setHex(e.target.value.toUpperCase())}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  aria-label="Обрати колір з палітри"
                />
              </label>
              <input
                type="text"
                value={hex}
                onChange={(e) => setHex(e.target.value)}
                maxLength={7}
                className="w-24 h-10.5 px-3 radius-control text-xs font-mono-num font-bold bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 uppercase focus:outline-none focus:border-[var(--accent)]"
                aria-label="HEX код кольору"
              />
              <Button type="submit" pill size="md">
                <Plus className="w-4 h-4" /> Додати
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-400">Швидка палітра:</span>
            {SUGGESTED_PALETTE.map((swatch) => (
              <button
                key={swatch}
                type="button"
                onClick={() => setHex(swatch)}
                style={{ backgroundColor: swatch }}
                className={cn(
                  'w-6.5 h-6.5 rounded-full cursor-pointer transition-transform hover:scale-110',
                  hex.toUpperCase() === swatch && 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110',
                )}
                title={swatch}
              />
            ))}
          </div>
        </form>
      </GroupedSection>

      <GroupedSection title={`Збережені кольори (${colors.length})`}>
        {colors.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <div className="w-11 h-11 rounded-2xl accent-soft-bg accent-text mx-auto flex items-center justify-center">
              <Palette className="w-5 h-5" />
            </div>
            <div className="font-bold text-sm text-slate-800 dark:text-white">
              Власних кольорів ще немає
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Створіть власні кольори вище — вони з’являться у вікні призначення робіт, швидкому призначенні та на панелі зубної формули.
            </p>
          </div>
        ) : (
          <div className={cn('grid gap-2.5 p-3.5', compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3')}>
            {colors.map((item) => {
              const isEditing = editingId === item.id;
              return (
                <div
                  key={item.id}
                  style={{ borderLeftColor: item.color }}
                  className="p-3 radius-control border border-slate-200/80 dark:border-slate-800 border-l-4 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-2.5 transition"
                >
                  {isEditing ? (
                    <div className="flex-1 flex items-center gap-2 min-w-0">
                      <label className="relative w-8 h-8 rounded-full border border-slate-300 overflow-hidden cursor-pointer shrink-0">
                        <span className="block w-full h-full" style={{ backgroundColor: editHex }} />
                        <input
                          type="color"
                          value={editHex}
                          onChange={(e) => setEditHex(e.target.value.toUpperCase())}
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        />
                      </label>
                      <input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            saveEdit();
                          }
                        }}
                        className="flex-1 min-w-0 h-8 px-2.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-[var(--accent)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={saveEdit}
                        className="p-1.5 rounded-full bg-emerald-500 text-white hover:bg-emerald-600 cursor-pointer"
                        title="Зберегти"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
                        title="Скасувати"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-8 h-8 rounded-xl shrink-0 shadow-xs border border-white/40 flex items-center justify-center text-white text-[10px] font-mono-num font-bold"
                          style={{ backgroundColor: item.color }}
                        >
                          11
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                            {item.name}
                          </div>
                          <div className="text-[11px] font-mono-num text-slate-400 uppercase">
                            {item.color}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          className="p-1.5 rounded-full text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer transition"
                          title="Редагувати"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeColor(item.id)}
                          className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer transition"
                          title="Видалити"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </GroupedSection>
    </div>
  );
};

export const ToothColorsPage: React.FC = () => {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
          <Sparkles className="w-6 h-6 accent-text" />
          Кольори зубної формули
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Створюйте власні кольори з довільною назвою для виділення зубів і конструкцій у нарядах
        </p>
      </div>
      <CustomToothColorsManager />
    </div>
  );
};
