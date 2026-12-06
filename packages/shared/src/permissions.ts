export const PERMISSIONS = {
  // Dashboard
  DASHBOARD_VIEW: 'dashboard.view',
  DASHBOARD_VIEW_FINANCE_KPIS: 'dashboard.view_finance_kpis',

  // Orders
  ORDERS_VIEW_ALL: 'orders.view_all',
  ORDERS_VIEW_OWN: 'orders.view_own',
  ORDERS_CREATE: 'orders.create',
  ORDERS_EDIT: 'orders.edit',
  ORDERS_DELETE: 'orders.delete',
  ORDERS_CHANGE_STATUS: 'orders.change_status',
  ORDERS_OVERRIDE_PRICE: 'orders.override_price',
  ORDERS_VIEW_FINANCIALS: 'orders.view_financials',
  ORDERS_UPLOAD_FILES: 'orders.upload_files',
  ORDERS_COMMENT: 'orders.comment',

  // Catalog & Pricing & Formulas
  CATALOG_VIEW: 'catalog.view',
  CATALOG_MANAGE: 'catalog.manage',
  PRICING_MANAGE: 'pricing.manage',
  FORMULAS_VIEW: 'formulas.view',
  FORMULAS_MANAGE: 'formulas.manage',

  // Doctors / Clients
  DOCTORS_VIEW: 'doctors.view',
  DOCTORS_MANAGE: 'doctors.manage',
  DOCTORS_VIEW_DEBT: 'doctors.view_debt',

  // Employees & Salaries
  EMPLOYEES_VIEW: 'employees.view',
  EMPLOYEES_MANAGE: 'employees.manage',
  SALARIES_VIEW_ALL: 'salaries.view_all',
  SALARIES_VIEW_OWN: 'salaries.view_own',
  SALARIES_MANAGE: 'salaries.manage',
  SALARIES_PAYOUT: 'salaries.payout',

  // Finance & Accounting
  FINANCE_VIEW: 'finance.view',
  FINANCE_RECEIVE_PAYMENT: 'finance.receive_payment',
  FINANCE_MANAGE_EXPENSES: 'finance.manage_expenses',
  FINANCE_VIEW_REPORTS: 'finance.view_reports',
  FINANCE_EXPORT: 'finance.export',

  // Inventory / Warehouse
  INVENTORY_VIEW: 'inventory.view',
  INVENTORY_MANAGE: 'inventory.manage',
  INVENTORY_MOVEMENTS: 'inventory.movements',

  // Documents & Print
  DOCUMENTS_PRINT: 'documents.print',
  DOCUMENTS_MANAGE_TEMPLATES: 'documents.manage_templates',

  // Settings, Roles, Backups, Audit
  SETTINGS_VIEW: 'settings.view',
  SETTINGS_MANAGE_LAB: 'settings.manage_lab',
  SETTINGS_MANAGE_ORDERS: 'settings.manage_orders',
  SETTINGS_MANAGE_ROLES: 'settings.manage_roles',
  SETTINGS_MANAGE_NOTIFICATIONS: 'settings.manage_notifications',
  BACKUPS_MANAGE: 'backups.manage',
  AUDIT_VIEW: 'audit.view',
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: PermissionCode[] = Object.values(PERMISSIONS);

export const PERMISSION_GROUPS: Array<{
  key: string;
  permissions: PermissionCode[];
}> = [
  {
    key: 'dashboard',
    permissions: [PERMISSIONS.DASHBOARD_VIEW, PERMISSIONS.DASHBOARD_VIEW_FINANCE_KPIS],
  },
  {
    key: 'orders',
    permissions: [
      PERMISSIONS.ORDERS_VIEW_ALL,
      PERMISSIONS.ORDERS_VIEW_OWN,
      PERMISSIONS.ORDERS_CREATE,
      PERMISSIONS.ORDERS_EDIT,
      PERMISSIONS.ORDERS_DELETE,
      PERMISSIONS.ORDERS_CHANGE_STATUS,
      PERMISSIONS.ORDERS_OVERRIDE_PRICE,
      PERMISSIONS.ORDERS_VIEW_FINANCIALS,
      PERMISSIONS.ORDERS_UPLOAD_FILES,
      PERMISSIONS.ORDERS_COMMENT,
    ],
  },
  {
    key: 'catalog',
    permissions: [
      PERMISSIONS.CATALOG_VIEW,
      PERMISSIONS.CATALOG_MANAGE,
      PERMISSIONS.PRICING_MANAGE,
      PERMISSIONS.FORMULAS_VIEW,
      PERMISSIONS.FORMULAS_MANAGE,
    ],
  },
  {
    key: 'doctors',
    permissions: [
      PERMISSIONS.DOCTORS_VIEW,
      PERMISSIONS.DOCTORS_MANAGE,
      PERMISSIONS.DOCTORS_VIEW_DEBT,
    ],
  },
  {
    key: 'employees',
    permissions: [
      PERMISSIONS.EMPLOYEES_VIEW,
      PERMISSIONS.EMPLOYEES_MANAGE,
      PERMISSIONS.SALARIES_VIEW_ALL,
      PERMISSIONS.SALARIES_VIEW_OWN,
      PERMISSIONS.SALARIES_MANAGE,
      PERMISSIONS.SALARIES_PAYOUT,
    ],
  },
  {
    key: 'finance',
    permissions: [
      PERMISSIONS.FINANCE_VIEW,
      PERMISSIONS.FINANCE_RECEIVE_PAYMENT,
      PERMISSIONS.FINANCE_MANAGE_EXPENSES,
      PERMISSIONS.FINANCE_VIEW_REPORTS,
      PERMISSIONS.FINANCE_EXPORT,
    ],
  },
  {
    key: 'inventory',
    permissions: [
      PERMISSIONS.INVENTORY_VIEW,
      PERMISSIONS.INVENTORY_MANAGE,
      PERMISSIONS.INVENTORY_MOVEMENTS,
    ],
  },
  {
    key: 'documents',
    permissions: [PERMISSIONS.DOCUMENTS_PRINT, PERMISSIONS.DOCUMENTS_MANAGE_TEMPLATES],
  },
  {
    key: 'settings',
    permissions: [
      PERMISSIONS.SETTINGS_VIEW,
      PERMISSIONS.SETTINGS_MANAGE_LAB,
      PERMISSIONS.SETTINGS_MANAGE_ORDERS,
      PERMISSIONS.SETTINGS_MANAGE_ROLES,
      PERMISSIONS.SETTINGS_MANAGE_NOTIFICATIONS,
      PERMISSIONS.BACKUPS_MANAGE,
      PERMISSIONS.AUDIT_VIEW,
    ],
  },
];

export type SystemRoleCode = 'OWNER' | 'ADMIN' | 'TECHNICIAN' | 'DOCTOR';

export const DEFAULT_ROLE_PERMISSIONS: Record<SystemRoleCode, PermissionCode[]> = {
  OWNER: [...ALL_PERMISSIONS],
  ADMIN: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.DASHBOARD_VIEW_FINANCE_KPIS,
    PERMISSIONS.ORDERS_VIEW_ALL,
    PERMISSIONS.ORDERS_CREATE,
    PERMISSIONS.ORDERS_EDIT,
    PERMISSIONS.ORDERS_CHANGE_STATUS,
    PERMISSIONS.ORDERS_OVERRIDE_PRICE,
    PERMISSIONS.ORDERS_VIEW_FINANCIALS,
    PERMISSIONS.ORDERS_UPLOAD_FILES,
    PERMISSIONS.ORDERS_COMMENT,
    PERMISSIONS.CATALOG_VIEW,
    PERMISSIONS.CATALOG_MANAGE,
    PERMISSIONS.PRICING_MANAGE,
    PERMISSIONS.FORMULAS_VIEW,
    PERMISSIONS.DOCTORS_VIEW,
    PERMISSIONS.DOCTORS_MANAGE,
    PERMISSIONS.DOCTORS_VIEW_DEBT,
    PERMISSIONS.EMPLOYEES_VIEW,
    PERMISSIONS.EMPLOYEES_MANAGE,
    PERMISSIONS.SALARIES_VIEW_ALL,
    PERMISSIONS.SALARIES_MANAGE,
    PERMISSIONS.FINANCE_VIEW,
    PERMISSIONS.FINANCE_RECEIVE_PAYMENT,
    PERMISSIONS.FINANCE_MANAGE_EXPENSES,
    PERMISSIONS.FINANCE_VIEW_REPORTS,
    PERMISSIONS.FINANCE_EXPORT,
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.INVENTORY_MANAGE,
    PERMISSIONS.INVENTORY_MOVEMENTS,
    PERMISSIONS.DOCUMENTS_PRINT,
    PERMISSIONS.SETTINGS_VIEW,
    PERMISSIONS.SETTINGS_MANAGE_ORDERS,
  ],
  TECHNICIAN: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.ORDERS_VIEW_OWN,
    PERMISSIONS.ORDERS_CHANGE_STATUS,
    PERMISSIONS.ORDERS_UPLOAD_FILES,
    PERMISSIONS.ORDERS_COMMENT,
    PERMISSIONS.CATALOG_VIEW,
    PERMISSIONS.SALARIES_VIEW_OWN,
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.DOCUMENTS_PRINT,
  ],
  DOCTOR: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.ORDERS_VIEW_OWN,
    PERMISSIONS.ORDERS_CREATE,
    PERMISSIONS.ORDERS_UPLOAD_FILES,
    PERMISSIONS.ORDERS_COMMENT,
    PERMISSIONS.CATALOG_VIEW,
    PERMISSIONS.DOCTORS_VIEW_DEBT,
    PERMISSIONS.DOCUMENTS_PRINT,
  ],
};

export interface PermissionOverrideMap {
  grant?: string[];
  revoke?: string[];
}

export function resolvePermissions(
  rolePermissions: string[],
  overrides?: PermissionOverrideMap | null,
): Set<string> {
  const set = new Set<string>(rolePermissions);
  if (overrides?.grant) {
    for (const p of overrides.grant) set.add(p);
  }
  if (overrides?.revoke) {
    for (const p of overrides.revoke) set.delete(p);
  }
  return set;
}

export function hasPermission(
  effectivePermissions: Set<string> | string[],
  required: PermissionCode | string,
): boolean {
  if (effectivePermissions instanceof Set) {
    return effectivePermissions.has(required);
  }
  return effectivePermissions.includes(required);
}
