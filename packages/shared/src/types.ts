export type AppLanguage = 'uk' | 'ru' | 'en';
export type ThemeMode = 'light' | 'dark' | 'system';
export type UiDensity = 'compact' | 'comfortable' | 'spacious';
export type CurrencyCode = 'UAH' | 'USD' | 'EUR' | 'PLN';

export interface DashboardWidgetConfig {
  id: string;
  type:
    | 'kpi_active_orders'
    | 'kpi_new_orders'
    | 'kpi_completed_orders'
    | 'kpi_overdue_orders'
    | 'kpi_revenue'
    | 'kpi_expenses'
    | 'kpi_net_profit'
    | 'kpi_doctor_debt'
    | 'kpi_tech_payroll'
    | 'chart_revenue_expense_profit'
    | 'chart_orders_count'
    | 'chart_tech_productivity'
    | 'chart_top_works'
    | 'list_urgent_orders';
  visible: boolean;
  order: number;
  span: 1 | 2 | 3 | 4;
}

export interface SidebarItemConfig {
  id: string;
  visible: boolean;
  order: number;
}

export interface UserPreferencesPayload {
  theme: ThemeMode;
  accentColor: string;
  density: UiDensity;
  fontScale: number;
  compactMode: boolean;
  sidebarCollapsed: boolean;
  sidebarItems: SidebarItemConfig[];
  dashboardWidgets: DashboardWidgetConfig[];
  tableColumns: Record<string, string[]>;
  hiddenBlocks: string[];
  toothNumbering: 'FDI' | 'UNIVERSAL' | 'PALMER';
}

export const DEFAULT_DASHBOARD_WIDGETS: DashboardWidgetConfig[] = [
  { id: 'kpi_active_orders', type: 'kpi_active_orders', visible: true, order: 0, span: 1 },
  { id: 'kpi_new_orders', type: 'kpi_new_orders', visible: true, order: 1, span: 1 },
  { id: 'kpi_completed_orders', type: 'kpi_completed_orders', visible: true, order: 2, span: 1 },
  { id: 'kpi_overdue_orders', type: 'kpi_overdue_orders', visible: true, order: 3, span: 1 },
  { id: 'kpi_revenue', type: 'kpi_revenue', visible: true, order: 4, span: 1 },
  { id: 'kpi_expenses', type: 'kpi_expenses', visible: true, order: 5, span: 1 },
  { id: 'kpi_net_profit', type: 'kpi_net_profit', visible: true, order: 6, span: 1 },
  { id: 'kpi_doctor_debt', type: 'kpi_doctor_debt', visible: true, order: 7, span: 1 },
  { id: 'kpi_tech_payroll', type: 'kpi_tech_payroll', visible: true, order: 8, span: 4 },
  { id: 'chart_revenue_expense_profit', type: 'chart_revenue_expense_profit', visible: true, order: 9, span: 2 },
  { id: 'chart_orders_count', type: 'chart_orders_count', visible: true, order: 10, span: 2 },
  { id: 'chart_tech_productivity', type: 'chart_tech_productivity', visible: true, order: 11, span: 2 },
  { id: 'chart_top_works', type: 'chart_top_works', visible: true, order: 12, span: 2 },
  { id: 'list_urgent_orders', type: 'list_urgent_orders', visible: true, order: 13, span: 4 },
];

export const DEFAULT_SIDEBAR_ITEMS: SidebarItemConfig[] = [
  { id: 'dashboard', visible: true, order: 0 },
  { id: 'orders', visible: true, order: 1 },
  { id: 'catalog', visible: true, order: 2 },
  { id: 'formulas', visible: true, order: 3 },
  { id: 'doctors', visible: true, order: 4 },
  { id: 'employees', visible: true, order: 5 },
  { id: 'finance', visible: true, order: 6 },
  { id: 'inventory', visible: true, order: 7 },
  { id: 'documents', visible: true, order: 8 },
  { id: 'audit', visible: true, order: 9 },
  { id: 'settings', visible: true, order: 10 },
];

export const DEFAULT_USER_PREFERENCES: UserPreferencesPayload = {
  theme: 'light',
  accentColor: '#0D9488',
  density: 'comfortable',
  fontScale: 1,
  compactMode: false,
  sidebarCollapsed: false,
  sidebarItems: DEFAULT_SIDEBAR_ITEMS,
  dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS,
  tableColumns: {},
  hiddenBlocks: [],
  toothNumbering: 'FDI',
};

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  UAH: '₴',
  USD: '$',
  EUR: '€',
  PLN: 'zł',
};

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
  autoConsumeInventoryOnOrder: boolean;
  materialCostMode: 'catalog_fixed' | 'recipe_actual';
  notifications: {
    newOrder: boolean;
    statusChanged: boolean;
    overdueOrder: boolean;
    newComment: boolean;
    salaryAccrued: boolean;
    paymentReceived: boolean;
    debtReminder: boolean;
    debtReminderDays: number;
  };
  backups: {
    autoEnabled: boolean;
    frequencyHours: number;
    retentionCount: number;
  };
}

export const DEFAULT_LAB_SETTINGS: LabSettingsPayload = {
  orderNumberPrefix: 'DL',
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
  autoConsumeInventoryOnOrder: true,
  materialCostMode: 'catalog_fixed',
  notifications: {
    newOrder: true,
    statusChanged: true,
    overdueOrder: true,
    newComment: true,
    salaryAccrued: true,
    paymentReceived: true,
    debtReminder: true,
    debtReminderDays: 14,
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
  FINANCE_UPDATED: 'finance:updated',
  CATALOG_UPDATED: 'catalog:updated',
  INVENTORY_UPDATED: 'inventory:updated',
  SETTINGS_UPDATED: 'settings:updated',
  NOTIFICATION_NEW: 'notification:new',
} as const;
