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
  ImagePlus,
  Image as ImageIcon,
  Leaf,
  Wind,
} from 'lucide-react';
import {
  BUILTIN_THEME_PRESETS,
  DEFAULT_BOTTOM_NAV_ITEMS,
  DEFAULT_SIDEBAR_ITEMS,
  DEFAULT_USER_PREFERENCES,
  type BottomNavItemConfig,
  type CustomThemePreset,
  type InterfaceLayout,
  type SidebarItemConfig,
  type ThemeMode,
  type UiDensity,
  type UserPreferencesPayload,
} from '@dentallab/shared';
import { NAV_ICON_OPTIONS, getNavIcon } from '@/components/layout/navIcons';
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
import {
  GRADIENT_THEMES,
  NATURE_THEMES,
  clearCustomBackdrop,
  findBackdropTheme,
  saveCustomBackdrop,
  useCustomBackdrop,
  type BackdropTheme,
} from '@/lib/backdrops';
import { NatureScene } from '@/components/layout/AppBackdrop';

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

const BackdropThemeCard: React.FC<{ theme: BackdropTheme; active: boolean; onClick: () => void; tall?: boolean }> = ({
  theme,
  active,
  onClick,
  tall,
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={cn(
      'relative overflow-hidden radius-control border text-left transition cursor-pointer group',
      tall ? 'h-28' : 'h-20',
      active
        ? 'border-[var(--accent)] ring-2 ring-[var(--accent-soft)]'
        : 'border-slate-200/80 dark:border-white/10 hover:border-[var(--accent)]',
    )}
    style={{ background: theme.background }}
  >
    {theme.kind === 'nature' && <NatureScene id={theme.id} />}
    <span className="absolute left-2 bottom-2 right-2 flex items-center gap-1.5">
      <span
        className={cn(
          'px-2 py-1 rounded-full text-[11px] font-bold truncate backdrop-blur-sm',
          theme.theme === 'dark' ? 'bg-black/35 text-white' : 'bg-white/75 text-slate-900',
        )}
      >
        {theme.kind === 'nature' && <Leaf className="inline w-3 h-3 mr-1 -mt-0.5" />}
        {theme.name}
      </span>
      <span className="w-3.5 h-3.5 rounded-full border-2 border-white shrink-0 ml-auto" style={{ backgroundColor: theme.buttonColor }} />
    </span>
    {active && (
      <span className="absolute top-2 right-2 w-5 h-5 rounded-full accent-bg flex items-center justify-center">
        <Check className="w-3 h-3" />
      </span>
    )}
  </button>
);

const RangeField: React.FC<{
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  /** Instant local preview while dragging. */
  onPreview: (v: number) => void;
  /** Persist (called once on release). */
  onChange: (v: number) => void;
}> = ({ label, hint, value, min, max, onPreview, onChange }) => {
  // Local value while dragging; persisted on release so we don't spam the API.
  const [local, setLocal] = useState(value);
  const committed = React.useRef(value);
  React.useEffect(() => setLocal(value), [value]);
  // `value` already follows the live preview, so compare with the last saved value instead.
  const commit = () => {
    if (local === committed.current) return;
    committed.current = local;
    onChange(local);
  };
  return (
    <label className="block">
      <span className="flex items-center justify-between text-xs font-semibold">
        <span>{label}</span>
        <span className="tabular-nums text-slate-500">{local}%</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={local}
        onChange={(e) => {
          const v = Number(e.target.value);
          setLocal(v);
          onPreview(v);
        }}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        className="w-full mt-1.5 accent-[var(--accent)] cursor-pointer"
      />
      {hint && <span className="block text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
};

export const PersonalizationPage: React.FC = () => {
  const { t } = useTranslation();
  const { preferences, setPreferences } = useAuthStore();
  const [schemeName, setSchemeName] = useState('');
  const [newNavLabel, setNewNavLabel] = useState('');
  const [newNavTarget, setNewNavTarget] = useState('custom');
  const [newNavCustomUrl, setNewNavCustomUrl] = useState('');
  const [newNavIcon, setNewNavIcon] = useState('Star');
  const [newBottomPreset, setNewBottomPreset] = useState('catalog');
  const [newBottomLabel, setNewBottomLabel] = useState('');
  const [newBottomIcon, setNewBottomIcon] = useState('BookOpen');

  const updatePref = (patch: Partial<UserPreferencesPayload>) => {
    const merged: UserPreferencesPayload = { ...preferences, ...patch };
    setPreferences(merged);
    apiRequest('/settings/preferences', { method: 'PATCH', body: patch }).catch(() => {});
  };

  const customBackdrop = useCustomBackdrop();
  const [uploadingBackdrop, setUploadingBackdrop] = useState(false);
  const backdropFileRef = React.useRef<HTMLInputElement>(null);
  const activeBackdrop = findBackdropTheme(preferences.backdropId);
  const backdropActive = !!activeBackdrop || (preferences.backdropId === 'custom' && !!customBackdrop);

  const applyBackdropTheme = (theme: BackdropTheme) => {
    updatePref({
      theme: theme.theme,
      primaryColor: theme.primaryColor,
      accentColor: theme.accentColor,
      buttonColor: theme.buttonColor,
      backgroundColor: theme.backgroundColor,
      cardColor: theme.cardColor,
      sidebarColor: theme.sidebarColor,
      borderRadius: theme.borderRadius,
      activePresetId: theme.id,
      backdropId: theme.id,
      backdropDim: theme.dim,
      backdropOpacity: 100,
    });
    toast.success(`Застосовано тему «${theme.name}»`);
  };

  const handleBackdropFile = async (file?: File | null) => {
    if (!file) return;
    setUploadingBackdrop(true);
    try {
      await saveCustomBackdrop(file);
      updatePref({ backdropId: 'custom', backdropDim: preferences.backdropDim ?? 25, backdropOpacity: 100 });
      toast.success('Фон встановлено');
    } catch (err: any) {
      toast.error(err?.message || 'Не вдалося встановити фон');
    } finally {
      setUploadingBackdrop(false);
      if (backdropFileRef.current) backdropFileRef.current.value = '';
    }
  };

  const resetBackdrop = () => {
    clearCustomBackdrop();
    updatePref({ backdropId: '', backdropDim: 20, backdropOpacity: 100 });
    toast.success('Повернено стандартний фон');
  };

  const applyPreset = (preset: CustomThemePreset) => {
    updatePref({
      // Plain colour schemes replace a themed background, but keep the user's own photo.
      ...(preferences.backdropId && preferences.backdropId !== 'custom' ? { backdropId: '' } : {}),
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

  const addCustomSidebarItem = () => {
    const label = newNavLabel.trim();
    if (!label) {
      toast.error('Введіть назву нового розділу');
      return;
    }
    const id = `custom-${Date.now()}`;
    const path =
      newNavTarget === 'custom'
        ? `/custom/${id}`
        : newNavTarget === 'url'
          ? newNavCustomUrl.trim() || `/custom/${id}`
          : newNavTarget;
    const nextItem: SidebarItemConfig = {
      id,
      label,
      path,
      icon: newNavIcon,
      visible: true,
      order: sidebarItems.length,
      isCustom: true,
      group: 'main',
    };
    updatePref({ sidebarItems: [...sidebarItems, nextItem] });
    setNewNavLabel('');
    setNewNavCustomUrl('');
    toast.success(`Розділ «${label}» додано в навігацію`);
  };

  const removeCustomSidebarItem = (id: string) => {
    const next = sidebarItems.filter((x) => x.id !== id).map((x, i) => ({ ...x, order: i }));
    const nextBottom = bottomNavItems.filter((x) => x.id !== id).map((x, i) => ({ ...x, order: i }));
    updatePref({ sidebarItems: next, bottomNavItems: nextBottom });
    toast.success('Розділ видалено');
  };

  const bottomNavItems: BottomNavItemConfig[] = (
    preferences.bottomNavItems?.length ? preferences.bottomNavItems : DEFAULT_BOTTOM_NAV_ITEMS
  )
    .slice()
    .sort((a, b) => a.order - b.order);

  const moveBottomNav = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= bottomNavItems.length) return;
    const copy = [...bottomNavItems];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    updatePref({ bottomNavItems: copy.map((x, i) => ({ ...x, order: i })) });
  };

  const bottomSourceChoices: Array<{ id: string; label: string; path: string; icon: string }> = [
    { id: 'orders', label: 'Наряди', path: '/orders', icon: 'ClipboardList' },
    { id: 'new_order', label: 'Новий наряд', path: '/orders/new', icon: 'Plus' },
    { id: 'doctors', label: 'Лікарі', path: '/doctors', icon: 'Stethoscope' },
    { id: 'employees', label: 'Персонал', path: '/employees', icon: 'Users' },
    { id: 'catalog', label: 'Роботи й конструкції', path: '/catalog', icon: 'BookOpen' },
    { id: 'tooth-colors', label: 'Кольори зубів', path: '/tooth-colors', icon: 'Paintbrush' },
    { id: 'personalization', label: 'Оформлення', path: '/personalization', icon: 'Palette' },
    { id: 'documents', label: 'Документи', path: '/documents', icon: 'FileText' },
    { id: 'settings', label: 'Налаштування', path: '/settings', icon: 'Settings' },
    { id: 'menu', label: 'Меню (всі розділи)', path: '#menu', icon: 'LayoutGrid' },
    ...sidebarItems
      .filter((s) => s.isCustom)
      .map((s) => ({
        id: s.id,
        label: s.label || 'Розділ',
        path: s.path || `/custom/${s.id}`,
        icon: s.icon || 'Star',
      })),
  ];

  const addBottomNavItem = () => {
    const src = bottomSourceChoices.find((c) => c.id === newBottomPreset) || bottomSourceChoices[0];
    const id = bottomNavItems.some((b) => b.id === src.id) ? `${src.id}-${Date.now()}` : src.id;
    const item: BottomNavItemConfig = {
      id,
      label: newBottomLabel.trim() || src.label,
      path: src.path,
      icon: newBottomIcon || src.icon,
      visible: true,
      order: bottomNavItems.length,
      isCustom: true,
    };
    updatePref({ bottomNavItems: [...bottomNavItems, item] });
    setNewBottomLabel('');
    toast.success(`Елемент «${item.label}» додано на нижню панель`);
  };

  const removeBottomNavItem = (id: string) => {
    const next = bottomNavItems.filter((x) => x.id !== id).map((x, i) => ({ ...x, order: i }));
    updatePref({ bottomNavItems: next });
    toast.success('Елемент прибрано з нижньої панелі');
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
                { id: 'workspace', label: 'Студія (Робочий простір)', detail: 'Бічне скляне меню, картки за лікарями та нижня панель' },
                { id: 'messenger', label: 'Стрічка Pro', detail: 'Вузька іконкова панель зліва, колонка лікарів і наряди рядками' },
                { id: 'navigation-bar', label: 'Фокус (Мінімалізм)', detail: 'Максимум простору, великі картки зі стрічкою статусу й нижній пілл-док' },
                { id: 'minimal', label: 'Хаб (2×2 Вітрина)', detail: 'Пошук зверху, кругові швидкі дії, картки 2×2 та нижня панель' },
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
                  <span className="layout-preview" data-preview={layout.id} aria-hidden="true">
                    <i /><i /><i /><i /><i />
                  </span>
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

          {/* 2b. Gradient themes */}
          <GroupedSection title={`Градієнтні теми (${GRADIENT_THEMES.length})`}>
            <div className="p-4 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {GRADIENT_THEMES.map((theme) => (
                <BackdropThemeCard
                  key={theme.id}
                  theme={theme}
                  active={preferences.backdropId === theme.id}
                  onClick={() => applyBackdropTheme(theme)}
                />
              ))}
            </div>
          </GroupedSection>

          {/* 2c. Nature themes */}
          <GroupedSection title="Природні теми">
            <div className="p-4 grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 gap-2.5">
              {NATURE_THEMES.map((theme) => (
                <BackdropThemeCard
                  key={theme.id}
                  theme={theme}
                  active={preferences.backdropId === theme.id}
                  onClick={() => applyBackdropTheme(theme)}
                  tall
                />
              ))}
            </div>
          </GroupedSection>

          {/* 2d. Background settings & own photo */}
          <GroupedSection title="Фон програми">
            <div className="p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <div
                  className="w-full sm:w-36 h-20 radius-control border border-slate-200 dark:border-white/10 overflow-hidden relative shrink-0 bg-slate-100 dark:bg-slate-900"
                  style={
                    preferences.backdropId === 'custom' && customBackdrop
                      ? { backgroundImage: `url("${customBackdrop}")`, backgroundSize: 'cover', backgroundPosition: 'center' }
                      : activeBackdrop
                        ? { background: activeBackdrop.background }
                        : undefined
                  }
                >
                  {activeBackdrop?.kind === 'nature' && <NatureScene id={activeBackdrop.id} />}
                  {!backdropActive && (
                    <span className="absolute inset-0 grid place-items-center text-[11px] text-slate-400">Стандартний</span>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="text-sm font-bold">
                    {preferences.backdropId === 'custom' && customBackdrop
                      ? 'Ваше зображення'
                      : activeBackdrop
                        ? activeBackdrop.name
                        : 'Стандартний фон'}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={backdropFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleBackdropFile(e.target.files?.[0])}
                    />
                    <Button size="sm" pill onClick={() => backdropFileRef.current?.click()} disabled={uploadingBackdrop}>
                      <ImagePlus className="w-3.5 h-3.5" /> {uploadingBackdrop ? 'Обробка…' : 'Завантажити своє фото'}
                    </Button>
                    {customBackdrop && preferences.backdropId !== 'custom' && (
                      <Button size="sm" pill variant="outline" onClick={() => updatePref({ backdropId: 'custom' })}>
                        <ImageIcon className="w-3.5 h-3.5" /> Моє фото
                      </Button>
                    )}
                    {(backdropActive || customBackdrop) && (
                      <Button size="sm" pill variant="outline" onClick={resetBackdrop}>
                        <RotateCcw className="w-3.5 h-3.5" /> Стандартний фон
                      </Button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Фото автоматично стискається (до 1920 px) і зберігається на цьому пристрої.
                  </p>
                </div>
              </div>

              <div className={cn('grid grid-cols-1 sm:grid-cols-2 gap-4', !backdropActive && 'opacity-50 pointer-events-none')}>
                <RangeField
                  label="Затемнення фону"
                  hint="У світлій темі — світла вуаль"
                  value={preferences.backdropDim ?? 20}
                  min={0}
                  max={80}
                  onPreview={(v) => setPreferences({ ...preferences, backdropDim: v })}
                  onChange={(v) => updatePref({ backdropDim: v })}
                />
                <RangeField
                  label="Прозорість фонового шару"
                  hint="Наскільки помітне зображення"
                  value={preferences.backdropOpacity ?? 100}
                  min={10}
                  max={100}
                  onPreview={(v) => setPreferences({ ...preferences, backdropOpacity: v })}
                  onChange={(v) => updatePref({ backdropOpacity: v })}
                />
              </div>

              <div className={cn('flex items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-white/10', !backdropActive && 'opacity-50 pointer-events-none')}>
                <div className="min-w-0">
                  <div className="text-sm font-semibold flex items-center gap-1.5">
                    <Wind className="w-4 h-4 text-slate-400" /> Живий фон
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Легкий рух листя, пелюсток, хвиль і зірок у природних темах. Вимикається автоматично, якщо в системі ввімкнено «зменшити рух».
                  </div>
                </div>
                <Switch
                  checked={preferences.backdropMotion !== false}
                  onChange={(v: boolean) => updatePref({ backdropMotion: v })}
                />
              </div>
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
                  value={preferences.dentalChartVariant === 'compact' ? 'compact' : 'arch'}
                  onChange={(e) => updatePref({ dentalChartVariant: e.target.value as any })}
                >
                  <option value="arch">Анатомічна дуга</option>
                  <option value="compact">Компактна сітка</option>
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

          {/* 7. Sidebar & Navigation Customization */}
          <GroupedSection title="Налаштування навігації (розділи та бічне меню)">
            <div className="p-4 space-y-4">
              <Switch
                checked={Boolean(preferences.sidebarCollapsed)}
                onChange={(v) => updatePref({ sidebarCollapsed: v })}
                label="Згорнута бічна панель за замовчуванням"
                description="Показувати лише іконки розділів на комп’ютері"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {sidebarItems.map((item, idx) => {
                  const ItemIcon = getNavIcon(item.icon);
                  const displayTitle = item.label || t(`nav.${item.id}`);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between p-2.5 radius-control bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() =>
                            updatePref({
                              sidebarItems: sidebarItems.map((x) =>
                                x.id === item.id ? { ...x, visible: !x.visible } : x,
                              ),
                            })
                          }
                          title={item.visible ? 'Приховати розділ' : 'Показати розділ'}
                          className="p-1 rounded-full hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                        >
                          {item.visible ? (
                            <Eye className="w-4 h-4 accent-text" />
                          ) : (
                            <EyeOff className="w-4 h-4 text-slate-400" />
                          )}
                        </button>
                        {item.isCustom && <ItemIcon className="w-3.5 h-3.5 accent-text shrink-0" />}
                        <span className={cn('text-xs font-semibold truncate', !item.visible && 'opacity-45 line-through')}>
                          {displayTitle}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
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
                        {item.isCustom && (
                          <button
                            type="button"
                            onClick={() => removeCustomSidebarItem(item.id)}
                            className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                            title="Видалити власний розділ"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Add Custom Navigation Section */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Додати власний розділ в навігацію
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  <Input
                    value={newNavLabel}
                    onChange={(e) => setNewNavLabel(e.target.value)}
                    placeholder="Назва розділу..."
                  />
                  <Select value={newNavTarget} onChange={(e) => setNewNavTarget(e.target.value)}>
                    <option value="custom">Своя сторінка</option>
                    <option value="/orders">Наряди</option>
                    <option value="/orders?overdue=true">Прострочені наряди</option>
                    <option value="/orders/new">Новий наряд</option>
                    <option value="/doctors">Лікарі</option>
                    <option value="/tooth-colors">Кольори зубів</option>
                    <option value="/catalog">Роботи й конструкції</option>
                    <option value="/documents">Документи</option>
                    <option value="url">Зовнішнє посилання</option>
                  </Select>
                  <Select value={newNavIcon} onChange={(e) => setNewNavIcon(e.target.value)}>
                    {NAV_ICON_OPTIONS.map((ic) => (
                      <option key={ic.key} value={ic.key}>
                        Іконка: {ic.label}
                      </option>
                    ))}
                  </Select>
                  <Button type="button" pill onClick={addCustomSidebarItem}>
                    <Plus className="w-4 h-4" /> Додати розділ
                  </Button>
                </div>
                {newNavTarget === 'url' && (
                  <Input
                    value={newNavCustomUrl}
                    onChange={(e) => setNewNavCustomUrl(e.target.value)}
                    placeholder="https://... або /orders"
                  />
                )}
              </div>
            </div>
          </GroupedSection>

          {/* 8. Bottom Navigation Bar Customization */}
          <GroupedSection
            title="Налаштування нижньої панелі навігації"
            action={
              <button
                type="button"
                onClick={() => updatePref({ bottomNavItems: DEFAULT_BOTTOM_NAV_ITEMS })}
                className="text-[11px] font-bold accent-text hover:underline cursor-pointer"
              >
                Скинути нижню панель
              </button>
            }
          >
            <div className="p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {bottomNavItems.map((item, idx) => {
                  const Icon = getNavIcon(item.icon);
                  const displayTitle =
                    item.label ||
                    (item.id === 'new_order'
                      ? 'Новий'
                      : item.id === 'menu'
                        ? 'Меню'
                        : t(`nav.${item.id}`));
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between p-2.5 radius-control bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() =>
                            updatePref({
                              bottomNavItems: bottomNavItems.map((x) =>
                                x.id === item.id ? { ...x, visible: !x.visible } : x,
                              ),
                            })
                          }
                          className="p-1 rounded-full hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                        >
                          {item.visible ? (
                            <Eye className="w-4 h-4 accent-text" />
                          ) : (
                            <EyeOff className="w-4 h-4 text-slate-400" />
                          )}
                        </button>
                        <Icon className="w-4 h-4 accent-text shrink-0" />
                        <span className={cn('text-xs font-semibold truncate', !item.visible && 'opacity-45 line-through')}>
                          {displayTitle}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveBottomNav(idx, -1)}
                          className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveBottomNav(idx, 1)}
                          className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeBottomNavItem(item.id)}
                          className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                          title="Видалити з нижньої панелі"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Додати елемент на нижню панель
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  <Select
                    value={newBottomPreset}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewBottomPreset(val);
                      const found = bottomSourceChoices.find((c) => c.id === val);
                      if (found) setNewBottomIcon(found.icon);
                    }}
                  >
                    {bottomSourceChoices.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                  <Input
                    value={newBottomLabel}
                    onChange={(e) => setNewBottomLabel(e.target.value)}
                    placeholder="Підпис (необов’язково)..."
                  />
                  <Select value={newBottomIcon} onChange={(e) => setNewBottomIcon(e.target.value)}>
                    {NAV_ICON_OPTIONS.map((ic) => (
                      <option key={ic.key} value={ic.key}>
                        Іконка: {ic.label}
                      </option>
                    ))}
                  </Select>
                  <Button type="button" pill onClick={addBottomNavItem}>
                    <Plus className="w-4 h-4" /> На нижню панель
                  </Button>
                </div>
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
                  <span className="w-2 h-2 rounded-full bg-emerald-400" /> Робота готова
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
