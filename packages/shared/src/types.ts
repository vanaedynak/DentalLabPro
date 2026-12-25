export type AppLanguage = 'uk' | 'ru' | 'en';
export type ThemeMode = 'light' | 'dark' | 'system';
export type UiDensity = 'compact' | 'comfortable' | 'spacious';
export type CurrencyCode = 'UAH' | 'USD' | 'EUR' | 'PLN';
export type InterfaceLayout = 'workspace' | 'messenger' | 'navigation-bar' | 'minimal';
export type DentalChartVariant = 'arch' | 'compact';

export interface ToothWorkOption {
  id: string;
  name: string;
  shortLabel: string;
  color: string;
  defaultConstructionType?: 'single' | 'bridge' | 'other';
  defaultRole?: 'abutment' | 'pontic' | 'none';
  isActive?: boolean;
}

export interface ConstructionTypeOption {
  id: string;
  code: 'single' | 'bridge' | 'other' | string;
  name: string;
}

export interface BridgeRoleOption {
  id: string;
  code: 'abutment' | 'pontic' | string;
  name: string;
  shortLabel: string;
}

export interface ToothAssignmentEntry {
  toothCode: string;
  workTypeId?: string;
  workTypeName: string;
  shortLabel?: string;
  role?: 'abutment' | 'pontic' | string;
  roleName?: string;
  color?: string;
  note?: string;
}

export interface OrderPatientName {
  patientName: string;
  patientFirstName: string | null;
  patientLastName: string | null;
}

export function readOrderPatientName(input: Partial<OrderPatientName>): OrderPatientName {
  const patientFirstName = typeof input.patientFirstName === 'string' ? input.patientFirstName.trim() : '';
  const patientLastName = typeof input.patientLastName === 'string' ? input.patientLastName.trim() : '';
  if (input.patientFirstName !== undefined || input.patientLastName !== undefined) {
    return {
      patientName: patientFirstName ? [patientLastName, patientFirstName].filter(Boolean).join(' ') : '',
      patientFirstName: patientFirstName || null,
      patientLastName: patientLastName || null,
    };
  }
  return {
    patientName: typeof input.patientName === 'string' ? input.patientName.trim() : '',
    patientFirstName: null,
    patientLastName: null,
  };
}

export const DENTURE_WORKS = {
  'partial-denture': { name: 'Частковий протез', color: '#0D9488' },
  'full-denture': { name: 'Повний протез', color: '#9F4074' },
} as const;
export type DentureWorkType = keyof typeof DENTURE_WORKS;

export function isDentureWorkType(value: unknown): value is DentureWorkType {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(DENTURE_WORKS, value);
}

export interface OrderWorkGroupMeta {
  groupId: string;
  groupName: string;
  constructionType: 'single' | 'bridge' | 'other' | string;
  constructionTypeName: string;
  jaw?: 'upper' | 'lower' | 'both' | null;
  dentureTeeth?: string[];
  bridgeNumber?: number | null;
  color: string;
  teeth: ToothAssignmentEntry[];
  manualTechPay: number | null;
}

export interface CustomToothColor {
  id: string;
  name: string;
  color: string;
}

export const BRIDGE_COLOR_PALETTE = [
  '#16A34A', // Emerald (like Photo 1)
  '#2563EB', // Cobalt Blue
  '#7C3AED', // Violet
  '#EA580C', // Orange
  '#DB2777', // Pink
  '#0891B2', // Cyan
  '#D97706', // Amber
  '#E11D48', // Rose
  '#0D9488', // Teal
  '#4F46E5', // Indigo
];

export const DEFAULT_TOOTH_WORK_OPTIONS: ToothWorkOption[] = [
  { id: 'mk', name: 'Металокераміка', shortLabel: 'МК', color: '#16A34A', defaultConstructionType: 'single', defaultRole: 'none', isActive: true },
  { id: 'zirconia', name: 'Цирконієва коронка', shortLabel: 'Циркон', color: '#2563EB', defaultConstructionType: 'single', defaultRole: 'none', isActive: true },
  { id: 'ceramic', name: 'Керамічна коронка', shortLabel: 'Керам', color: '#0891B2', defaultConstructionType: 'single', defaultRole: 'none', isActive: true },
  { id: 'veneer', name: 'Вінір', shortLabel: 'Вінір', color: '#DB2777', defaultConstructionType: 'single', defaultRole: 'none', isActive: true },
  { id: 'facet', name: 'Фасетка', shortLabel: 'Фасетка', color: '#E11D48', defaultConstructionType: 'single', defaultRole: 'none', isActive: true },
  { id: 'inlay', name: 'Вкладка', shortLabel: 'Вкладка', color: '#EA580C', defaultConstructionType: 'single', defaultRole: 'none', isActive: true },
  { id: 'abutment_crown', name: 'Опорна коронка', shortLabel: 'Опора', color: '#0D9488', defaultConstructionType: 'bridge', defaultRole: 'abutment', isActive: true },
  { id: 'pontic', name: 'Проміжна частина (понтик)', shortLabel: 'Понтик', color: '#7C3AED', defaultConstructionType: 'bridge', defaultRole: 'pontic', isActive: true },
  { id: 'other', name: 'Інша конструкція', shortLabel: 'Інше', color: '#64748B', defaultConstructionType: 'other', defaultRole: 'none', isActive: true },
];

export const DEFAULT_CONSTRUCTION_TYPES: ConstructionTypeOption[] = [
  { id: 'ct-single', code: 'single', name: 'Одиночна коронка' },
  { id: 'ct-bridge', code: 'bridge', name: 'Мостоподібна конструкція' },
  { id: 'ct-other', code: 'other', name: 'Інша конструкція' },
];

export const DEFAULT_BRIDGE_ROLES: BridgeRoleOption[] = [
  { id: 'br-abutment', code: 'abutment', name: 'Опорний зуб', shortLabel: 'Опора' },
  { id: 'br-pontic', code: 'pontic', name: 'Проміжний зуб (понтик)', shortLabel: 'Понтик' },
];

export interface SidebarItemConfig {
  id: string;
  visible: boolean;
  order: number;
  label?: string;
  path?: string;
  icon?: string;
  isCustom?: boolean;
  group?: 'main' | 'more';
}

export interface BottomNavItemConfig {
  id: string;
  visible: boolean;
  order: number;
  label?: string;
  path?: string;
  icon?: string;
  isCustom?: boolean;
}

export interface CustomThemePreset {
  id: string;
  name: string;
  theme: ThemeMode;
  primaryColor: string;
  accentColor: string;
  buttonColor: string;
  backgroundColor: string;
  cardColor: string;
  sidebarColor: string;
  borderRadius: number;
}

export type HotkeyAction =
  | 'prevTooth'
  | 'nextTooth'
  | 'toggleJaw'
  | 'toggleSelectTooth'
  | 'clearSelection'
  | 'prevCategory'
  | 'nextCategory'
  | 'assignActiveWork'
  | 'removeAssignment'
  | 'copyAssignment'
  | 'undo'
  | 'redo'
  | 'saveOrder'
  | 'nextStage'
  | 'toggleHotkeysHelp';

export type HotkeyMap = Record<HotkeyAction, string>;

export const DEFAULT_HOTKEYS: HotkeyMap = {
  prevTooth: 'ArrowLeft',
  nextTooth: 'ArrowRight',
  toggleJaw: 'ArrowDown',
  toggleSelectTooth: 'Space',
  clearSelection: 'Escape',
  prevCategory: '[',
  nextCategory: ']',
  assignActiveWork: 'Enter',
  removeAssignment: 'Delete',
  copyAssignment: 'Alt+C',
  undo: 'Ctrl+Z',
  redo: 'Ctrl+Y',
  saveOrder: 'Ctrl+S',
  nextStage: 'Alt+ArrowRight',
  toggleHotkeysHelp: 'F1',
};

export interface HotkeyActionMeta {
  action: HotkeyAction;
  group: 'teeth' | 'works' | 'editing' | 'navigation';
  labelUk: string;
  labelRu: string;
  labelEn: string;
  descriptionUk: string;
  descriptionRu: string;
}

export const HOTKEY_ACTIONS_META: HotkeyActionMeta[] = [
  {
    action: 'prevTooth',
    group: 'teeth',
    labelUk: 'Попередній зуб',
    labelRu: 'Предыдущий зуб',
    labelEn: 'Previous Tooth',
    descriptionUk: 'Перемістити фокус на попередній зуб у дузі',
    descriptionRu: 'Переместить фокус на предыдущий зуб в дуге',
  },
  {
    action: 'nextTooth',
    group: 'teeth',
    labelUk: 'Наступний зуб',
    labelRu: 'Следующий зуб',
    labelEn: 'Next Tooth',
    descriptionUk: 'Перемістити фокус на наступний зуб у дузі',
    descriptionRu: 'Переместить фокус на следующий зуб в дуге',
  },
  {
    action: 'toggleJaw',
    group: 'teeth',
    labelUk: 'Перемкнути щелепу',
    labelRu: 'Переключить челюсть',
    labelEn: 'Switch Jaw',
    descriptionUk: 'Швидкий перехід між верхньою та нижньою щелепою',
    descriptionRu: 'Быстрый переход между верхней и нижней челюстью',
  },
  {
    action: 'toggleSelectTooth',
    group: 'teeth',
    labelUk: 'Вибрати / зняти зуб',
    labelRu: 'Выбрать / снять зуб',
    labelEn: 'Toggle Tooth Selection',
    descriptionUk: 'Додати або прибрати поточний зуб із виділення',
    descriptionRu: 'Добавить или убрать текущий зуб из выделения',
  },
  {
    action: 'clearSelection',
    group: 'teeth',
    labelUk: 'Зняти все виділення',
    labelRu: 'Снять выделение',
    labelEn: 'Clear Selection',
    descriptionUk: 'Очистити виділені зуби або вийти з режиму копіювання',
    descriptionRu: 'Очистить выделенные зубы или выйти из режима копирования',
  },
  {
    action: 'prevCategory',
    group: 'works',
    labelUk: 'Попередня категорія робіт',
    labelRu: 'Предыдущая категория работ',
    labelEn: 'Previous Work Category',
    descriptionUk: 'Перемкнути панель робіт на попередню категорію',
    descriptionRu: 'Переключить панель работ на предыдущую категорию',
  },
  {
    action: 'nextCategory',
    group: 'works',
    labelUk: 'Наступна категорія робіт',
    labelRu: 'Следующая категория работ',
    labelEn: 'Next Work Category',
    descriptionUk: 'Перемкнути панель робіт на наступну категорію',
    descriptionRu: 'Переключить панель работ на следующую категорию',
  },
  {
    action: 'assignActiveWork',
    group: 'works',
    labelUk: 'Призначити обрану роботу',
    labelRu: 'Назначить выбранную работу',
    labelEn: 'Assign Active Work',
    descriptionUk: 'Призначити підсвічену роботу обраним зубам',
    descriptionRu: 'Назначить активную работу выделенным зубам',
  },
  {
    action: 'removeAssignment',
    group: 'works',
    labelUk: 'Видалити призначення',
    labelRu: 'Удалить назначение',
    labelEn: 'Remove Assignment',
    descriptionUk: 'Прибрати призначену роботу з обраних зубів',
    descriptionRu: 'Убрать назначенную работу с выделенных зубов',
  },
  {
    action: 'copyAssignment',
    group: 'works',
    labelUk: 'Копіювати призначення',
    labelRu: 'Копировать назначение',
    labelEn: 'Copy Assignment',
    descriptionUk: 'Увімкнути режим копіювання роботи з поточного зуба на інші',
    descriptionRu: 'Включить режим копирования работы с текущего зуба на другие',
  },
  {
    action: 'undo',
    group: 'editing',
    labelUk: 'Скасувати дію (Undo)',
    labelRu: 'Отменить действие (Undo)',
    labelEn: 'Undo',
    descriptionUk: 'Повернути попередній стан формули та робіт',
    descriptionRu: 'Вернуть предыдущее состояние формулы и работ',
  },
  {
    action: 'redo',
    group: 'editing',
    labelUk: 'Повторити дію (Redo)',
    labelRu: 'Повторить действие (Redo)',
    labelEn: 'Redo',
    descriptionUk: 'Повторити скасовану дію',
    descriptionRu: 'Повторить отменённое действие',
  },
  {
    action: 'saveOrder',
    group: 'editing',
    labelUk: 'Зберегти наряд',
    labelRu: 'Сохранить наряд',
    labelEn: 'Save Order',
    descriptionUk: 'Зберегти зміни у поточному наряді',
    descriptionRu: 'Сохранить изменения в текущем наряде',
  },
  {
    action: 'nextStage',
    group: 'navigation',
    labelUk: 'Наступний етап оформлення',
    labelRu: 'Следующий этап оформления',
    labelEn: 'Next Workflow Stage',
    descriptionUk: 'Швидко перейти між блоками: Формула → Параметри → Вартість → Зберегти',
    descriptionRu: 'Быстро перейти между этапами: Формула → Параметры → Стоимость → Сохранить',
  },
  {
    action: 'toggleHotkeysHelp',
    group: 'navigation',
    labelUk: 'Довідка гарячих клавіш',
    labelRu: 'Справка горячих клавиш',
    labelEn: 'Hotkeys Help',
    descriptionUk: 'Відкрити або закрити вікно зі списком та налаштуванням клавіш',
    descriptionRu: 'Открыть или закрыть окно со списком и настройкой клавиш',
  },
];

export interface UserPreferencesPayload {
  interfaceLayout: InterfaceLayout;
  theme: ThemeMode;
  primaryColor: string;
  accentColor: string;
  buttonColor: string;
  backgroundColor: string;
  cardColor: string;
  sidebarColor: string;
  borderRadius: number;
  activePresetId?: string;
  customThemes: CustomThemePreset[];
  density: UiDensity;
  fontScale: number;
  compactMode: boolean;
  sidebarCollapsed: boolean;
  sidebarItems: SidebarItemConfig[];
  bottomNavItems?: BottomNavItemConfig[];
  customToothColors?: CustomToothColor[];
  tableColumns: Record<string, string[]>;
  hiddenBlocks: string[];
  toothNumbering: 'FDI' | 'UNIVERSAL' | 'PALMER';
  dentalChartVariant?: DentalChartVariant;
  liquidGlass?: boolean;
  /** Background scene: '' = plain colour, 'g-*' gradient, 'n-*' nature scene, 'custom' = user image (kept on the device). */
  backdropId?: string;
  /** 0–80: darkening (dark mode) or light veil (light mode) over the background, in %. */
  backdropDim?: number;
  /** 10–100: visibility of the background layer, in %. */
  backdropOpacity?: number;
  /** Gentle background animation (leaves, petals, stars). Always off with prefers-reduced-motion. */
  backdropMotion?: boolean;
  hotkeys: HotkeyMap;
}

export const BUILTIN_THEME_PRESETS: CustomThemePreset[] = [
  {
    id: 'graphite',
    name: 'Графітова',
    theme: 'dark',
    primaryColor: '#D1D5DB',
    accentColor: '#A5B4FC',
    buttonColor: '#A5B4FC',
    backgroundColor: '#18181B',
    cardColor: '#27272A',
    sidebarColor: '#202023',
    borderRadius: 17,
  },
  {
    id: 'lagoon',
    name: 'Лагуна',
    theme: 'dark',
    primaryColor: '#99F6E4',
    accentColor: '#5EEAD4',
    buttonColor: '#5EEAD4',
    backgroundColor: '#081B1D',
    cardColor: '#133033',
    sidebarColor: '#102629',
    borderRadius: 18,
  },
  {
    id: 'lavender',
    name: 'Лаванда',
    theme: 'light',
    primaryColor: '#4C1D95',
    accentColor: '#6D28D9',
    buttonColor: '#6D28D9',
    backgroundColor: '#F1ECFA',
    cardColor: '#FDFCFF',
    sidebarColor: '#F7F2FF',
    borderRadius: 19,
  },
  {
    id: 'telegram-liquid-light',
    name: 'Telegram Liquid Glass',
    theme: 'light',
    primaryColor: '#1E3A5F',
    accentColor: '#2AABEE',
    buttonColor: '#2AABEE',
    backgroundColor: '#EAF2FA',
    cardColor: '#FFFFFF',
    sidebarColor: '#F5F9FD',
    borderRadius: 22,
  },
  {
    id: 'telegram-liquid-dark',
    name: 'Telegram Glass Dark',
    theme: 'dark',
    primaryColor: '#1E293B',
    accentColor: '#38BDF8',
    buttonColor: '#2AABEE',
    backgroundColor: '#0A0F1A',
    cardColor: '#141D2E',
    sidebarColor: '#0E1624',
    borderRadius: 22,
  },
  {
    id: 'dentbridge-navy',
    name: 'DentBridge Navy',
    theme: 'light',
    primaryColor: '#243B64',
    accentColor: '#3B82F6',
    buttonColor: '#243B64',
    backgroundColor: '#F2F4F8',
    cardColor: '#FFFFFF',
    sidebarColor: '#FFFFFF',
    borderRadius: 18,
  },
  {
    id: 'clinical-teal',
    name: 'Clinical Teal',
    theme: 'light',
    primaryColor: '#0F4C5C',
    accentColor: '#0D9488',
    buttonColor: '#0D9488',
    backgroundColor: '#F4F8F9',
    cardColor: '#FFFFFF',
    sidebarColor: '#FFFFFF',
    borderRadius: 16,
  },
  {
    id: 'midnight-pro',
    name: 'Midnight Studio',
    theme: 'dark',
    primaryColor: '#264173',
    accentColor: '#60A5FA',
    buttonColor: '#3B82F6',
    backgroundColor: '#0B111E',
    cardColor: '#131C2E',
    sidebarColor: '#0E1525',
    borderRadius: 18,
  },
  {
    id: 'emerald-clinic',
    name: 'Emerald Clinic',
    theme: 'light',
    primaryColor: '#164E3B',
    accentColor: '#10B981',
    buttonColor: '#059669',
    backgroundColor: '#F3F7F5',
    cardColor: '#FFFFFF',
    sidebarColor: '#FFFFFF',
    borderRadius: 16,
  },
  {
    id: 'warm-porcelain',
    name: 'Warm Porcelain',
    theme: 'light',
    primaryColor: '#3F342C',
    accentColor: '#D97706',
    buttonColor: '#3F342C',
    backgroundColor: '#F7F5F0',
    cardColor: '#FFFDF9',
    sidebarColor: '#FFFDF9',
    borderRadius: 20,
  },
  {
    id: 'royal-cobalt',
    name: 'Royal Cobalt',
    theme: 'light',
    primaryColor: '#1E293B',
    accentColor: '#4F46E5',
    buttonColor: '#4F46E5',
    backgroundColor: '#F4F5FA',
    cardColor: '#FFFFFF',
    sidebarColor: '#1E293B',
    borderRadius: 16,
  },
];

export const DEFAULT_SIDEBAR_ITEMS: SidebarItemConfig[] = [
  { id: 'orders', visible: true, order: 1 },
  { id: 'doctors', visible: true, order: 3 },
  { id: 'employees', visible: true, order: 4 },
  { id: 'catalog', visible: true, order: 5 },
  { id: 'tooth-colors', visible: true, order: 6, group: 'more' },
  { id: 'personalization', visible: true, order: 7 },
  { id: 'incoming-orders', visible: true, order: 8, group: 'main' },
  { id: 'documents', visible: true, order: 9 },
  { id: 'audit', visible: true, order: 10 },
  { id: 'settings', visible: true, order: 11 },
];

export const DEFAULT_BOTTOM_NAV_ITEMS: BottomNavItemConfig[] = [
  { id: 'orders', icon: 'ClipboardList', path: '/orders', visible: true, order: 0 },
  { id: 'new_order', icon: 'Plus', path: '/orders/new', visible: true, order: 1 },
  { id: 'doctors', icon: 'Stethoscope', path: '/doctors', visible: true, order: 2 },
  { id: 'menu', icon: 'LayoutGrid', path: '#menu', visible: true, order: 3 },
];

export const DEFAULT_USER_PREFERENCES: UserPreferencesPayload = {
  interfaceLayout: 'workspace',
  theme: 'light',
  primaryColor: '#1E3A5F',
  accentColor: '#2AABEE',
  buttonColor: '#2AABEE',
  backgroundColor: '',
  cardColor: '',
  sidebarColor: '',
  borderRadius: 22,
  activePresetId: 'telegram-liquid-light',
  customThemes: [],
  density: 'comfortable',
  fontScale: 1,
  compactMode: false,
  sidebarCollapsed: false,
  sidebarItems: DEFAULT_SIDEBAR_ITEMS,
  bottomNavItems: DEFAULT_BOTTOM_NAV_ITEMS,
  customToothColors: [],
  tableColumns: {},
  hiddenBlocks: [],
  toothNumbering: 'FDI',
  dentalChartVariant: 'arch',
  liquidGlass: true,
  backdropId: '',
  backdropDim: 20,
  backdropOpacity: 100,
  backdropMotion: true,
  hotkeys: { ...DEFAULT_HOTKEYS },
};

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  UAH: '₴',
  USD: '$',
  EUR: '€',
  PLN: 'zł',
};

/** A tooth shade the laboratory added next to the standard VITA shades. */
export interface CustomShade {
  id: string;
  name: string;
  color: string;
}

export interface LabSettingsPayload {
  orderNumberPrefix: string;
  orderNumberPadding: number;
  orderNumberIncludeYear: boolean;
  nextOrderSequence: number;
  defaultDueDays: number;
  requiredOrderFields: string[];
  allowOrderEditAfterDelivered: boolean;
  allowDoctorPortal: boolean;
  defaultSalaryMode: 'piecework' | 'percent' | 'fixed';
  defaultSalaryPeriod: 'weekly' | 'biweekly' | 'monthly';
  autoAccruePayrollOnStatus: boolean;
  materialCostMode: 'catalog_fixed' | 'recipe_actual';
  toothWorkOptions?: ToothWorkOption[];
  constructionTypes?: ConstructionTypeOption[];
  bridgeRoles?: BridgeRoleOption[];
  customShades?: CustomShade[];
  notifications: {
    newOrder: boolean;
    statusChanged: boolean;
    overdueOrder: boolean;
    newComment: boolean;
    salaryAccrued: boolean;
  };
  backups: {
    autoEnabled: boolean;
    frequencyHours: number;
    retentionCount: number;
  };
}

export const DEFAULT_LAB_SETTINGS: LabSettingsPayload = {
  orderNumberPrefix: 'DA',
  orderNumberPadding: 4,
  orderNumberIncludeYear: true,
  nextOrderSequence: 1,
  defaultDueDays: 5,
  requiredOrderFields: ['doctorId', 'patientName'],
  allowOrderEditAfterDelivered: false,
  allowDoctorPortal: true,
  defaultSalaryMode: 'piecework',
  defaultSalaryPeriod: 'monthly',
  autoAccruePayrollOnStatus: true,
  materialCostMode: 'catalog_fixed',
  toothWorkOptions: DEFAULT_TOOTH_WORK_OPTIONS,
  constructionTypes: DEFAULT_CONSTRUCTION_TYPES,
  bridgeRoles: DEFAULT_BRIDGE_ROLES,
  notifications: {
    newOrder: true,
    statusChanged: true,
    overdueOrder: true,
    newComment: true,
    salaryAccrued: true,
  },
  backups: {
    autoEnabled: true,
    frequencyHours: 24,
    retentionCount: 14,
  },
};

export const REALTIME_EVENTS = {
  ORDER_CREATED: 'order:created',
  ORDER_UPDATED: 'order:updated',
  ORDER_DELETED: 'order:deleted',
  COMPENSATION_UPDATED: 'employees:compensation_updated',
  CATALOG_UPDATED: 'catalog:updated',
  SETTINGS_UPDATED: 'settings:updated',
  NOTIFICATION_NEW: 'notification:new',
} as const;
