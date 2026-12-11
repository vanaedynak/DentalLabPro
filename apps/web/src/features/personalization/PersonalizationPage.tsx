import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Sun,
  Moon,
  Monitor,
  RotateCcw,
  Plus,
  Trash2,
  Check,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Clock,
  Sparkles,
} from 'lucide-react';
import {
  BUILTIN_THEME_PRESETS,
  DEFAULT_SIDEBAR_ITEMS,
  DEFAULT_USER_PREFERENCES,
  type CustomThemePreset,
  type InterfaceLayout,
  type ThemeMode,
  type UiDensity,
  type UserPreferencesPayload,
} from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn } from '@/lib/format';
import {
  Button,
  Card,
  GroupedSection,
  Input,
  SegmentedControl,
  Select,
  Switch,
} from '@/components/ui/Primitives';
import { toast } from 'sonner';

const HIDEABLE_BLOCKS = [
  { id: 'top_search', label: 'Пошук у верхній панелі', desc: 'Приховати рядок швидкого пошуку зверху' },
  { id: 'sync_status', label: 'Індикатор синхронізації', desc: 'Приховати плашку «Синхронізовано»' },
  { id: 'order_templates', label: 'Швидкі шаблони в наряді', desc: 'Приховати стрічку шаблонів при створенні наряду' },
  { id: 'card_prices', label: 'Суми на картках нарядів', desc: 'Не показувати ціну прямо на картці в списку' },
  { id: 'sidebar_more_tools', label: 'Блок «Інструменти» в меню', desc: 'Приховати додаткові розділи (Документи, Аудит, Налаштування)' },
];

const ColorField: React.FC<{
  label: string;
  value: string;
  fallback: string;
  allowAuto?: boolean;
  onChange: (val: string) => void;
}> = ({ label, value, fallback, allowAuto, onChange }) => {
  const effective = value || fallback;
  return (
    <div className="flex items-center justify-between gap-3 p-3.5">
      <div className="min-w-0">
        <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">{label}</div>
        <div className="text-[11px] font-mono-num text-slate-400">
          {value ? value.toUpperCase() : `Авто (${fallback.toUpperCase()})`}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {allowAuto && value && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
          >
            Авто
          </button>
        )}
        <label className="relative w-10 h-10 rounded-full border-2 border-slate-200 dark:border-slate-700 overflow-hidden cursor-pointer shadow-xs shrink-0">
          <span
            className="block w-full h-full"
            style={{ backgroundColor: effective }}
          />
          <input
            type="color"
            value={effective}
            onChange={(e) => onChange(e.target.value)}
            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
          />
        </label>
      </div>
    </div>
  );
};

export const PersonalizationPage: React.FC = () => {
  const { t } = useTranslation();
  const { preferences, setPreferences } = useAuthStore();
  const [schemeName, setSchemeName] = useState('');

  const updatePref = (patch: Partial<UserPreferencesPayload>) => {
    const merged: UserPreferencesPayload = { ...preferences, ...patch };
    setPreferences(merged);
    apiRequest('/settings/preferences', { method: 'PATCH', body: patch }).catch(() => {});
  };

  const applyPreset = (preset: CustomThemePreset) => {
    updatePref({
      theme: preset.theme,
      primaryColor: preset.primaryColor,
      accentColor: preset.accentColor,
      buttonColor: preset.buttonColor,
      backgroundColor: preset.backgroundColor,
      cardColor: preset.cardColor,
      sidebarColor: preset.sidebarColor,
      borderRadius: preset.borderRadius,
      activePresetId: preset.id,
    });
    toast.success(`Застосовано тему «${preset.name}»`);
  };

  const saveCustomScheme = () => {
    const name = schemeName.trim();
    if (!name) {
      toast.error('Введіть назву вашої кольорової схеми');
      return;
    }
    const newPreset: CustomThemePreset = {
      id: `custom-${Date.now()}`,
      name,
      theme: preferences.theme,
      primaryColor: preferences.primaryColor || '#243B64',
      accentColor: preferences.accentColor || '#3B82F6',
      buttonColor: preferences.buttonColor || preferences.primaryColor || '#243B64',
      backgroundColor: preferences.backgroundColor || '',
      cardColor: preferences.cardColor || '',
      sidebarColor: preferences.sidebarColor || '',
      borderRadius: preferences.borderRadius ?? 18,
    };
    const nextList = [...(preferences.customThemes || []), newPreset];
    updatePref({ customThemes: nextList, activePresetId: newPreset.id });
    setSchemeName('');
    toast.success(`Схему «${name}» збережено`);
  };

  const deleteCustomScheme = (id: string) => {
    const nextList = (preferences.customThemes || []).filter((x) => x.id !== id);
    updatePref({ customThemes: nextList });
    toast.success('Схему видалено');
  };

  const resetDefaults = () => {
    const clean: UserPreferencesPayload = {
      ...DEFAULT_USER_PREFERENCES,
      customThemes: preferences.customThemes || [],
    };
    setPreferences(clean);
    apiRequest('/settings/preferences', { method: 'PATCH', body: clean }).catch(() => {});
    toast.success('Налаштування інтерфейсу скинуто до стандартних');
  };

  const toggleHiddenBlock = (id: string) => {
    const cur = new Set(preferences.hiddenBlocks || []);
    if (cur.has(id)) cur.delete(id);
    else cur.add(id);
    updatePref({ hiddenBlocks: Array.from(cur) });
  };

  const sidebarItems = (
    preferences.sidebarItems?.length ? preferences.sidebarItems : DEFAULT_SIDEBAR_ITEMS
  )
    .slice()
    .sort((a, b) => a.order - b.order);

  const moveSidebar = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= sidebarItems.length) return;
    const copy = [...sidebarItems];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    updatePref({ sidebarItems: copy.map((x, i) => ({ ...x, order: i })) });
  };

  const isDarkNow =
    preferences.theme === 'dark' ||
    (preferences.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const allCustomThemes = preferences.customThemes || [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-slate-900 dark:text-white">
            Персоналізація та тема
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Усі зміни миттєво застосовуються в інтерфейсі та зберігаються для вашого акаунту
          </p>
        </div>
        <Button variant="outline" pill size="sm" onClick={resetDefaults}>
          <RotateCcw className="w-3.5 h-3.5" /> Скинути до стандартних
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Controls */}
        <div className="lg:col-span-8 space-y-5">
          <GroupedSection title="Оболонка програми">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3.5">
              {([
                { id: 'workspace', label: 'Робочий простір', detail: 'Бічне меню та панель швидкого доступу' },
                { id: 'messenger', label: 'Месенджер', detail: 'Розділи списком зліва, робоча область праворуч' },
                { id: 'navigation-bar', label: 'Мобільна', detail: 'Нижня навігація та окреме меню розділів' },
                { id: 'minimal', label: 'Мінімалістична', detail: 'Компактна верхня навігація й широка робоча область' },
              ] satisfies Array<{ id: InterfaceLayout; label: string; detail: string }>).map((layout) => (
                <button
                  key={layout.id}
                  type="button"
                  aria-pressed={preferences.interfaceLayout === layout.id}
                  onClick={() => updatePref({ interfaceLayout: layout.id })}
                  className={cn(
                    'p-3 radius-control border text-left cursor-pointer',
                    preferences.interfaceLayout === layout.id
                      ? 'border-[var(--accent)] accent-soft-bg'
                      : 'border-slate-200 dark:border-white/15 hover:border-[var(--accent)]',
                  )}
                >
                  <span className="block text-sm font-bold">{layout.label}</span>
                  <span className="block mt-1 text-xs text-slate-600 dark:text-slate-300">{layout.detail}</span>
                </button>
              ))}
            </div>
          </GroupedSection>
          {/* 1. Theme Mode (Light / Dark / System) */}
          <GroupedSection title="Режим теми">
            <div className="p-3.5 grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'light', label: 'Світла', icon: Sun },
                  { id: 'dark', label: 'Темна', icon: Moon },
                  { id: 'system', label: 'Системна', icon: Monitor },
                ] as Array<{ id: ThemeMode; label: string; icon: any }>
              ).map((item) => {
                const Icon = item.icon;
                const active = preferences.theme === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => updatePref({ theme: item.id, backgroundColor: '', cardColor: '', sidebarColor: '' })}
                    className={cn(
                      'flex flex-col sm:flex-row items-center justify-center gap-2 py-3 px-3 radius-control border text-xs sm:text-sm font-bold transition cursor-pointer',
                      active
                        ? 'primary-bg border-transparent shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-[var(--accent)]',
                    )}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </GroupedSection>

          {/* 2. Ready Color Presets */}
          <GroupedSection title="Кольорові теми">
            <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {BUILTIN_THEME_PRESETS.map((preset) => {
                const active = preferences.activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={cn(
                      'p-3 radius-control border text-left transition cursor-pointer space-y-2.5',
                      active
                        ? 'border-[var(--accent)] ring-2 ring-[var(--accent-soft)]'
                        : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300',
                    )}
                    style={{
                      backgroundColor: preset.backgroundColor || (preset.theme === 'dark' ? '#0B111E' : '#F2F4F8'),
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center -space-x-1">
                        <span
                          className="w-5 h-5 rounded-full border-2 border-white shadow-xs"
                          style={{ backgroundColor: preset.primaryColor }}
                        />
                        <span
                          className="w-5 h-5 rounded-full border-2 border-white shadow-xs"
                          style={{ backgroundColor: preset.accentColor }}
                        />
                        <span
                          className="w-5 h-5 rounded-full border-2 border-white shadow-xs"
                          style={{ backgroundColor: preset.sidebarColor }}
                        />
                      </div>
                      {active && (
                        <span className="w-5 h-5 rounded-full accent-bg flex items-center justify-center">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <div
                      className={cn(
                        'text-xs font-bold truncate',
                        preset.theme === 'dark' ? 'text-white' : 'text-slate-900',
                      )}
                    >
                      {preset.name}
                    </div>
                  </button>
                );
              })}
            </div>
          </GroupedSection>

          {/* 3. Custom Colors */}
          <GroupedSection title="Налаштування кольорів">
            <ColorField
              label="Основний колір (картки нарядів, бренд)"
              value={preferences.primaryColor}
              fallback="#243B64"
              onChange={(v) => updatePref({ primaryColor: v, activePresetId: undefined })}
            />
            <ColorField
              label="Акцентний колір (індикатори, виділення)"
              value={preferences.accentColor}
              fallback="#3B82F6"
              onChange={(v) => updatePref({ accentColor: v, activePresetId: undefined })}
            />
            <ColorField
              label="Колір кнопок"
              value={preferences.buttonColor}
              fallback={preferences.primaryColor || '#243B64'}
              onChange={(v) => updatePref({ buttonColor: v, activePresetId: undefined })}
            />
            <ColorField
              label="Колір фону програми"
              value={preferences.backgroundColor}
              fallback={isDarkNow ? '#0B111E' : '#F2F4F8'}
              allowAuto
              onChange={(v) => updatePref({ backgroundColor: v, activePresetId: undefined })}
            />
            <ColorField
              label="Колір карток"
              value={preferences.cardColor}
              fallback={isDarkNow ? '#131C2E' : '#FFFFFF'}
              allowAuto
              onChange={(v) => updatePref({ cardColor: v, activePresetId: undefined })}
            />
            <ColorField
              label="Колір бічної панелі"
              value={preferences.sidebarColor}
              fallback={isDarkNow ? '#0E1525' : '#FFFFFF'}
              allowAuto
              onChange={(v) => updatePref({ sidebarColor: v, activePresetId: undefined })}
            />
          </GroupedSection>

          {/* 4. Save Own Custom Color Scheme */}
          <GroupedSection title="Мої кольорові схеми">
            <div className="p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex-1 min-w-[200px]">
                  <Input
                    value={schemeName}
                    onChange={(e) => setSchemeName(e.target.value)}
                    placeholder="Назва власної теми (напр. Моя клініка)..."
                  />
                </div>
                <Button pill size="md" onClick={saveCustomScheme}>
                  <Plus className="w-4 h-4" /> Зберегти схему
                </Button>
              </div>

              {allCustomThemes.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {allCustomThemes.map((ct) => (
                    <div
                      key={ct.id}
                      className="flex items-center justify-between gap-2 p-3 radius-control bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    >
                      <button
                        type="button"
                        onClick={() => applyPreset(ct)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="flex -space-x-1 shrink-0">
                          <span
                            className="w-4.5 h-4.5 rounded-full border border-white"
                            style={{ backgroundColor: ct.primaryColor }}
                          />
                          <span
                            className="w-4.5 h-4.5 rounded-full border border-white"
                            style={{ backgroundColor: ct.accentColor }}
                          />
                          <span
                            className="w-4.5 h-4.5 rounded-full border border-white"
                            style={{ backgroundColor: ct.buttonColor }}
                          />
                        </div>
                        <span className="text-xs font-bold truncate">{ct.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCustomScheme(ct.id)}
                        className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </GroupedSection>

          {/* 5. Typography, Border Radius & Density */}
          <GroupedSection title="Шрифт, скруглення та компактність">
            {/* Font Scale */}
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Розмір шрифту</span>
                <span className="text-xs font-mono-num font-bold accent-text">
                  {Math.round((preferences.fontScale || 1) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.85"
                max="1.2"
                step="0.05"
                value={preferences.fontScale || 1}
                onChange={(e) => updatePref({ fontScale: Number(e.target.value) })}
                className="w-full accent-[var(--accent)]"
              />
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'Малий', val: 0.9 },
                  { label: 'Стандарт', val: 1 },
                  { label: 'Великий', val: 1.1 },
                  { label: 'Дуже великий', val: 1.2 },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => updatePref({ fontScale: opt.val })}
                    className={cn(
                      'px-3 py-1 rounded-full text-xs font-semibold cursor-pointer transition',
                      Math.abs((preferences.fontScale || 1) - opt.val) < 0.01
                        ? 'primary-bg'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Border Radius */}
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Скруглення елементів</span>
                <span className="text-xs font-mono-num font-bold accent-text">
                  {preferences.borderRadius ?? 18}px
                </span>
              </div>
              <input
                type="range"
                min="6"
                max="28"
                step="2"
                value={preferences.borderRadius ?? 18}
                onChange={(e) => updatePref({ borderRadius: Number(e.target.value) })}
                className="w-full accent-[var(--accent)]"
              />
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'Строгий (8px)', val: 8 },
                  { label: 'Стандарт (14px)', val: 14 },
                  { label: 'DentBridge (18px)', val: 18 },
                  { label: 'М’який (24px)', val: 24 },
                ].map((r) => (
                  <button
                    key={r.val}
                    type="button"
                    onClick={() => updatePref({ borderRadius: r.val })}
                    className={cn(
                      'px-3 py-1 rounded-full text-xs font-semibold cursor-pointer transition',
                      (preferences.borderRadius ?? 18) === r.val
                        ? 'primary-bg'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
                    )}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Compact vs Standard Mode + Density */}
            <div className="p-4 space-y-3">
              <Switch
                checked={Boolean(preferences.compactMode)}
                onChange={(v) => updatePref({ compactMode: v, density: v ? 'compact' : 'comfortable' })}
                label="Компактний режим інтерфейсу"
                description="Зменшує відступи у таблицях і списках для більшої щільності даних"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1.5">
                    Щільність відступів
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['compact', 'comfortable', 'spacious'] as UiDensity[]).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => updatePref({ density: d, compactMode: d === 'compact' })}
                        className={cn(
                          'py-2 rounded-full text-xs font-semibold border cursor-pointer',
                          preferences.density === d
                            ? 'primary-bg border-transparent'
                            : 'border-slate-200 dark:border-slate-700',
                        )}
                      >
                        {d === 'compact' ? 'Компакт' : d === 'comfortable' ? 'Стандарт' : 'Просторий'}
                      </button>
                    ))}
                  </div>
                </div>

                <Select
                  label="Нумерація зубів за замовчуванням"
                  value={preferences.toothNumbering || 'FDI'}
                  onChange={(e) => updatePref({ toothNumbering: e.target.value as any })}
                >
                  <option value="FDI">FDI (11–48)</option>
                  <option value="UNIVERSAL">Universal (1–32)</option>
                  <option value="PALMER">Palmer</option>
                </Select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-white/10">
                <Select
                  label="Вигляд зубної формули за замовчуванням"
                  value={preferences.dentalChartVariant || 'tiles'}
                  onChange={(e) => updatePref({ dentalChartVariant: e.target.value as any })}
                >
                  <option value="tiles">Плитки (Вариант 3 — как на фото)</option>
                  <option value="arch">Анатомическая дуга (Вариант 1)</option>
                  <option value="compact">Компактная сетка (Вариант 2)</option>
                </Select>
                <div className="flex items-end pb-1">
                  <Switch
                    checked={preferences.liquidGlass !== false}
                    onChange={(v) => updatePref({ liquidGlass: v })}
                    label="Ефект матового скла"
                    description="Полупрозрачное жидкое стекло в стиле Telegram"
                  />
                </div>
              </div>
            </div>
          </GroupedSection>

          {/* 6. Hide Unnecessary Elements */}
          <GroupedSection title="Приховування зайвих елементів">
            <div className="p-4 space-y-3">
              {HIDEABLE_BLOCKS.map((blk) => (
                <Switch
                  key={blk.id}
                  checked={!(preferences.hiddenBlocks || []).includes(blk.id)}
                  onChange={() => toggleHiddenBlock(blk.id)}
                  label={blk.label}
                  description={blk.desc}
                />
              ))}
            </div>
          </GroupedSection>

          {/* 7. Sidebar Panel Customization */}
          <GroupedSection title="Налаштування бічної панелі">
            <div className="p-4 space-y-3">
              <Switch
                checked={Boolean(preferences.sidebarCollapsed)}
                onChange={(v) => updatePref({ sidebarCollapsed: v })}
                label="Згорнута бічна панель за замовчуванням"
                description="Показувати лише іконки розділів на комп’ютері"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                {sidebarItems.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between p-2.5 radius-control bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800"
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={item.id === 'settings' || item.id === 'personalization'}
                        onClick={() =>
                          updatePref({
                            sidebarItems: sidebarItems.map((x) =>
                              x.id === item.id ? { ...x, visible: !x.visible } : x,
                            ),
                          })
                        }
                        className="p-1 rounded-full hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                      >
                        {item.visible ? (
                          <Eye className="w-4 h-4 accent-text" />
                        ) : (
                          <EyeOff className="w-4 h-4 text-slate-400" />
                        )}
                      </button>
                      <span className="text-xs font-semibold">{t(`nav.${item.id}`)}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveSidebar(idx, -1)}
                        className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSidebar(idx, 1)}
                        className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </GroupedSection>
        </div>

        {/* RIGHT COLUMN: Live Interactive Preview */}
        <div className="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 accent-text" /> Живий перегляд
              </span>
              <span className="text-[11px] font-semibold text-emerald-600">Автозбереження</span>
            </div>

            <SegmentedControl
              className="w-full"
              value="work"
              onChange={() => {}}
              options={[
                { id: 'all', label: 'Всі', count: 5 },
                { id: 'work', label: 'В роботі', count: 2 },
                { id: 'done', label: 'Готові' },
              ]}
            />

            {/* Sample DentBridge Hero Card reflecting live CSS variables */}
            <div className="order-hero-card p-4 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-display font-extrabold text-base">Олексій Петренко</div>
                  <div className="text-xs opacity-70 font-mono-num">№267 · A1</div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold">
                  <span className="w-2 h-2 rounded-full bg-blue-400" /> В роботі
                </span>
              </div>
              <div className="h-px bg-white/15" />
              <div className="flex items-baseline justify-between">
                <span className="text-xs opacity-90">Металокераміка · 16 од.</span>
                <span className="font-display font-extrabold text-base tabular-nums">19 200 ₴</span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-amber-300 font-semibold">
                <Clock className="w-3.5 h-3.5" /> Через 2 дні · 31.10.26
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button pill size="sm" className="flex-1">
                Основна кнопка
              </Button>
              <Button variant="accent" pill size="sm" className="flex-1">
                Акцент
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};
