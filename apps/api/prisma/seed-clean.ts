/**
 * Clean production seed: one laboratory, the system roles, the order statuses,
 * the default document templates and a single owner account. No sample doctors,
 * orders, works, materials or finance records.
 *
 * Usage (from apps/api):
 *   OWNER_LOGIN=... OWNER_PASSWORD=... [OWNER_NAME=...] [OWNER_EMAIL=...] [LAB_NAME=...] npx tsx prisma/seed-clean.ts
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import {
  DEFAULT_LAB_SETTINGS,
  DEFAULT_ROLE_PERMISSIONS,
  DEFAULT_USER_PREFERENCES,
} from '@dentallab/shared';
import { hashPassword, newId } from '../src/common/crypto';

const prisma = new PrismaClient();

async function main() {
  const login = (process.env.OWNER_LOGIN || '').trim();
  const password = process.env.OWNER_PASSWORD || '';
  const fullName = (process.env.OWNER_NAME || 'Власник лабораторії').trim();
  const labName = (process.env.LAB_NAME || 'D.A. Lab').trim();
  const email = (process.env.OWNER_EMAIL || `${login}@lab.local`).trim();

  if (!login || password.length < 8) {
    throw new Error('Set OWNER_LOGIN and OWNER_PASSWORD (at least 8 characters).');
  }

  if ((await prisma.laboratory.count()) > 0) {
    console.log('The database already has a laboratory. Nothing to do.');
    return;
  }

  await prisma.$transaction(async (db) => {
    const labId = newId();
    await db.laboratory.create({
      data: {
        id: labId,
        name: labName,
        slug: 'main-lab',
        defaultCurrency: 'UAH',
        timezone: 'Europe/Kyiv',
        requisitesJson: {},
        settingsJson: { ...DEFAULT_LAB_SETTINGS } as any,
      },
    });

    const roles = [
      { code: 'OWNER', name: 'Власник', description: 'Повний доступ до всіх розділів, фінансів, налаштувань та резервних копій' },
      { code: 'ADMIN', name: 'Адміністратор', description: 'Управління нарядами, лікарями, прайсом та співробітниками' },
      { code: 'TECHNICIAN', name: 'Зубний технік', description: 'Робота з призначеними нарядами, зміна статусів, фото та власна зарплата' },
      { code: 'DOCTOR', name: 'Лікар', description: 'Створення нарядів, перегляд власних замовлень та заборгованості' },
    ] as const;
    const roleIds: Record<string, string> = {};
    for (const r of roles) {
      roleIds[r.code] = newId();
      await db.role.create({
        data: {
          id: roleIds[r.code],
          laboratoryId: labId,
          code: r.code,
          name: r.name,
          description: r.description,
          isSystem: true,
          permissionsJson: DEFAULT_ROLE_PERMISSIONS[r.code],
        },
      });
    }

    const userId = newId();
    await db.user.create({
      data: { id: userId, login, email, passwordHash: hashPassword(password), fullName, language: 'uk' },
    });
    await db.laboratoryMember.create({
      data: {
        id: newId(),
        laboratoryId: labId,
        userId,
        roleId: roleIds.OWNER,
        position: 'Керівник лабораторії',
        salaryConfigJson: { mode: 'fixed', percent: 0, fixedMonthly: 0 },
      },
    });
    await db.userPreference.create({
      data: { id: newId(), userId, laboratoryId: labId, preferencesJson: DEFAULT_USER_PREFERENCES as any },
    });

    const statuses = [
      { code: 'IN_PROGRESS', name: 'В роботі', color: '#0D9488', isInitial: true, isFinal: false, payroll: false },
      { code: 'READY', name: 'Робота готова', color: '#10B981', isInitial: false, isFinal: true, payroll: true },
    ];
    for (const [i, s] of statuses.entries()) {
      await db.orderStatus.create({
        data: {
          id: newId(),
          laboratoryId: labId,
          code: s.code,
          name: s.name,
          color: s.color,
          sortOrder: i,
          isInitial: s.isInitial,
          isFinal: s.isFinal,
          isCancelled: false,
          triggersPayrollAccrual: s.payroll,
        },
      });
    }

    await db.documentTemplate.createMany({
      data: [
        {
          id: newId(),
          laboratoryId: labId,
          type: 'order_ticket',
          name: 'Стандартний бланк наряду (A4)',
          isDefault: true,
          configJson: {
            showLogo: true,
            showLabRequisites: true,
            showToothFormula: true,
            showPricesToDoctor: true,
            showTechPay: false,
            showBarcode: true,
            showSignatures: true,
          },
        },
        {
          id: newId(),
          laboratoryId: labId,
          type: 'tech_payslip',
          name: 'Розрахунковий лист зубного техніка',
          isDefault: true,
          configJson: { showLogo: true, showOrderBreakdown: true, showBonusesDeductions: true, showPayoutHistory: true, showSignatures: true },
        },
        {
          id: newId(),
          laboratoryId: labId,
          type: 'financial_report',
          name: 'Фінансовий звіт лабораторії (P&L + Каса)',
          isDefault: true,
          configJson: { showLogo: true, showAccrualVsCash: true, showDoctorDebts: true, showExpenseBreakdown: true, showSignatures: true },
        },
      ],
    });
  }, { timeout: 60000 });

  console.log(`Clean database ready. Laboratory "${labName}", owner login "${login}".`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
