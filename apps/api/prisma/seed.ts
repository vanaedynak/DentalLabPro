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
  console.log('Seeding D.A. Lab database...');

  const existingLab = await prisma.laboratory.findUnique({
    where: { slug: 'dentallab-kyiv' },
  });

  if (existingLab) {
    if (existingLab.name.includes('DentalLab')) {
      await prisma.laboratory.update({
        where: { id: existingLab.id },
        data: { name: 'D.A. Lab — Цифрова Лабораторія' },
      });
    }
    console.log('Seed data already exists for dentallab-kyiv. Skipping.');
    return;
  }

  // 1. Create primary Laboratory
  const labId = newId();
  await prisma.laboratory.create({
    data: {
      id: labId,
      name: 'D.A. Lab — Цифрова Лабораторія',
      slug: 'dentallab-kyiv',
      address: 'м. Київ, вул. Велика Васильківська, 72, оф. 405',
      phone: '+380 (67) 450-22-10',
      email: 'lab@dentallabpro.ua',
      defaultCurrency: 'UAH',
      timezone: 'Europe/Kyiv',
      requisitesJson: {
        legalName: 'ФОП Коваленко Олександр Ігорович',
        edrpou: '3184509214',
        iban: 'UA423052990000026004016214891',
        bank: 'АТ КБ «ПриватБанк»',
      },
      settingsJson: {
        ...DEFAULT_LAB_SETTINGS,
        nextOrderSequence: 13,
      } as any,
    },
  });

  // 2. Create Roles
  const ownerRoleId = newId();
  const adminRoleId = newId();
  const techRoleId = newId();
  const doctorRoleId = newId();

  await prisma.role.createMany({
    data: [
      {
        id: ownerRoleId,
        laboratoryId: labId,
        code: 'OWNER',
        name: 'Власник',
        description: 'Повний доступ до всіх розділів, фінансів, налаштувань та резервних копій',
        isSystem: true,
        permissionsJson: DEFAULT_ROLE_PERMISSIONS.OWNER,
      },
      {
        id: adminRoleId,
        laboratoryId: labId,
        code: 'ADMIN',
        name: 'Адміністратор',
        description: 'Управління нарядами, лікарями, прайсом та співробітниками',
        isSystem: true,
        permissionsJson: DEFAULT_ROLE_PERMISSIONS.ADMIN,
      },
      {
        id: techRoleId,
        laboratoryId: labId,
        code: 'TECHNICIAN',
        name: 'Зубний технік',
        description: 'Робота з призначеними нарядами, зміна статусів, фото та власна зарплата',
        isSystem: true,
        permissionsJson: DEFAULT_ROLE_PERMISSIONS.TECHNICIAN,
      },
      {
        id: doctorRoleId,
        laboratoryId: labId,
        code: 'DOCTOR',
        name: 'Лікар',
        description: 'Створення нарядів, перегляд власних замовлень та заборгованості',
        isSystem: true,
        permissionsJson: DEFAULT_ROLE_PERMISSIONS.DOCTOR,
      },
    ],
  });

  // 3. Create Users & Memberships
  const usersSpec = [
    {
      id: newId(),
      memberId: newId(),
      login: 'owner',
      email: 'owner@dentallabpro.ua',
      password: 'Owner123!',
      fullName: 'Олександр Коваленко',
      phone: '+380674502210',
      roleId: ownerRoleId,
      position: 'Керівник лабораторії',
      salaryConfig: { mode: 'fixed', percent: 0, fixedMonthly: 0 },
    },
    {
      id: newId(),
      memberId: newId(),
      login: 'admin',
      email: 'admin@dentallabpro.ua',
      password: 'Admin123!',
      fullName: 'Ірина Мельник',
      phone: '+380674502211',
      roleId: adminRoleId,
      position: 'Адміністратор-координатор',
      salaryConfig: { mode: 'fixed', percent: 0, fixedMonthly: 24000 },
    },
    {
      id: newId(),
      memberId: newId(),
      login: 'tech1',
      email: 'bondarenko@dentallabpro.ua',
      password: 'Tech123!',
      fullName: 'Максим Бондаренко',
      phone: '+380674502212',
      roleId: techRoleId,
      position: 'Старший кераміст (МК / E.max)',
      salaryConfig: { mode: 'piecework', percent: 35, fixedMonthly: 0 },
    },
    {
      id: newId(),
      memberId: newId(),
      login: 'tech2',
      email: 'shevchenko@dentallabpro.ua',
      password: 'Tech123!',
      fullName: 'Андрій Шевченко',
      phone: '+380674502213',
      roleId: techRoleId,
      position: 'CAD/CAM технік (Цирконій / Імпланти)',
      salaryConfig: { mode: 'piecework', percent: 32, fixedMonthly: 0 },
    },
    {
      id: newId(),
      memberId: newId(),
      login: 'tech3',
      email: 'kravchuk@dentallabpro.ua',
      password: 'Tech123!',
      fullName: 'Дмитро Кравчук',
      phone: '+380674502214',
      roleId: techRoleId,
      position: 'Технік-протезист (Знімне протезування)',
      salaryConfig: { mode: 'piecework', percent: 35, fixedMonthly: 0 },
    },
    {
      id: newId(),
      memberId: newId(),
      login: 'doctor1',
      email: 'tkachenko@smileclinic.ua',
      password: 'Doctor123!',
      fullName: 'Д-р Олена Ткаченко',
      phone: '+380501234501',
      roleId: doctorRoleId,
      position: 'Лікар-ортопед (Портал)',
      salaryConfig: { mode: 'fixed', percent: 0, fixedMonthly: 0 },
    },
  ];

  for (const u of usersSpec) {
    await prisma.user.create({
      data: {
        id: u.id,
        login: u.login,
        email: u.email,
        passwordHash: hashPassword(u.password),
        fullName: u.fullName,
        phone: u.phone,
        language: 'uk',
      },
    });
    await prisma.laboratoryMember.create({
      data: {
        id: u.memberId,
        laboratoryId: labId,
        userId: u.id,
        roleId: u.roleId,
        position: u.position,
        salaryConfigJson: u.salaryConfig,
      },
    });
    await prisma.userPreference.create({
      data: {
        id: newId(),
        userId: u.id,
        laboratoryId: labId,
        preferencesJson: DEFAULT_USER_PREFERENCES as any,
      },
    });
  }

  const ownerUser = usersSpec[0];
  const tech1 = usersSpec[2];
  const tech2 = usersSpec[3];
  const tech3 = usersSpec[4];
  const doctorPortalUser = usersSpec[5];

  // 4. Create 17 Initial Work Categories + 34 Realistic Dental Works
  const catalogSpec: Array<{
    name: string;
    color: string;
    works: Array<{
      code: string;
      name: string;
      unit: string;
      doctorPrice: number;
      techPay: number;
      materialCost: number;
      hours: number;
    }>;
  }> = [
    {
      name: 'Металокераміка (МК)',
      color: '#0D9488',
      works: [
        { code: 'MK-01', name: 'Металокерамічна коронка стандарт', unit: 'tooth', doctorPrice: 1000, techPay: 350, materialCost: 150, hours: 3 },
        { code: 'MK-02', name: 'Металокерамічна коронка з плечовою масою', unit: 'tooth', doctorPrice: 1350, techPay: 450, materialCost: 190, hours: 4 },
        { code: 'MK-03', name: 'Металокераміка на імпланті (гвинтова фіксація)', unit: 'tooth', doctorPrice: 2400, techPay: 700, materialCost: 420, hours: 5 },
      ],
    },
    {
      name: 'Діоксид цирконію',
      color: '#2563EB',
      works: [
        { code: 'ZR-01', name: 'Коронка з діоксиду цирконію Multi-Layer (повна анатомія)', unit: 'tooth', doctorPrice: 2200, techPay: 500, materialCost: 340, hours: 3.5 },
        { code: 'ZR-02', name: 'Цирконієва коронка з пошаровим нанесенням кераміки', unit: 'tooth', doctorPrice: 2800, techPay: 750, materialCost: 410, hours: 5 },
        { code: 'ZR-03', name: 'Цирконієва коронка на титановій основі (імплант)', unit: 'tooth', doctorPrice: 3400, techPay: 850, materialCost: 650, hours: 5.5 },
      ],
    },
    {
      name: 'E.max',
      color: '#7C3AED',
      works: [
        { code: 'EM-01', name: 'Коронка E.max Press (пресована кераміка)', unit: 'tooth', doctorPrice: 2900, techPay: 750, materialCost: 460, hours: 4.5 },
        { code: 'EM-02', name: 'Коронка E.max з індивідуальним нашаруванням Cut-Back', unit: 'tooth', doctorPrice: 3500, techPay: 950, materialCost: 520, hours: 6 },
      ],
    },
    {
      name: 'Вініри та фасетки',
      color: '#DB2777',
      works: [
        { code: 'VN-01', name: 'Керамічний вінір E.max естетичний', unit: 'tooth', doctorPrice: 3600, techPay: 1000, materialCost: 480, hours: 5 },
        { code: 'VN-02', name: 'Фасетка керамічна на рефракторі', unit: 'tooth', doctorPrice: 4200, techPay: 1200, materialCost: 550, hours: 6.5 },
      ],
    },
    {
      name: 'Керамічні коронки',
      color: '#0891B2',
      works: [
        { code: 'CC-01', name: 'Суцільнокерамічна коронка CAD/CAM', unit: 'tooth', doctorPrice: 2700, techPay: 650, materialCost: 390, hours: 4 },
      ],
    },
    {
      name: 'Вкладки',
      color: '#EA580C',
      works: [
        { code: 'IN-01', name: 'Керамічна вкладка Inlay / Onlay / Overlay E.max', unit: 'tooth', doctorPrice: 2100, techPay: 550, materialCost: 320, hours: 3 },
        { code: 'IN-02', name: 'Композитна вкладка', unit: 'tooth', doctorPrice: 1200, techPay: 350, materialCost: 160, hours: 2 },
      ],
    },
    {
      name: 'Культі',
      color: '#64748B',
      works: [
        { code: 'KL-01', name: 'Культьова вкладка Co-Cr однокоренева', unit: 'tooth', doctorPrice: 650, techPay: 220, materialCost: 85, hours: 2 },
        { code: 'KL-02', name: 'Культьова вкладка розбірна багатокоренева', unit: 'tooth', doctorPrice: 900, techPay: 320, materialCost: 110, hours: 3 },
        { code: 'KL-03', name: 'Цирконієва культьова вкладка', unit: 'tooth', doctorPrice: 1500, techPay: 450, materialCost: 260, hours: 3 },
      ],
    },
    {
      name: 'Тимчасові коронки',
      color: '#D97706',
      works: [
        { code: 'TM-01', name: 'Тимчасова коронка PMMA фрезерована CAD/CAM', unit: 'tooth', doctorPrice: 550, techPay: 150, materialCost: 80, hours: 1.5 },
        { code: 'TM-02', name: 'Тимчасова пластмасова коронка лабораторна', unit: 'tooth', doctorPrice: 350, techPay: 120, materialCost: 45, hours: 1 },
      ],
    },
    {
      name: 'Знімні протези',
      color: '#059669',
      works: [
        { code: 'RM-01', name: 'Нейлоновий гнучкий протез (Deflex / Vertex)', unit: 'jaw', doctorPrice: 4800, techPay: 1600, materialCost: 750, hours: 8 },
        { code: 'RM-02', name: 'Ацеталовий знімний протез', unit: 'jaw', doctorPrice: 5200, techPay: 1750, materialCost: 820, hours: 9 },
      ],
    },
    {
      name: 'Бюгельні протези',
      color: '#4F46E5',
      works: [
        { code: 'BG-01', name: 'Бюгельний протез з опорно-утримуючими кламерами', unit: 'jaw', doctorPrice: 6200, techPay: 2200, materialCost: 980, hours: 12 },
        { code: 'BG-02', name: 'Бюгельний протез на атачменах Bredent', unit: 'jaw', doctorPrice: 8500, techPay: 2900, materialCost: 1650, hours: 14 },
      ],
    },
    {
      name: 'Повні знімні протези',
      color: '#16A34A',
      works: [
        { code: 'FP-01', name: 'Повний знімний акриловий протез Ivoclar', unit: 'jaw', doctorPrice: 3400, techPay: 1200, materialCost: 540, hours: 7 },
        { code: 'FP-02', name: 'Повний знімний протез з армуванням сіткою', unit: 'jaw', doctorPrice: 4100, techPay: 1450, materialCost: 680, hours: 8 },
      ],
    },
    {
      name: 'Часткові знімні протези',
      color: '#0D9488',
      works: [
        { code: 'PP-01', name: 'Частковий знімний акриловий протез (до 8 зубів)', unit: 'jaw', doctorPrice: 2800, techPay: 950, materialCost: 420, hours: 6 },
        { code: 'PP-02', name: 'Мікропротез «Метелик» (1–3 зуба)', unit: 'piece', doctorPrice: 1400, techPay: 500, materialCost: 190, hours: 3 },
      ],
    },
    {
      name: 'Індивідуальні ложки',
      color: '#0284C7',
      works: [
        { code: 'TR-01', name: 'Індивідуальна відбиткова ложка (фотополімер)', unit: 'jaw', doctorPrice: 450, techPay: 150, materialCost: 65, hours: 1 },
      ],
    },
    {
      name: 'Прикусні валики',
      color: '#9333EA',
      works: [
        { code: 'BV-01', name: 'Восковий базис з оклюзійним валиком', unit: 'jaw', doctorPrice: 350, techPay: 120, materialCost: 40, hours: 1 },
      ],
    },
    {
      name: 'Починки',
      color: '#DC2626',
      works: [
        { code: 'RP-01', name: 'Починка перелому базису протеза', unit: 'piece', doctorPrice: 600, techPay: 250, materialCost: 60, hours: 1.5 },
        { code: 'RP-02', name: 'Приварка 1 зуба або кламера до протеза', unit: 'tooth', doctorPrice: 550, techPay: 220, materialCost: 70, hours: 1.5 },
      ],
    },
    {
      name: 'Перебазування',
      color: '#E11D48',
      works: [
        { code: 'RL-01', name: 'Лабораторне перебазування знімного протеза', unit: 'jaw', doctorPrice: 1100, techPay: 400, materialCost: 150, hours: 2.5 },
      ],
    },
    {
      name: 'Інші роботи',
      color: '#475569',
      works: [
        { code: 'OT-01', name: 'Діагностичне моделювання Wax-Up (1 зуб)', unit: 'tooth', doctorPrice: 300, techPay: 120, materialCost: 30, hours: 0.5 },
        { code: 'OT-02', name: 'Захисна нічна капа (бруксизм)', unit: 'jaw', doctorPrice: 1300, techPay: 400, materialCost: 210, hours: 2 },
        { code: 'OT-03', name: '3D-друк робочої моделі (верхня/нижня)', unit: 'jaw', doctorPrice: 450, techPay: 100, materialCost: 120, hours: 1 },
      ],
    },
  ];

  const categoryIds: Record<string, string> = {};
  const workItemIds: Record<string, string> = {};

  for (let ci = 0; ci < catalogSpec.length; ci++) {
    const cat = catalogSpec[ci];
    const catId = newId();
    categoryIds[cat.name] = catId;
    await prisma.workCategory.create({
      data: {
        id: catId,
        laboratoryId: labId,
        name: cat.name,
        color: cat.color,
        sortOrder: ci,
      },
    });
    for (let wi = 0; wi < cat.works.length; wi++) {
      const w = cat.works[wi];
      const wId = newId();
      workItemIds[w.code] = wId;
      await prisma.workItem.create({
        data: {
          id: wId,
          laboratoryId: labId,
          categoryId: catId,
          code: w.code,
          name: w.name,
          unit: w.unit,
          doctorPrice: w.doctorPrice,
          technicianPay: w.techPay,
          materialCost: w.materialCost,
          estimatedHours: w.hours,
          defaultColor: cat.color,
          sortOrder: wi,
        },
      });
    }
  }

  // 5. Create Order Statuses
  const statusesSpec = [
    { code: 'NEW', name: 'Новий', color: '#6366F1', isInitial: true, isFinal: false, isCancelled: false, payroll: false },
    { code: 'ACCEPTED', name: 'Прийнятий', color: '#3B82F6', isInitial: false, isFinal: false, isCancelled: false, payroll: false },
    { code: 'IN_PROGRESS', name: 'В роботі', color: '#0D9488', isInitial: false, isFinal: false, isCancelled: false, payroll: false },
    { code: 'TRY_IN', name: 'На примірці', color: '#F59E0B', isInitial: false, isFinal: false, isCancelled: false, payroll: false },
    { code: 'REWORK', name: 'На доопрацюванні', color: '#EF4444', isInitial: false, isFinal: false, isCancelled: false, payroll: false },
    { code: 'READY', name: 'Готовий', color: '#10B981', isInitial: false, isFinal: false, isCancelled: false, payroll: true },
    { code: 'DELIVERED', name: 'Виданий', color: '#059669', isInitial: false, isFinal: true, isCancelled: false, payroll: true },
    { code: 'CANCELLED', name: 'Скасований', color: '#64748B', isInitial: false, isFinal: false, isCancelled: true, payroll: false },
  ];

  const statusIds: Record<string, string> = {};
  for (let i = 0; i < statusesSpec.length; i++) {
    const s = statusesSpec[i];
    const id = newId();
    statusIds[s.code] = id;
    await prisma.orderStatus.create({
      data: {
        id,
        laboratoryId: labId,
        code: s.code,
        name: s.name,
        color: s.color,
        sortOrder: i,
        isInitial: s.isInitial,
        isFinal: s.isFinal,
        isCancelled: s.isCancelled,
        triggersPayrollAccrual: s.payroll,
      },
    });
  }

  // 6. Create Calculation Rules (Formula Builder)
  await prisma.calculationRule.createMany({
    data: [
      {
        id: newId(),
        laboratoryId: labId,
        name: 'Терміновість +20% до вартості лікаря',
        description: 'Автоматична націнка 20% на весь наряд при виборі пріоритету «Терміновий»',
        scope: 'ORDER_DOCTOR_TOTAL',
        priority: 10,
        isActive: true,
        conditionsJson: { isUrgent: true },
        actionType: 'ADD_PERCENT',
        value: 20,
      },
      {
        id: newId(),
        laboratoryId: labId,
        name: 'Премія техніку за терміновість (+15%)',
        description: 'Доплата зубному техніку +15% за виконання термінового наряду',
        scope: 'ORDER_TECH_TOTAL',
        priority: 20,
        isActive: true,
        conditionsJson: { isUrgent: true },
        actionType: 'ADD_PERCENT',
        value: 15,
      },
      {
        id: newId(),
        laboratoryId: labId,
        name: 'Доплата за протяжний міст (від 4 одиниць)',
        description: 'Додатково +100 грн за одиницю техніку при роботі з конструкцією від 4 зубів',
        scope: 'ITEM_TECH_PAY',
        priority: 5,
        isActive: true,
        conditionsJson: { minQuantity: 4 },
        actionType: 'ADD_FIXED',
        value: 100,
      },
      {
        id: newId(),
        laboratoryId: labId,
        name: 'Бонус формулою за Естетику (вініри)',
        description: 'Приклад користувацької формули: поточна ставка + 5% від ціни лікаря',
        scope: 'ITEM_TECH_PAY',
        priority: 15,
        isActive: false,
        conditionsJson: { categoryId: categoryIds['Вініри та фасетки'] },
        actionType: 'EXPRESSION',
        value: 0,
        formulaExpression: 'tech_pay + round(doctor_price * 0.05)',
      },
    ],
  });

  // 7. Create Doctors / Clinics
  const doctorsSpec = [
    {
      id: newId(),
      userId: doctorPortalUser.id,
      fullName: 'Д-р Олена Ткаченко',
      clinicName: 'Smile Studio Kyiv',
      phone: '+380501234501',
      email: 'tkachenko@smileclinic.ua',
      address: 'м. Київ, вул. Антоновича, 44',
      discount: 0,
      notes: 'Постійний партнер, полюбляє фотопротокол та відтінки VITA 3D',
    },
    {
      id: newId(),
      userId: null,
      fullName: 'Д-р Сергій Поліщук',
      clinicName: 'Денталь Преміум',
      phone: '+380672345602',
      email: 'polishchuk@dentalpremium.ua',
      address: 'м. Київ, просп. Берестейський, 28',
      discount: 5,
      notes: 'VIP-клініка, індивідуальна знижка 5% на базовий прайс',
    },
    {
      id: newId(),
      userId: null,
      fullName: 'Д-р Наталія Савченко',
      clinicName: 'ArtDent Clinic',
      phone: '+380933456703',
      email: 'savchenko@artdent.ua',
      address: 'м. Київ, вул. Саксаганського, 91',
      discount: 0,
      notes: 'Спеціалізація: естетичні вініри та тотальне протезування E.max',
    },
    {
      id: newId(),
      userId: null,
      fullName: 'Д-р Віктор Лисенко',
      clinicName: 'МедСтом Центр',
      phone: '+380664567804',
      email: 'lysenko@medstom.ua',
      address: 'м. Бровари, бульв. Незалежності, 14',
      discount: 0,
      notes: 'Доставка кур’єром щовівторка та щоп’ятниці',
    },
    {
      id: newId(),
      userId: null,
      fullName: 'Д-р Марина Гончарова',
      clinicName: 'WhiteLine Dental',
      phone: '+380975678905',
      email: 'goncharova@whiteline.ua',
      address: 'м. Ірпінь, вул. Соборна, 118',
      discount: 0,
      notes: 'Переважно знімне протезування та МК',
    },
  ];

  for (const d of doctorsSpec) {
    await prisma.doctor.create({
      data: {
        id: d.id,
        laboratoryId: labId,
        userId: d.userId,
        fullName: d.fullName,
        clinicName: d.clinicName,
        phone: d.phone,
        email: d.email,
        address: d.address,
        defaultDiscountPct: d.discount,
        notes: d.notes,
      },
    });
  }

  // Individual Doctor Price Override example (Dr. Polishchuk custom price for Zirconia)
  await prisma.doctorPriceOverride.create({
    data: {
      id: newId(),
      laboratoryId: labId,
      doctorId: doctorsSpec[1].id,
      workItemId: workItemIds['ZR-01'],
      customPrice: 1950,
    },
  });

  // 8. Warehouse & Materials
  const matCatIds: Record<string, string> = {};
  for (const [idx, name] of ['Цирконій та CAD/CAM', 'Керамічні маси', 'Імплантологія', 'Акрил та полімери', 'Гіпс та віск'].entries()) {
    const id = newId();
    matCatIds[name] = id;
    await prisma.materialCategory.create({
      data: { id, laboratoryId: labId, name, sortOrder: idx },
    });
  }

  const materialsSpec = [
    { key: 'zirc_disc', cat: 'Цирконій та CAD/CAM', name: 'Диск цирконієвий Aidite 3D Pro Multilayer 98x16мм', mfg: 'Aidite', sku: 'AID-ZR-16', unit: 'disc', qty: 14, min: 5, price: 3200 },
    { key: 'emax_ingot', cat: 'Керамічні маси', name: 'Заготовка IPS e.max Press HT A2 (5 шт)', mfg: 'Ivoclar Vivadent', sku: 'IVO-EM-A2', unit: 'pcs', qty: 24, min: 10, price: 420 },
    { key: 'noritake', cat: 'Керамічні маси', name: 'Керамічна маса Noritake EX-3 Body A2 (50г)', mfg: 'Kuraray Noritake', sku: 'NOR-EX3-A2', unit: 'g', qty: 185, min: 60, price: 24 },
    { key: 'cocr', cat: 'Імплантологія', name: 'Сплав Co-Cr для металокераміки (гранули)', mfg: 'Bego Wirobond', sku: 'BEG-CC-1K', unit: 'g', qty: 620, min: 250, price: 6.5 },
    { key: 'tibase', cat: 'Імплантологія', name: 'Титанова основа Ti-Base (сумісна Straumann)', mfg: 'GeoMedi', sku: 'GEO-TB-ST', unit: 'pcs', qty: 7, min: 10, price: 540 },
    { key: 'acrylic', cat: 'Акрил та полімери', name: 'Акрилова пластмаса гарячої полімеризації Ivoclar', mfg: 'Ivoclar', sku: 'IVO-ACR-500', unit: 'g', qty: 940, min: 300, price: 4.2 },
    { key: 'pmma', cat: 'Цирконій та CAD/CAM', name: 'Диск PMMA A2 Multilayer 98x20мм', mfg: 'Huge Dental', sku: 'HUG-PMMA-20', unit: 'disc', qty: 4, min: 5, price: 980 },
    { key: 'gypsum', cat: 'Гіпс та віск', name: 'Супергіпс IV класу Fujirock EP (5 кг)', mfg: 'GC Corporation', sku: 'GC-FUJI-5K', unit: 'g', qty: 12500, min: 4000, price: 0.45 },
  ];

  const materialIds: Record<string, string> = {};
  for (const m of materialsSpec) {
    const id = newId();
    materialIds[m.key] = id;
    await prisma.material.create({
      data: {
        id,
        laboratoryId: labId,
        categoryId: matCatIds[m.cat],
        name: m.name,
        manufacturer: m.mfg,
        sku: m.sku,
        unit: m.unit,
        quantityOnHand: m.qty,
        minQuantity: m.min,
        purchasePrice: m.price,
      },
    });
    await prisma.materialMovement.create({
      data: {
        id: newId(),
        laboratoryId: labId,
        materialId: id,
        type: 'receipt',
        quantityDelta: m.qty,
        unitCost: m.price,
        totalCost: Number((m.qty * m.price).toFixed(2)),
        note: 'Початковий залишок складу',
        actorId: ownerUser.id,
      },
    });
  }

  // Link materials to work items (Recipes)
  await prisma.workItemMaterial.createMany({
    data: [
      { id: newId(), workItemId: workItemIds['MK-01'], materialId: materialIds['noritake'], quantityPerUnit: 2.5 },
      { id: newId(), workItemId: workItemIds['MK-01'], materialId: materialIds['cocr'], quantityPerUnit: 4 },
      { id: newId(), workItemId: workItemIds['ZR-01'], materialId: materialIds['zirc_disc'], quantityPerUnit: 0.08 },
      { id: newId(), workItemId: workItemIds['EM-01'], materialId: materialIds['emax_ingot'], quantityPerUnit: 1 },
      { id: newId(), workItemId: workItemIds['ZR-03'], materialId: materialIds['tibase'], quantityPerUnit: 1 },
      { id: newId(), workItemId: workItemIds['FP-01'], materialId: materialIds['acrylic'], quantityPerUnit: 45 },
    ],
  });

  // 9. Create Order Templates & Document Templates
  await prisma.orderTemplate.createMany({
    data: [
      {
        id: newId(),
        laboratoryId: labId,
        name: 'Фронтальна естетика (6 вінірів E.max)',
        description: 'Типовий кейс 13–23 з Wax-Up та 6 вінірами E.max',
        defaultPriority: 'normal',
        defaultDueDays: 7,
        itemsJson: [
          { workItemId: workItemIds['VN-01'], quantity: 6, toothCodes: ['13', '12', '11', '21', '22', '23'] },
          { workItemId: workItemIds['OT-01'], quantity: 6, toothCodes: ['13', '12', '11', '21', '22', '23'] },
        ],
        teethJson: ['13', '12', '11', '21', '22', '23'],
        notes: 'Узгодити форму по фотопротоколу перед глазуруванням',
      },
      {
        id: newId(),
        laboratoryId: labId,
        name: 'Міст металокераміка (3 одиниці)',
        description: 'Класичний міст 2 опори + 1 проміжний',
        defaultPriority: 'normal',
        defaultDueDays: 5,
        itemsJson: [
          { workItemId: workItemIds['MK-01'], quantity: 3, toothCodes: ['45', '46', '47'] },
        ],
        teethJson: ['45', '46', '47'],
      },
    ],
  });

  await prisma.documentTemplate.createMany({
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
          footerNote: 'Гарантія на ортопедичні конструкції — 12 місяців за умови дотримання протоколу фіксації.',
        },
      },
      {
        id: newId(),
        laboratoryId: labId,
        type: 'tech_payslip',
        name: 'Розрахунковий лист зубного техніка',
        isDefault: true,
        configJson: {
          showLogo: true,
          showOrderBreakdown: true,
          showBonusesDeductions: true,
          showPayoutHistory: true,
          showSignatures: true,
        },
      },
      {
        id: newId(),
        laboratoryId: labId,
        type: 'financial_report',
        name: 'Фінансовий звіт лабораторії (P&L + Каса)',
        isDefault: true,
        configJson: {
          showLogo: true,
          showAccrualVsCash: true,
          showDoctorDebts: true,
          showExpenseBreakdown: true,
          showSignatures: true,
        },
      },
    ],
  });

  // 10. Create 12 Realistic Orders across past 25 days + current week
  const now = new Date();
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86400000);
  const daysAhead = (n: number) => new Date(now.getTime() + n * 86400000);

  const ordersSeed = [
    {
      num: 'DL-2026-0001', doctorIdx: 0, tech: tech1, status: 'DELIVERED', priority: 'normal',
      patient: 'Петренко Іван Васильович', shade: 'A2', created: daysAgo(24), due: daysAgo(19), completed: daysAgo(19),
      items: [{ code: 'MK-01', qty: 3, teeth: ['14', '15', '16'], dp: 1000, tp: 350, mc: 150 }],
      teethStates: [{ code: '14', state: 'abutment' }, { code: '15', state: 'pontic', comment: 'Проміжна частина, промивна' }, { code: '16', state: 'abutment' }],
      paid: 3000, comment: 'Міст 14-16, хороший контактний пункт',
    },
    {
      num: 'DL-2026-0002', doctorIdx: 1, tech: tech2, status: 'DELIVERED', priority: 'normal',
      patient: 'Сидоренко Марія Олексіївна', shade: 'A1', created: daysAgo(20), due: daysAgo(14), completed: daysAgo(15),
      items: [{ code: 'ZR-01', qty: 4, teeth: ['12', '11', '21', '22'], dp: 1950, tp: 600, mc: 340 }],
      teethStates: [{ code: '12', state: 'present' }, { code: '11', state: 'present' }, { code: '21', state: 'present' }, { code: '22', state: 'present' }],
      paid: 7800, comment: 'Індивідуальний прайс д-ра Поліщука, прозорий ріжучий край',
    },
    {
      num: 'DL-2026-0003', doctorIdx: 2, tech: tech1, status: 'DELIVERED', priority: 'urgent',
      patient: 'Климчук Оксана Петрівна', shade: 'BL2', created: daysAgo(16), due: daysAgo(12), completed: daysAgo(12),
      items: [{ code: 'VN-01', qty: 6, teeth: ['13', '12', '11', '21', '22', '23'], dp: 3600, tp: 1000, mc: 480 }],
      teethStates: [
        { code: '13', state: 'present' }, { code: '12', state: 'present' }, { code: '11', state: 'present', comment: 'Закрити діастему 1мм' },
        { code: '21', state: 'present' }, { code: '22', state: 'present' }, { code: '23', state: 'present' },
      ],
      paid: 15000, comment: 'Часткова оплата, залишок клініка перерахує у п’ятницю',
    },
    {
      num: 'DL-2026-0004', doctorIdx: 3, tech: tech3, status: 'DELIVERED', priority: 'normal',
      patient: 'Гриценко Микола Степанович', shade: 'A3', created: daysAgo(14), due: daysAgo(8), completed: daysAgo(9),
      items: [
        { code: 'FP-01', qty: 1, teeth: ['17','16','15','14','13','12','11','21','22','23','24','25','26','27'], dp: 3400, tp: 1200, mc: 540 },
        { code: 'TR-01', qty: 1, teeth: [], dp: 450, tp: 150, mc: 65 },
      ],
      teethStates: [{ code: '18', state: 'missing' }, { code: '28', state: 'missing' }],
      paid: 3850, comment: 'Повний знімний на верхню щелепу',
    },
    {
      num: 'DL-2026-0005', doctorIdx: 0, tech: tech2, status: 'READY', priority: 'high',
      patient: 'Мороз Дмитро Андрійович', shade: 'A2', created: daysAgo(10), due: daysAgo(2), completed: daysAgo(1),
      items: [{ code: 'ZR-03', qty: 2, teeth: ['36', '37'], dp: 3400, tp: 850, mc: 650 }],
      teethStates: [{ code: '36', state: 'implant', comment: 'Straumann RC' }, { code: '37', state: 'implant' }],
      paid: 3000, comment: 'Готово до видачі, очікує кур’єра',
    },
    {
      num: 'DL-2026-0006', doctorIdx: 4, tech: tech3, status: 'IN_PROGRESS', priority: 'normal',
      patient: 'Захарченко Людмила Іванівна', shade: 'A3.5', created: daysAgo(8), due: daysAgo(1), completed: null,
      items: [{ code: 'BG-01', qty: 1, teeth: ['34', '35', '36', '37', '44', '45', '46', '47'], dp: 6200, tp: 2200, mc: 980 }],
      teethStates: [{ code: '33', state: 'abutment' }, { code: '43', state: 'abutment' }, { code: '36', state: 'missing' }, { code: '46', state: 'missing' }],
      paid: 2000, comment: 'ПРОСТРОЧЕНО — узгоджуємо лиття каркасу',
    },
    {
      num: 'DL-2026-0007', doctorIdx: 1, tech: tech1, status: 'TRY_IN', priority: 'high',
      patient: 'Романенко Тарас Вікторович', shade: 'B1', created: daysAgo(6), due: daysAhead(2), completed: null,
      items: [
        { code: 'EM-02', qty: 4, teeth: ['11', '12', '21', '22'], dp: 3500, tp: 1050, mc: 520 },
        { code: 'TM-01', qty: 4, teeth: ['11', '12', '21', '22'], dp: 550, tp: 150, mc: 80 },
      ],
      teethStates: [{ code: '11', state: 'present' }, { code: '12', state: 'present' }, { code: '21', state: 'present' }, { code: '22', state: 'present' }],
      paid: 5000, comment: 'Передано на примірку каркасів та форми',
    },
    {
      num: 'DL-2026-0008', doctorIdx: 2, tech: tech2, status: 'IN_PROGRESS', priority: 'urgent',
      patient: 'Ковальчук Анна Сергіївна', shade: 'A1', created: daysAgo(3), due: daysAhead(1), completed: null,
      items: [{ code: 'ZR-02', qty: 2, teeth: ['24', '25'], dp: 2800, tp: 750, mc: 410 }],
      teethStates: [{ code: '24', state: 'present' }, { code: '25', state: 'present' }],
      paid: 0, comment: 'ТЕРМІНОВО! Пацієнт вилітає у четвер',
    },
    {
      num: 'DL-2026-0009', doctorIdx: 0, tech: tech1, status: 'REWORK', priority: 'high',
      patient: 'Білоус Юрій Миколайович', shade: 'A2', created: daysAgo(7), due: daysAgo(1), completed: null,
      items: [{ code: 'MK-02', qty: 2, teeth: ['45', '46'], dp: 1350, tp: 450, mc: 190 }],
      teethStates: [{ code: '45', state: 'present', comment: 'Трохи завищений прикус, зняти 0.3мм' }, { code: '46', state: 'present' }],
      paid: 0, comment: 'Корекція оклюзії та повторне глазурування',
    },
    {
      num: 'DL-2026-0010', doctorIdx: 3, tech: tech2, status: 'ACCEPTED', priority: 'normal',
      patient: 'Левченко Віталій Олегович', shade: 'A2', created: daysAgo(1), due: daysAhead(5), completed: null,
      items: [
        { code: 'IN-01', qty: 2, teeth: ['16', '26'], dp: 2100, tp: 550, mc: 320 },
        { code: 'OT-03', qty: 1, teeth: [], dp: 450, tp: 100, mc: 120 },
      ],
      teethStates: [{ code: '16', state: 'present' }, { code: '26', state: 'present' }],
      paid: 0, comment: 'Цифровий скан 3Shape отримано',
    },
    {
      num: 'DL-2026-0011', doctorIdx: 4, tech: null, status: 'NEW', priority: 'normal',
      patient: 'Демченко Світлана Павлівна', shade: 'A3', created: now, due: daysAhead(6), completed: null,
      items: [{ code: 'MK-01', qty: 5, teeth: ['44', '45', '46', '47', '48'], dp: 1000, tp: 450, mc: 150 }],
      teethStates: [
        { code: '44', state: 'abutment' }, { code: '45', state: 'pontic' },
        { code: '46', state: 'pontic' }, { code: '47', state: 'abutment' }, { code: '48', state: 'present' },
      ],
      paid: 0, comment: 'Новий наряд — призначити техніка',
    },
    {
      num: 'DL-2026-0012', doctorIdx: 0, tech: tech3, status: 'NEW', priority: 'urgent',
      patient: 'Тимченко Богдан Ігорович', shade: 'A2', created: now, due: daysAhead(1), completed: null,
      items: [{ code: 'RP-01', qty: 1, teeth: [], dp: 600, tp: 250, mc: 60 }],
      teethStates: [],
      paid: 600, comment: 'Термінова починка перелому протеза за 24 год',
    },
  ];

  const periodKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  for (const o of ordersSeed) {
    const orderId = newId();
    const doctor = doctorsSpec[o.doctorIdx];

    let totalDoc = 0;
    let totalTech = 0;
    let totalMat = 0;
    for (const it of o.items) {
      totalDoc += it.dp * it.qty;
      totalTech += it.tp * it.qty;
      totalMat += it.mc * it.qty;
    }
    if (o.priority === 'urgent') {
      totalDoc = Math.round(totalDoc * 1.2 * 100) / 100;
      totalTech = Math.round(totalTech * 1.15 * 100) / 100;
    }
    const labProfit = Math.round((totalDoc - totalTech - totalMat) * 100) / 100;
    const payStatus =
      o.paid <= 0 ? 'unpaid' : o.paid >= totalDoc ? 'paid' : 'partial';

    const shouldAccruePayroll = (o.status === 'READY' || o.status === 'DELIVERED') && o.tech != null;

    await prisma.order.create({
      data: {
        id: orderId,
        laboratoryId: labId,
        orderNumber: o.num,
        doctorId: doctor.id,
        patientName: o.patient,
        toothShade: o.shade,
        technicianId: o.tech?.memberId ?? null,
        statusId: statusIds[o.status],
        priority: o.priority,
        createdAt: o.created,
        issuedDate: o.created,
        dueDate: o.due,
        completedAt: o.completed,
        deliveredAt: o.status === 'DELIVERED' ? o.completed : null,
        comment: o.comment,
        autoDoctorPrice: totalDoc,
        totalDoctorPrice: totalDoc,
        totalTechPay: totalTech,
        totalMaterialCost: totalMat,
        labProfit,
        paidAmount: o.paid,
        paymentStatus: payStatus,
        payrollAccrued: shouldAccruePayroll,
      },
    });

    for (const it of o.items) {
      const workItem = await prisma.workItem.findUnique({ where: { id: workItemIds[it.code] } });
      await prisma.orderItem.create({
        data: {
          id: newId(),
          orderId,
          workItemId: workItemIds[it.code],
          titleSnapshot: workItem?.name ?? it.code,
          unit: workItem?.unit ?? 'tooth',
          quantity: it.qty,
          toothCodesJson: it.teeth,
          unitDoctorPrice: it.dp,
          unitTechPay: it.tp,
          unitMaterialCost: it.mc,
          lineDoctorTotal: it.dp * it.qty,
          lineTechTotal: it.tp * it.qty,
          lineMaterialTotal: it.mc * it.qty,
          lineLabProfit: (it.dp - it.tp - it.mc) * it.qty,
          assignedTechnicianId: o.tech?.memberId ?? null,
        },
      });
    }

    for (const ts of o.teethStates) {
      await prisma.orderTooth.create({
        data: {
          id: newId(),
          orderId,
          toothCode: ts.code,
          dentition: 'permanent',
          state: ts.state,
          colorHex: ts.state === 'implant' ? '#2563EB' : ts.state === 'abutment' ? '#0D9488' : '#7C3AED',
          comment: (ts as any).comment ?? null,
        },
      });
    }

    await prisma.orderHistory.create({
      data: {
        id: newId(),
        orderId,
        actorId: ownerUser.id,
        action: 'ORDER_CREATED',
        changesJson: { orderNumber: o.num, status: o.status, totalDoctorPrice: totalDoc },
        createdAt: o.created,
      },
    });

    if (o.paid > 0) {
      await prisma.doctorPayment.create({
        data: {
          id: newId(),
          laboratoryId: labId,
          doctorId: doctor.id,
          orderId,
          amount: o.paid,
          currency: 'UAH',
          paymentMethod: o.paid >= 5000 ? 'bank_transfer' : 'cash',
          kind: o.paid < totalDoc ? 'prepayment' : 'payment',
          paidAt: o.completed ?? o.created,
          comment: `Оплата по наряду ${o.num}`,
          createdById: ownerUser.id,
        },
      });
    }

    if (shouldAccruePayroll && o.tech) {
      await prisma.salaryAccrual.create({
        data: {
          id: newId(),
          laboratoryId: labId,
          memberId: o.tech.memberId,
          orderId,
          kind: 'piecework',
          amount: totalTech,
          periodKey,
          description: `Нарахування за наряд ${o.num} (${o.patient})`,
          createdById: ownerUser.id,
          createdAt: o.completed ?? now,
        },
      });
    }
  }

  // 11. Lab Expenses & Technician Payouts
  await prisma.labExpense.createMany({
    data: [
      {
        id: newId(),
        laboratoryId: labId,
        category: 'rent',
        title: 'Оренда приміщення лабораторії (грудень)',
        amount: 18500,
        currency: 'UAH',
        paymentMethod: 'bank_transfer',
        expenseDate: daysAgo(18),
        supplier: 'БЦ «Олімпійський»',
        createdById: ownerUser.id,
      },
      {
        id: newId(),
        laboratoryId: labId,
        category: 'materials',
        title: 'Закупівля дисків Aidite Zr + кераміки Noritake',
        amount: 14200,
        currency: 'UAH',
        paymentMethod: 'bank_transfer',
        expenseDate: daysAgo(11),
        supplier: 'ТОВ «Дентал Імпорт Україна»',
        createdById: ownerUser.id,
      },
      {
        id: newId(),
        laboratoryId: labId,
        category: 'utilities',
        title: 'Електроенергія (фрезер, печі випалу)',
        amount: 4650,
        currency: 'UAH',
        paymentMethod: 'bank_transfer',
        expenseDate: daysAgo(7),
        supplier: 'YASNO',
        createdById: ownerUser.id,
      },
      {
        id: newId(),
        laboratoryId: labId,
        category: 'logistics',
        title: 'Кур’єрська доставка по клініках Києва',
        amount: 2400,
        currency: 'UAH',
        paymentMethod: 'cash',
        expenseDate: daysAgo(3),
        supplier: 'Нова Пошта / Кур’єр',
        createdById: ownerUser.id,
      },
    ],
  });

  // Technician Payouts (partial payout so technician payable balance is clearly visible!)
  await prisma.salaryPayout.createMany({
    data: [
      {
        id: newId(),
        laboratoryId: labId,
        memberId: tech1.memberId,
        amount: 5000,
        currency: 'UAH',
        kind: 'advance',
        paymentMethod: 'card',
        paidAt: daysAgo(5),
        comment: 'Аванс за першу половину місяця',
        createdById: ownerUser.id,
      },
      {
        id: newId(),
        laboratoryId: labId,
        memberId: tech2.memberId,
        amount: 2500,
        currency: 'UAH',
        kind: 'advance',
        paymentMethod: 'cash',
        paidAt: daysAgo(4),
        comment: 'Аванс CAD/CAM',
        createdById: ownerUser.id,
      },
    ],
  });

  // 12. Initial Notifications & Audit Log
  await prisma.notification.createMany({
    data: [
      {
        id: newId(),
        laboratoryId: labId,
        userId: ownerUser.id,
        eventType: 'overdue_order',
        title: 'Прострочений наряд DL-2026-0006',
        body: 'Пацієнт Захарченко Л.І. (Бюгельний протез) — термін виконання минув вчора.',
        entityType: 'order',
      },
      {
        id: newId(),
        laboratoryId: labId,
        userId: ownerUser.id,
        eventType: 'low_stock',
        title: 'Критичний залишок на складі',
        body: 'Титанова основа Ti-Base (7 шт при мінімумі 10 шт) та Диск PMMA A2 (4 шт).',
        entityType: 'material',
      },
      {
        id: newId(),
        laboratoryId: labId,
        userId: ownerUser.id,
        eventType: 'new_order',
        title: 'Новий терміновий наряд DL-2026-0012',
        body: 'Д-р Олена Ткаченко створила термінову починку (виконати за 24 год).',
        entityType: 'order',
      },
    ],
  });

  await prisma.auditLog.create({
    data: {
      id: newId(),
      laboratoryId: labId,
      actorId: ownerUser.id,
      module: 'system',
      action: 'INITIAL_SEED',
      entityType: 'laboratory',
      entityId: labId,
      afterJson: {
        laboratory: 'D.A. Lab — Цифрова Лабораторія',
        categories: 17,
        orders: 12,
      },
    },
  });

  console.log('✅ D.A. Lab seeded successfully!');
  console.log('   Owner login:  owner / Owner123!');
  console.log('   Admin login:  admin / Admin123!');
  console.log('   Tech login:   tech1 / Tech123!');
  console.log('   Doctor login: doctor1 / Doctor123!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
