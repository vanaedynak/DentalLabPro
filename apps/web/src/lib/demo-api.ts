import {
  ALL_PERMISSIONS,
  calculateOrderPricing,
  DEFAULT_LAB_SETTINGS,
  readOrderPatientName,
  isDentureWorkType,
  normalizeToothConnections,
  DEFAULT_ROLE_PERMISSIONS,
  DEFAULT_USER_PREFERENCES,
  evaluateSafeFormula,
  PERMISSION_GROUPS,
  PERMISSIONS,
  roundMoney,
} from '@dentallab/shared';

const DEMO_DB_KEY = 'da_lab_ghpages_db_v4';

const uid = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

function createInitialDb() {
  const now = Date.now();
  const dAgo = (n: number) => new Date(now - n * 86400000).toISOString();
  const dAhead = (n: number) => new Date(now + n * 86400000).toISOString();

  const labId = 'lab-kyiv-1';
  const roles = [
    { id: 'role-owner', code: 'OWNER', name: 'Власник', description: 'Повний доступ до всієї системи', isSystem: true, permissionsJson: DEFAULT_ROLE_PERMISSIONS.OWNER },
    { id: 'role-admin', code: 'ADMIN', name: 'Адміністратор', description: 'Управління нарядами, лікарями та прайсом', isSystem: true, permissionsJson: DEFAULT_ROLE_PERMISSIONS.ADMIN },
    { id: 'role-tech', code: 'TECHNICIAN', name: 'Зубний технік', description: 'Призначені наряди, статуси та власна зарплата', isSystem: true, permissionsJson: DEFAULT_ROLE_PERMISSIONS.TECHNICIAN },
    { id: 'role-doctor', code: 'DOCTOR', name: 'Лікар', description: 'Портал лікаря: створення нарядів та баланс', isSystem: true, permissionsJson: DEFAULT_ROLE_PERMISSIONS.DOCTOR },
  ];

  const employees = [
    { id: 'emp-owner', userId: 'usr-owner', roleId: 'role-owner', position: 'Керівник лабораторії', status: 'active', salaryConfig: { mode: 'fixed', percent: 0, fixedMonthly: 0 }, user: { id: 'usr-owner', login: 'owner', email: 'owner@dentallabpro.ua', fullName: 'Олександр Коваленко', phone: '+380674502210', language: 'uk', isActive: true } },
    { id: 'emp-admin', userId: 'usr-admin', roleId: 'role-admin', position: 'Адміністратор-координатор', status: 'active', salaryConfig: { mode: 'fixed', percent: 0, fixedMonthly: 24000 }, user: { id: 'usr-admin', login: 'admin', email: 'admin@dentallabpro.ua', fullName: 'Ірина Мельник', phone: '+380674502211', language: 'uk', isActive: true } },
    { id: 'emp-tech1', userId: 'usr-tech1', roleId: 'role-tech', position: 'Старший кераміст (МК / E.max)', status: 'active', salaryConfig: { mode: 'piecework', percent: 35, fixedMonthly: 0 }, user: { id: 'usr-tech1', login: 'tech1', email: 'bondarenko@dentallabpro.ua', fullName: 'Максим Бондаренко', phone: '+380674502212', language: 'uk', isActive: true } },
    { id: 'emp-tech2', userId: 'usr-tech2', roleId: 'role-tech', position: 'CAD/CAM технік (Цирконій / Імпланти)', status: 'active', salaryConfig: { mode: 'piecework', percent: 32, fixedMonthly: 0 }, user: { id: 'usr-tech2', login: 'tech2', email: 'shevchenko@dentallabpro.ua', fullName: 'Андрій Шевченко', phone: '+380674502213', language: 'uk', isActive: true } },
    { id: 'emp-tech3', userId: 'usr-tech3', roleId: 'role-tech', position: 'Технік-протезист (Знімні протези)', status: 'active', salaryConfig: { mode: 'piecework', percent: 35, fixedMonthly: 0 }, user: { id: 'usr-tech3', login: 'tech3', email: 'kravchuk@dentallabpro.ua', fullName: 'Дмитро Кравчук', phone: '+380674502214', language: 'uk', isActive: true } },
    { id: 'emp-doc1', userId: 'usr-doc1', roleId: 'role-doctor', position: 'Лікар-ортопед (Портал)', status: 'active', salaryConfig: { mode: 'fixed', percent: 0, fixedMonthly: 0 }, user: { id: 'usr-doc1', login: 'doctor1', email: 'tkachenko@smileclinic.ua', fullName: 'Д-р Олена Ткаченко', phone: '+380501234501', language: 'uk', isActive: true } },
  ];

  const doctors = [
    { id: 'doc-1', userId: 'usr-doc1', fullName: 'Д-р Олена Ткаченко', clinicName: 'Smile Studio Kyiv', phone: '+380501234501', email: 'tkachenko@smileclinic.ua', address: 'м. Київ, вул. Антоновича, 44', defaultDiscountPct: 0, creditLimit: null, notes: 'Постійний партнер, полюбляє фотопротокол', isActive: true, createdAt: dAgo(60) },
    { id: 'doc-2', userId: null, fullName: 'Д-р Сергій Поліщук', clinicName: 'Денталь Преміум', phone: '+380672345602', email: 'polishchuk@dentalpremium.ua', address: 'м. Київ, просп. Берестейський, 28', defaultDiscountPct: 5, creditLimit: 50000, notes: 'VIP-клініка, індивідуальна знижка 5%', isActive: true, createdAt: dAgo(55) },
    { id: 'doc-3', userId: null, fullName: 'Д-р Наталія Савченко', clinicName: 'ArtDent Clinic', phone: '+380933456703', email: 'savchenko@artdent.ua', address: 'м. Київ, вул. Саксаганського, 91', defaultDiscountPct: 0, creditLimit: null, notes: 'Естетичні вініри E.max', isActive: true, createdAt: dAgo(40) },
    { id: 'doc-4', userId: null, fullName: 'Д-р Віктор Лисенко', clinicName: 'МедСтом Центр', phone: '+380664567804', email: 'lysenko@medstom.ua', address: 'м. Бровари, бульв. Незалежності, 14', defaultDiscountPct: 0, creditLimit: null, notes: 'Доставка кур’єром вт/пт', isActive: true, createdAt: dAgo(35) },
    { id: 'doc-5', userId: null, fullName: 'Д-р Марина Гончарова', clinicName: 'WhiteLine Dental', phone: '+380975678905', email: 'goncharova@whiteline.ua', address: 'м. Ірпінь, вул. Соборна, 118', defaultDiscountPct: 0, creditLimit: null, notes: 'Знімне протезування та МК', isActive: true, createdAt: dAgo(30) },
  ];

  const categories = [
    { id: 'cat-mk', name: 'Металокераміка (МК)', color: '#0D9488', sortOrder: 0 },
    { id: 'cat-zr', name: 'Діоксид цирконію', color: '#2563EB', sortOrder: 1 },
    { id: 'cat-em', name: 'E.max', color: '#7C3AED', sortOrder: 2 },
    { id: 'cat-vn', name: 'Вініри та фасетки', color: '#DB2777', sortOrder: 3 },
    { id: 'cat-cc', name: 'Керамічні коронки', color: '#0891B2', sortOrder: 4 },
    { id: 'cat-in', name: 'Вкладки', color: '#EA580C', sortOrder: 5 },
    { id: 'cat-kl', name: 'Культі', color: '#64748B', sortOrder: 6 },
    { id: 'cat-tm', name: 'Тимчасові коронки', color: '#D97706', sortOrder: 7 },
    { id: 'cat-rm', name: 'Знімні протези', color: '#059669', sortOrder: 8 },
    { id: 'cat-bg', name: 'Бюгельні протези', color: '#4F46E5', sortOrder: 9 },
    { id: 'cat-fp', name: 'Повні знімні протези', color: '#16A34A', sortOrder: 10 },
    { id: 'cat-pp', name: 'Часткові знімні протези', color: '#0D9488', sortOrder: 11 },
    { id: 'cat-tr', name: 'Індивідуальні ложки', color: '#0284C7', sortOrder: 12 },
    { id: 'cat-bv', name: 'Прикусні валики', color: '#9333EA', sortOrder: 13 },
    { id: 'cat-rp', name: 'Починки', color: '#DC2626', sortOrder: 14 },
    { id: 'cat-rl', name: 'Перебазування', color: '#E11D48', sortOrder: 15 },
    { id: 'cat-ot', name: 'Інші роботи', color: '#475569', sortOrder: 16 },
  ];

  const works = [
    { id: 'w-mk1', categoryId: 'cat-mk', code: 'MK-01', name: 'Металокерамічна коронка стандарт', unit: 'tooth', doctorPrice: 1000, technicianPay: 350, materialCost: 150, estimatedHours: 3, defaultColor: '#0D9488', materialLinks: [] },
    { id: 'w-mk2', categoryId: 'cat-mk', code: 'MK-02', name: 'Металокерамічна коронка з плечовою масою', unit: 'tooth', doctorPrice: 1350, technicianPay: 450, materialCost: 190, estimatedHours: 4, defaultColor: '#0D9488', materialLinks: [] },
    { id: 'w-zr1', categoryId: 'cat-zr', code: 'ZR-01', name: 'Коронка з діоксиду цирконію Multi-Layer', unit: 'tooth', doctorPrice: 2200, technicianPay: 500, materialCost: 340, estimatedHours: 3.5, defaultColor: '#2563EB', materialLinks: [] },
    { id: 'w-zr2', categoryId: 'cat-zr', code: 'ZR-02', name: 'Цирконієва коронка з пошаровим нанесенням', unit: 'tooth', doctorPrice: 2800, technicianPay: 750, materialCost: 410, estimatedHours: 5, defaultColor: '#2563EB', materialLinks: [] },
    { id: 'w-zr3', categoryId: 'cat-zr', code: 'ZR-03', name: 'Цирконієва коронка на титановій основі (імплант)', unit: 'tooth', doctorPrice: 3400, technicianPay: 850, materialCost: 650, estimatedHours: 5.5, defaultColor: '#2563EB', materialLinks: [] },
    { id: 'w-em1', categoryId: 'cat-em', code: 'EM-01', name: 'Коронка E.max Press (пресована кераміка)', unit: 'tooth', doctorPrice: 2900, technicianPay: 750, materialCost: 460, estimatedHours: 4.5, defaultColor: '#7C3AED', materialLinks: [] },
    { id: 'w-em2', categoryId: 'cat-em', code: 'EM-02', name: 'Коронка E.max Cut-Back з індивідуальним нашаруванням', unit: 'tooth', doctorPrice: 3500, technicianPay: 950, materialCost: 520, estimatedHours: 6, defaultColor: '#7C3AED', materialLinks: [] },
    { id: 'w-vn1', categoryId: 'cat-vn', code: 'VN-01', name: 'Керамічний вінір E.max естетичний', unit: 'tooth', doctorPrice: 3600, technicianPay: 1000, materialCost: 480, estimatedHours: 5, defaultColor: '#DB2777', materialLinks: [] },
    { id: 'w-vn2', categoryId: 'cat-vn', code: 'VN-02', name: 'Фасетка керамічна на рефракторі', unit: 'tooth', doctorPrice: 4200, technicianPay: 1200, materialCost: 550, estimatedHours: 6.5, defaultColor: '#DB2777', materialLinks: [] },
    { id: 'w-cc1', categoryId: 'cat-cc', code: 'CC-01', name: 'Суцільнокерамічна коронка CAD/CAM', unit: 'tooth', doctorPrice: 2700, technicianPay: 650, materialCost: 390, estimatedHours: 4, defaultColor: '#0891B2', materialLinks: [] },
    { id: 'w-in1', categoryId: 'cat-in', code: 'IN-01', name: 'Керамічна вкладка Inlay/Onlay E.max', unit: 'tooth', doctorPrice: 2100, technicianPay: 550, materialCost: 320, estimatedHours: 3, defaultColor: '#EA580C', materialLinks: [] },
    { id: 'w-kl1', categoryId: 'cat-kl', code: 'KL-01', name: 'Культьова вкладка Co-Cr однокоренева', unit: 'tooth', doctorPrice: 650, technicianPay: 220, materialCost: 85, estimatedHours: 2, defaultColor: '#64748B', materialLinks: [] },
    { id: 'w-tm1', categoryId: 'cat-tm', code: 'TM-01', name: 'Тимчасова коронка PMMA фрезерована', unit: 'tooth', doctorPrice: 550, technicianPay: 150, materialCost: 80, estimatedHours: 1.5, defaultColor: '#D97706', materialLinks: [] },
    { id: 'w-rm1', categoryId: 'cat-rm', code: 'RM-01', name: 'Нейлоновий гнучкий протез (Deflex)', unit: 'jaw', doctorPrice: 4800, technicianPay: 1600, materialCost: 750, estimatedHours: 8, defaultColor: '#059669', materialLinks: [] },
    { id: 'w-bg1', categoryId: 'cat-bg', code: 'BG-01', name: 'Бюгельний протез з опорно-утримуючими кламерами', unit: 'jaw', doctorPrice: 6200, technicianPay: 2200, materialCost: 980, estimatedHours: 12, defaultColor: '#4F46E5', materialLinks: [] },
    { id: 'w-fp1', categoryId: 'cat-fp', code: 'FP-01', name: 'Повний знімний акриловий протез Ivoclar', unit: 'jaw', doctorPrice: 3400, technicianPay: 1200, materialCost: 540, estimatedHours: 7, defaultColor: '#16A34A', materialLinks: [] },
    { id: 'w-pp1', categoryId: 'cat-pp', code: 'PP-01', name: 'Частковий знімний акриловий протез', unit: 'jaw', doctorPrice: 2800, technicianPay: 950, materialCost: 420, estimatedHours: 6, defaultColor: '#0D9488', materialLinks: [] },
    { id: 'w-tr1', categoryId: 'cat-tr', code: 'TR-01', name: 'Індивідуальна відбиткова ложка', unit: 'jaw', doctorPrice: 450, technicianPay: 150, materialCost: 65, estimatedHours: 1, defaultColor: '#0284C7', materialLinks: [] },
    { id: 'w-bv1', categoryId: 'cat-bv', code: 'BV-01', name: 'Восковий базис з оклюзійним валиком', unit: 'jaw', doctorPrice: 350, technicianPay: 120, materialCost: 40, estimatedHours: 1, defaultColor: '#9333EA', materialLinks: [] },
    { id: 'w-rp1', categoryId: 'cat-rp', code: 'RP-01', name: 'Починка перелому базису протеза', unit: 'piece', doctorPrice: 600, technicianPay: 250, materialCost: 60, estimatedHours: 1.5, defaultColor: '#DC2626', materialLinks: [] },
    { id: 'w-rl1', categoryId: 'cat-rl', code: 'RL-01', name: 'Лабораторне перебазування протеза', unit: 'jaw', doctorPrice: 1100, technicianPay: 400, materialCost: 150, estimatedHours: 2.5, defaultColor: '#E11D48', materialLinks: [] },
    { id: 'w-ot1', categoryId: 'cat-ot', code: 'OT-01', name: 'Діагностичне моделювання Wax-Up (1 зуб)', unit: 'tooth', doctorPrice: 300, technicianPay: 120, materialCost: 30, estimatedHours: 0.5, defaultColor: '#475569', materialLinks: [] },
    { id: 'w-ot2', categoryId: 'cat-ot', code: 'OT-02', name: 'Захисна нічна капа (бруксизм)', unit: 'jaw', doctorPrice: 1300, technicianPay: 400, materialCost: 210, estimatedHours: 2, defaultColor: '#475569', materialLinks: [] },
  ];

  const statuses = [
    { id: 'st-prog', code: 'IN_PROGRESS', name: 'В роботі', color: '#0D9488', sortOrder: 0, isInitial: true, isFinal: false, isCancelled: false, triggersPayrollAccrual: false },
    { id: 'st-rdy', code: 'READY', name: 'Робота готова', color: '#10B981', sortOrder: 1, isInitial: false, isFinal: true, isCancelled: false, triggersPayrollAccrual: true },
  ];

  const rules = [
    { id: 'r-1', name: 'Терміновість +20% до вартості лікаря', description: 'Автоматична націнка 20% на термінові наряди', scope: 'ORDER_DOCTOR_TOTAL', priority: 10, isActive: true, conditions: { isUrgent: true }, actionType: 'ADD_PERCENT', value: 20, formulaExpression: null },
    { id: 'r-2', name: 'Премія техніку за терміновість (+15%)', description: 'Доплата зубному техніку +15% за терміновість', scope: 'ORDER_TECH_TOTAL', priority: 20, isActive: true, conditions: { isUrgent: true }, actionType: 'ADD_PERCENT', value: 15, formulaExpression: null },
    { id: 'r-3', name: 'Доплата за протяжний міст (від 4 одиниць)', description: '+100 грн/од. техніку при конструкції від 4 зубів', scope: 'ITEM_TECH_PAY', priority: 5, isActive: true, conditions: { minQuantity: 4 }, actionType: 'ADD_FIXED', value: 100, formulaExpression: null },
    { id: 'r-4', name: 'Бонус формулою за Естетику (вініри)', description: 'Приклад власної формули: tech_pay + round(doctor_price * 0.05)', scope: 'ITEM_TECH_PAY', priority: 15, isActive: false, conditions: { categoryId: 'cat-vn' }, actionType: 'EXPRESSION', value: 0, formulaExpression: 'tech_pay + round(doctor_price * 0.05)' },
  ];

  const orders = [
    {
      id: 'ord-1',
      orderNumber: 'DA-2026-0001',
      doctorId: 'doc-1',
      patientName: 'Петренко Іван Васильович',
      toothShade: 'A2',
      technicianId: 'emp-tech1',
      statusId: 'st-prog',
      priority: 'normal',
      createdAt: dAgo(3),
      dueDate: dAhead(4),
      completedAt: null,
      comment: 'Два незалежні мости на верхній щелепі + вінір на 11 зуб',
      currency: 'UAH',
      totalDoctorPrice: 0,
      totalTechPay: 0,
      totalMaterialCost: 0,
      labProfit: 0,
      paidAmount: 0,
      paymentStatus: 'unpaid',
      payrollAccrued: false,
      version: 1,
      teeth: [
        { toothCode: '14', dentition: 'permanent', state: 'abutment', colorHex: '#16A34A' },
        { toothCode: '15', dentition: 'permanent', state: 'pontic', colorHex: '#16A34A' },
        { toothCode: '16', dentition: 'permanent', state: 'abutment', colorHex: '#16A34A' },
        { toothCode: '24', dentition: 'permanent', state: 'abutment', colorHex: '#2563EB' },
        { toothCode: '25', dentition: 'permanent', state: 'pontic', colorHex: '#2563EB' },
        { toothCode: '26', dentition: 'permanent', state: 'abutment', colorHex: '#2563EB' },
        { toothCode: '11', dentition: 'permanent', state: 'present', colorHex: '#DB2777' },
      ],
      items: [
        {
          id: 'oi-1a',
          workItemId: null,
          titleSnapshot: 'Міст №1 (МК)',
          unit: 'tooth',
          quantity: 3,
          toothCodes: ['14', '15', '16'],
          unitDoctorPrice: 0,
          unitTechPay: 400,
          unitMaterialCost: 0,
          lineDoctorTotal: 0,
          lineTechTotal: 400,
          manualTechPay: 400,
          lineMaterialTotal: 0,
          lineLabProfit: 0,
          assignedTechnicianId: 'emp-tech1',
          metadata: {
            groupId: 'bridge-demo-1',
            groupName: 'Міст №1 (МК)',
            constructionType: 'bridge',
            constructionTypeName: 'Мостоподібна конструкція',
            bridgeNumber: 1,
            color: '#16A34A',
            manualTechPay: 400,
            teeth: [
              { toothCode: '14', workTypeId: 'mk', workTypeName: 'Металокераміка', shortLabel: 'МК', role: 'abutment', roleName: 'Опорний зуб', color: '#16A34A' },
              { toothCode: '15', workTypeId: 'mk', workTypeName: 'Металокераміка', shortLabel: 'МК', role: 'pontic', roleName: 'Проміжний зуб (понтик)', color: '#16A34A' },
              { toothCode: '16', workTypeId: 'mk', workTypeName: 'Металокераміка', shortLabel: 'МК', role: 'abutment', roleName: 'Опорний зуб', color: '#16A34A' },
            ],
          },
        },
        {
          id: 'oi-1b',
          workItemId: null,
          titleSnapshot: 'Міст №2 (МК)',
          unit: 'tooth',
          quantity: 3,
          toothCodes: ['24', '25', '26'],
          unitDoctorPrice: 0,
          unitTechPay: 400,
          unitMaterialCost: 0,
          lineDoctorTotal: 0,
          lineTechTotal: 400,
          manualTechPay: 400,
          lineMaterialTotal: 0,
          lineLabProfit: 0,
          assignedTechnicianId: 'emp-tech1',
          metadata: {
            groupId: 'bridge-demo-2',
            groupName: 'Міст №2 (МК)',
            constructionType: 'bridge',
            constructionTypeName: 'Мостоподібна конструкція',
            bridgeNumber: 2,
            color: '#2563EB',
            manualTechPay: 400,
            teeth: [
              { toothCode: '24', workTypeId: 'mk', workTypeName: 'Металокераміка', shortLabel: 'МК', role: 'abutment', roleName: 'Опорний зуб', color: '#2563EB' },
              { toothCode: '25', workTypeId: 'mk', workTypeName: 'Металокераміка', shortLabel: 'МК', role: 'pontic', roleName: 'Проміжний зуб (понтик)', color: '#2563EB' },
              { toothCode: '26', workTypeId: 'mk', workTypeName: 'Металокераміка', shortLabel: 'МК', role: 'abutment', roleName: 'Опорний зуб', color: '#2563EB' },
            ],
          },
        },
        {
          id: 'oi-1c',
          workItemId: null,
          titleSnapshot: 'Вінір (зуб 11)',
          unit: 'tooth',
          quantity: 1,
          toothCodes: ['11'],
          unitDoctorPrice: 0,
          unitTechPay: 150,
          unitMaterialCost: 0,
          lineDoctorTotal: 0,
          lineTechTotal: 150,
          manualTechPay: 150,
          lineMaterialTotal: 0,
          lineLabProfit: 0,
          assignedTechnicianId: 'emp-tech1',
          metadata: {
            groupId: 'single-demo-11',
            groupName: 'Вінір (зуб 11)',
            constructionType: 'single',
            constructionTypeName: 'Одиночна коронка',
            bridgeNumber: null,
            color: '#DB2777',
            manualTechPay: 150,
            teeth: [
              { toothCode: '11', workTypeId: 'veneer', workTypeName: 'Вінір', shortLabel: 'Вінір', role: '', roleName: '', color: '#DB2777' },
            ],
          },
        },
      ],
      attachments: [],
      comments: [],
      history: [{ id: 'h-1', action: 'ORDER_CREATED', createdAt: dAgo(3), actor: { fullName: 'Олександр Коваленко' }, changesJson: {} }],
    },
    { id: 'ord-2', orderNumber: 'DL-2026-0002', doctorId: 'doc-2', patientName: 'Сидоренко Марія Олексіївна', toothShade: 'A1', technicianId: 'emp-tech2', statusId: 'st-rdy', priority: 'normal', createdAt: dAgo(18), dueDate: dAgo(12), completedAt: dAgo(13), comment: 'Індивідуальний прайс д-ра Поліщука', currency: 'UAH', totalDoctorPrice: 7800, totalTechPay: 2400, totalMaterialCost: 1360, labProfit: 4040, paidAmount: 7800, paymentStatus: 'paid', payrollAccrued: true, version: 1, teeth: ['12','11','21','22'].map((c) => ({ toothCode: c, dentition: 'permanent', state: 'present', colorHex: '#2563EB' })), items: [{ id: 'oi-2', workItemId: 'w-zr1', titleSnapshot: 'Коронка з діоксиду цирконію Multi-Layer', unit: 'tooth', quantity: 4, toothCodes: ['12', '11', '21', '22'], unitDoctorPrice: 1950, unitTechPay: 600, unitMaterialCost: 340, lineDoctorTotal: 7800, lineTechTotal: 2400, lineMaterialTotal: 1360, lineLabProfit: 4040 }], attachments: [], comments: [], history: [{ id: 'h-2', action: 'ORDER_CREATED', createdAt: dAgo(18), actor: { fullName: 'Олександр Коваленко' }, changesJson: {} }] },
    { id: 'ord-3', orderNumber: 'DL-2026-0003', doctorId: 'doc-3', patientName: 'Климчук Оксана Петрівна', toothShade: 'BL2', technicianId: 'emp-tech1', statusId: 'st-rdy', priority: 'urgent', createdAt: dAgo(15), dueDate: dAgo(11), completedAt: dAgo(11), comment: 'Закрити діастему 1мм, часткова оплата', currency: 'UAH', totalDoctorPrice: 25920, totalTechPay: 6900, totalMaterialCost: 2880, labProfit: 16140, paidAmount: 15000, paymentStatus: 'partial', payrollAccrued: true, version: 1, teeth: ['13','12','11','21','22','23'].map((c) => ({ toothCode: c, dentition: 'permanent', state: 'present', colorHex: '#DB2777' })), items: [{ id: 'oi-3', workItemId: 'w-vn1', titleSnapshot: 'Керамічний вінір E.max естетичний', unit: 'tooth', quantity: 6, toothCodes: ['13','12','11','21','22','23'], unitDoctorPrice: 3600, unitTechPay: 1000, unitMaterialCost: 480, lineDoctorTotal: 21600, lineTechTotal: 6000, lineMaterialTotal: 2880, lineLabProfit: 12720 }], attachments: [], comments: [], history: [{ id: 'h-3', action: 'ORDER_CREATED', createdAt: dAgo(15), actor: { fullName: 'Олександр Коваленко' }, changesJson: {} }] },
    { id: 'ord-4', orderNumber: 'DL-2026-0004', doctorId: 'doc-1', patientName: 'Мороз Дмитро Андрійович', toothShade: 'A2', technicianId: 'emp-tech2', statusId: 'st-rdy', priority: 'high', createdAt: dAgo(9), dueDate: dAgo(1), completedAt: dAgo(1), comment: 'Готово до видачі, імпланти Straumann', currency: 'UAH', totalDoctorPrice: 6800, totalTechPay: 1700, totalMaterialCost: 1300, labProfit: 3800, paidAmount: 3000, paymentStatus: 'partial', payrollAccrued: true, version: 1, teeth: [{ toothCode: '36', dentition: 'permanent', state: 'implant', colorHex: '#D97706', comment: 'Straumann RC' }, { toothCode: '37', dentition: 'permanent', state: 'implant', colorHex: '#D97706' }], items: [{ id: 'oi-4', workItemId: 'w-zr3', titleSnapshot: 'Цирконієва коронка на титановій основі (імплант)', unit: 'tooth', quantity: 2, toothCodes: ['36', '37'], unitDoctorPrice: 3400, unitTechPay: 850, unitMaterialCost: 650, lineDoctorTotal: 6800, lineTechTotal: 1700, lineMaterialTotal: 1300, lineLabProfit: 3800 }], attachments: [], comments: [], history: [{ id: 'h-4', action: 'ORDER_CREATED', createdAt: dAgo(9), actor: { fullName: 'Ірина Мельник' }, changesJson: {} }] },
    { id: 'ord-5', orderNumber: 'DL-2026-0005', doctorId: 'doc-5', patientName: 'Захарченко Людмила Іванівна', toothShade: 'A3.5', technicianId: 'emp-tech3', statusId: 'st-prog', priority: 'normal', createdAt: dAgo(7), dueDate: dAgo(1), completedAt: null, comment: 'ПРОСТРОЧЕНО — узгоджуємо лиття каркасу', currency: 'UAH', totalDoctorPrice: 6200, totalTechPay: 2200, totalMaterialCost: 980, labProfit: 3020, paidAmount: 2000, paymentStatus: 'partial', payrollAccrued: false, version: 1, teeth: [{ toothCode: '33', dentition: 'permanent', state: 'abutment', colorHex: '#2563EB' }, { toothCode: '43', dentition: 'permanent', state: 'abutment', colorHex: '#2563EB' }, { toothCode: '36', dentition: 'permanent', state: 'missing' }, { toothCode: '46', dentition: 'permanent', state: 'missing' }], items: [{ id: 'oi-5', workItemId: 'w-bg1', titleSnapshot: 'Бюгельний протез з опорно-утримуючими кламерами', unit: 'jaw', quantity: 1, toothCodes: ['34','35','36','37','44','45','46','47'], unitDoctorPrice: 6200, unitTechPay: 2200, unitMaterialCost: 980, lineDoctorTotal: 6200, lineTechTotal: 2200, lineMaterialTotal: 980, lineLabProfit: 3020 }], attachments: [], comments: [], history: [{ id: 'h-5', action: 'ORDER_CREATED', createdAt: dAgo(7), actor: { fullName: 'Ірина Мельник' }, changesJson: {} }] },
    { id: 'ord-6', orderNumber: 'DL-2026-0006', doctorId: 'doc-2', patientName: 'Романенко Тарас Вікторович', toothShade: 'B1', technicianId: 'emp-tech1', statusId: 'st-prog', priority: 'high', createdAt: dAgo(5), dueDate: dAhead(2), completedAt: null, comment: 'Передано на примірку каркасів', currency: 'UAH', totalDoctorPrice: 14000, totalTechPay: 4200, totalMaterialCost: 2080, labProfit: 7720, paidAmount: 5000, paymentStatus: 'partial', payrollAccrued: false, version: 1, teeth: ['11','12','21','22'].map((c) => ({ toothCode: c, dentition: 'permanent', state: 'present', colorHex: '#7C3AED' })), items: [{ id: 'oi-6', workItemId: 'w-em2', titleSnapshot: 'Коронка E.max Cut-Back з індивідуальним нашаруванням', unit: 'tooth', quantity: 4, toothCodes: ['11','12','21','22'], unitDoctorPrice: 3500, unitTechPay: 1050, unitMaterialCost: 520, lineDoctorTotal: 14000, lineTechTotal: 4200, lineMaterialTotal: 2080, lineLabProfit: 7720 }], attachments: [], comments: [], history: [{ id: 'h-6', action: 'ORDER_CREATED', createdAt: dAgo(5), actor: { fullName: 'Олександр Коваленко' }, changesJson: {} }] },
    { id: 'ord-7', orderNumber: 'DL-2026-0007', doctorId: 'doc-3', patientName: 'Ковальчук Анна Сергіївна', toothShade: 'A1', technicianId: 'emp-tech2', statusId: 'st-prog', priority: 'urgent', createdAt: dAgo(2), dueDate: dAhead(1), completedAt: null, comment: 'ТЕРМІНОВО! Пацієнт вилітає у четвер', currency: 'UAH', totalDoctorPrice: 6720, totalTechPay: 1725, totalMaterialCost: 820, labProfit: 4175, paidAmount: 0, paymentStatus: 'unpaid', payrollAccrued: false, version: 1, teeth: [{ toothCode: '24', dentition: 'permanent', state: 'present', colorHex: '#2563EB' }, { toothCode: '25', dentition: 'permanent', state: 'present', colorHex: '#2563EB' }], items: [{ id: 'oi-7', workItemId: 'w-zr2', titleSnapshot: 'Цирконієва коронка з пошаровим нанесенням', unit: 'tooth', quantity: 2, toothCodes: ['24', '25'], unitDoctorPrice: 2800, unitTechPay: 750, unitMaterialCost: 410, lineDoctorTotal: 5600, lineTechTotal: 1500, lineMaterialTotal: 820, lineLabProfit: 3280 }], attachments: [], comments: [], history: [{ id: 'h-7', action: 'ORDER_CREATED', createdAt: dAgo(2), actor: { fullName: 'Олександр Коваленко' }, changesJson: {} }] },
    { id: 'ord-8', orderNumber: 'DL-2026-0008', doctorId: 'doc-4', patientName: 'Демченко Світлана Павлівна', toothShade: 'A3', technicianId: null, statusId: 'st-prog', priority: 'normal', createdAt: dAgo(0), dueDate: dAhead(6), completedAt: null, comment: 'Новий наряд — призначити техніка', currency: 'UAH', totalDoctorPrice: 5000, totalTechPay: 2250, totalMaterialCost: 750, labProfit: 2000, paidAmount: 0, paymentStatus: 'unpaid', payrollAccrued: false, version: 1, teeth: [{ toothCode: '44', dentition: 'permanent', state: 'abutment', colorHex: '#0D9488' }, { toothCode: '45', dentition: 'permanent', state: 'pontic', colorHex: '#7C3AED' }, { toothCode: '46', dentition: 'permanent', state: 'pontic', colorHex: '#7C3AED' }, { toothCode: '47', dentition: 'permanent', state: 'abutment', colorHex: '#0D9488' }, { toothCode: '48', dentition: 'permanent', state: 'present', colorHex: '#0D9488' }], items: [{ id: 'oi-8', workItemId: 'w-mk1', titleSnapshot: 'Металокерамічна коронка стандарт', unit: 'tooth', quantity: 5, toothCodes: ['44','45','46','47','48'], unitDoctorPrice: 1000, unitTechPay: 450, unitMaterialCost: 150, lineDoctorTotal: 5000, lineTechTotal: 2250, lineMaterialTotal: 750, lineLabProfit: 2000 }], attachments: [], comments: [], history: [{ id: 'h-8', action: 'ORDER_CREATED', createdAt: dAgo(0), actor: { fullName: 'Олександр Коваленко' }, changesJson: {} }] },
    {
      id: 'ord-pending-1',
      orderNumber: 'DA-2026-0009',
      doctorId: 'doc-1',
      patientName: 'Гончар Олена Вікторівна',
      toothShade: 'A2',
      technicianId: null,
      technicianIds: [],
      statusId: 'st-prog',
      priority: 'normal',
      approvalStatus: 'pending',
      submittedAt: dAgo(0),
      createdAt: dAgo(0),
      issuedDate: dAgo(0),
      dueDate: dAhead(5),
      completedAt: null,
      comment: 'Наряд від лікаря без суми — перевірити та схвалити',
      currency: 'UAH',
      totalDoctorPrice: 0,
      totalTechPay: 0,
      totalMaterialCost: 0,
      labProfit: 0,
      paidAmount: 0,
      paymentStatus: 'unpaid',
      techPayoutStatus: 'unpaid',
      payrollAccrued: false,
      version: 1,
      teeth: [
        { toothCode: '16', dentition: 'permanent', state: 'present', colorHex: '#16A34A' },
        { toothCode: '15', dentition: 'permanent', state: 'present', colorHex: '#16A34A' },
        { toothCode: '14', dentition: 'permanent', state: 'present', colorHex: '#16A34A' },
      ],
      toothConnections: [
        { from: '14', to: '15' },
        { from: '15', to: '16' },
      ],
      items: [
        {
          id: 'oi-pending-1',
          workItemId: 'w-mk1',
          titleSnapshot: 'Металокераміка',
          unit: 'tooth',
          quantity: 3,
          toothCodes: ['14', '15', '16'],
          unitDoctorPrice: 0,
          unitTechPay: 0,
          unitMaterialCost: 0,
          isManualPrice: false,
          lineDoctorTotal: 0,
          lineTechTotal: 0,
          manualTechPay: null,
          lineMaterialTotal: 0,
          lineLabProfit: 0,
          assignedTechnicianId: null,
          metadata: {
            groupId: 'grp-pending-mk',
            groupName: 'Металокераміка',
            constructionType: 'single',
            constructionTypeName: 'Одиночна коронка',
            color: '#16A34A',
            manualTechPay: null,
            teeth: [
              { toothCode: '14', workTypeId: 'mk', workTypeName: 'Металокераміка', shortLabel: 'МК', role: '', roleName: '', color: '#16A34A' },
              { toothCode: '15', workTypeId: 'mk', workTypeName: 'Металокераміка', shortLabel: 'МК', role: '', roleName: '', color: '#16A34A' },
              { toothCode: '16', workTypeId: 'mk', workTypeName: 'Металокераміка', shortLabel: 'МК', role: '', roleName: '', color: '#16A34A' },
            ],
          },
        },
      ],
      attachments: [],
      comments: [],
      history: [{ id: 'h-p1', action: 'DOCTOR_ORDER_SUBMITTED', createdAt: dAgo(0), actor: { fullName: 'Д-р Олена Ткаченко' }, changesJson: { approvalStatus: 'pending' } }],
    },
  ];

  const payments = [
    { id: 'pay-1', doctorId: 'doc-1', orderId: 'ord-1', amount: 3000, currency: 'UAH', paymentMethod: 'cash', kind: 'payment', paidAt: dAgo(17), comment: 'Оплата по наряду DL-2026-0001' },
    { id: 'pay-2', doctorId: 'doc-2', orderId: 'ord-2', amount: 7800, currency: 'UAH', paymentMethod: 'bank_transfer', kind: 'payment', paidAt: dAgo(13), comment: 'Оплата по наряду DL-2026-0002' },
    { id: 'pay-3', doctorId: 'doc-3', orderId: 'ord-3', amount: 15000, currency: 'UAH', paymentMethod: 'bank_transfer', kind: 'prepayment', paidAt: dAgo(11), comment: 'Часткова оплата по DL-2026-0003' },
    { id: 'pay-4', doctorId: 'doc-1', orderId: 'ord-4', amount: 3000, currency: 'UAH', paymentMethod: 'card', kind: 'prepayment', paidAt: dAgo(4), comment: 'Аванс DL-2026-0004' },
    { id: 'pay-5', doctorId: 'doc-5', orderId: 'ord-5', amount: 2000, currency: 'UAH', paymentMethod: 'cash', kind: 'prepayment', paidAt: dAgo(6), comment: 'Аванс DL-2026-0005' },
    { id: 'pay-6', doctorId: 'doc-2', orderId: 'ord-6', amount: 5000, currency: 'UAH', paymentMethod: 'bank_transfer', kind: 'prepayment', paidAt: dAgo(3), comment: 'Аванс DL-2026-0006' },
  ];

  const expenses = [
    { id: 'exp-1', category: 'rent', title: 'Оренда приміщення лабораторії', amount: 18500, currency: 'UAH', paymentMethod: 'bank_transfer', expenseDate: dAgo(18), supplier: 'БЦ «Олімпійський»', comment: '' },
    { id: 'exp-2', category: 'materials', title: 'Закупівля дисків Aidite Zr + кераміка Noritake', amount: 14200, currency: 'UAH', paymentMethod: 'bank_transfer', expenseDate: dAgo(10), supplier: 'ТОВ «Дентал Імпорт»', comment: '' },
    { id: 'exp-3', category: 'utilities', title: 'Електроенергія (фрезер, печі)', amount: 4650, currency: 'UAH', paymentMethod: 'bank_transfer', expenseDate: dAgo(6), supplier: 'YASNO', comment: '' },
    { id: 'exp-4', category: 'logistics', title: 'Кур’єрська доставка по клініках', amount: 2400, currency: 'UAH', paymentMethod: 'cash', expenseDate: dAgo(2), supplier: 'Нова Пошта', comment: '' },
  ];

  const salaryAccruals = [
    { id: 'sa-1', memberId: 'emp-tech1', orderId: 'ord-1', kind: 'piecework', amount: 1050, periodKey: '2026-12', description: 'Нарахування за DL-2026-0001 (Петренко І.В.)', createdAt: dAgo(17) },
    { id: 'sa-2', memberId: 'emp-tech2', orderId: 'ord-2', kind: 'piecework', amount: 2400, periodKey: '2026-12', description: 'Нарахування за DL-2026-0002 (Сидоренко М.О.)', createdAt: dAgo(13) },
    { id: 'sa-3', memberId: 'emp-tech1', orderId: 'ord-3', kind: 'piecework', amount: 6900, periodKey: '2026-12', description: 'Нарахування за DL-2026-0003 (Климчук О.П.)', createdAt: dAgo(11) },
    { id: 'sa-4', memberId: 'emp-tech2', orderId: 'ord-4', kind: 'piecework', amount: 1700, periodKey: '2026-12', description: 'Нарахування за DL-2026-0004 (Мороз Д.А.)', createdAt: dAgo(1) },
  ];

  const salaryPayouts = [
    { id: 'sp-1', memberId: 'emp-tech1', amount: 5000, currency: 'UAH', kind: 'advance', paymentMethod: 'card', paidAt: dAgo(5), comment: 'Аванс за першу половину місяця' },
    { id: 'sp-2', memberId: 'emp-tech2', amount: 2500, currency: 'UAH', kind: 'advance', paymentMethod: 'cash', paidAt: dAgo(4), comment: 'Аванс CAD/CAM' },
  ];

  const materialCategories = [
    { id: 'mc-1', name: 'Цирконій та CAD/CAM' },
    { id: 'mc-2', name: 'Керамічні маси' },
    { id: 'mc-3', name: 'Імплантологія' },
    { id: 'mc-4', name: 'Гіпс та полімери' },
  ];

  const materials = [
    { id: 'm-1', categoryId: 'mc-1', name: 'Диск цирконієвий Aidite 3D Pro Multilayer 98x16мм', manufacturer: 'Aidite', sku: 'AID-ZR-16', unit: 'disc', quantityOnHand: 14, minQuantity: 5, purchasePrice: 3200, currency: 'UAH' },
    { id: 'm-2', categoryId: 'mc-2', name: 'Заготовка IPS e.max Press HT A2', manufacturer: 'Ivoclar Vivadent', sku: 'IVO-EM-A2', unit: 'pcs', quantityOnHand: 24, minQuantity: 10, purchasePrice: 420, currency: 'UAH' },
    { id: 'm-3', categoryId: 'mc-2', name: 'Керамічна маса Noritake EX-3 Body A2', manufacturer: 'Kuraray Noritake', sku: 'NOR-EX3-A2', unit: 'g', quantityOnHand: 185, minQuantity: 60, purchasePrice: 24, currency: 'UAH' },
    { id: 'm-4', categoryId: 'mc-3', name: 'Титанова основа Ti-Base (Straumann)', manufacturer: 'GeoMedi', sku: 'GEO-TB-ST', unit: 'pcs', quantityOnHand: 7, minQuantity: 10, purchasePrice: 540, currency: 'UAH' },
    { id: 'm-5', categoryId: 'mc-1', name: 'Диск PMMA A2 Multilayer 98x20мм', manufacturer: 'Huge Dental', sku: 'HUG-PMMA-20', unit: 'disc', quantityOnHand: 4, minQuantity: 5, purchasePrice: 980, currency: 'UAH' },
    { id: 'm-6', categoryId: 'mc-4', name: 'Супергіпс IV класу Fujirock EP', manufacturer: 'GC Corporation', sku: 'GC-FUJI-5K', unit: 'g', quantityOnHand: 12500, minQuantity: 4000, purchasePrice: 0.45, currency: 'UAH' },
  ];

  return {
    laboratory: {
      id: labId,
      name: 'D.A. Lab — Цифрова Лабораторія',
      slug: 'dentallab-kyiv',
      logoUrl: null,
      address: 'м. Київ, вул. Велика Васильківська, 72, оф. 405',
      phone: '+380 (67) 450-22-10',
      email: 'lab@dentallabpro.ua',
      defaultCurrency: 'UAH',
      timezone: 'Europe/Kyiv',
      requisites: {
        legalName: 'ФОП Коваленко Олександр Ігорович',
        edrpou: '3184509214',
        iban: 'UA423052990000026004016214891',
        bank: 'АТ КБ «ПриватБанк»',
      },
    },
    config: { ...DEFAULT_LAB_SETTINGS, nextOrderSequence: 9 },
    preferences: { ...DEFAULT_USER_PREFERENCES },
    roles,
    employees,
    doctors,
    mediaAttachments: [],
    categories,
    works,
    doctorPrices: [{ id: 'dp-1', doctorId: 'doc-2', workItemId: 'w-zr1', customPrice: 1950, discountPct: null }],
    techRates: [],
    priceHistory: [],
    statuses,
    orderTemplates: [
      { id: 'tpl-1', name: 'Фронтальна естетика (6 вінірів E.max)', defaultPriority: 'normal', defaultDueDays: 7, itemsJson: [{ workItemId: 'w-vn1', quantity: 6, toothCodes: ['13','12','11','21','22','23'] }], teethJson: ['13','12','11','21','22','23'], notes: 'Узгодити форму по фотопротоколу' },
      { id: 'tpl-2', name: 'Міст металокераміка (3 одиниці)', defaultPriority: 'normal', defaultDueDays: 5, itemsJson: [{ workItemId: 'w-mk1', quantity: 3, toothCodes: ['45','46','47'] }], teethJson: ['45','46','47'], notes: '' },
    ],
    documentTemplates: [
      { id: 'dt-1', type: 'order_ticket', name: 'Стандартний бланк наряду (A4)', isDefault: true, configJson: { showLogo: true, showLabRequisites: true, showToothFormula: true, showPricesToDoctor: true, showTechPay: false, showSignatures: true, footerNote: 'Гарантія на ортопедичні конструкції — 12 місяців.' } },
      { id: 'dt-2', type: 'tech_payslip', name: 'Розрахунковий лист зубного техніка', isDefault: true, configJson: { showLogo: true, showSignatures: true } },
    ],
    rules,
    orders,
    payments,
    techPayouts: [],
    expenses,
    salaryAccruals,
    salaryPayouts,
    materialCategories,
    materials,
    materialMovements: [
      { id: 'mv-1', materialId: 'm-1', type: 'receipt', quantityDelta: 14, unitCost: 3200, totalCost: 44800, note: 'Початковий залишок', createdAt: dAgo(20) },
    ],
    notifications: [
      { id: 'n-1', eventType: 'overdue_order', title: 'Прострочений наряд DL-2026-0005', body: 'Захарченко Л.І. (Бюгельний протез) — термін минув вчора', isRead: false, createdAt: dAgo(0) },
    ],
    savedFilters: [],
    backups: [],
    auditLogs: [
      { id: 'au-1', module: 'system', action: 'DEMO_READY', entityType: 'laboratory', afterJson: { mode: 'GitHub Pages Interactive Preview' }, actor: { fullName: 'Олександр Коваленко' }, createdAt: dAgo(0) },
    ],
    currentUserLogin: 'owner',
  };
}

function loadDb() {
  try {
    const raw = localStorage.getItem(DEMO_DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.mediaAttachments)) parsed.mediaAttachments = [];
      if (!Array.isArray(parsed.techPayouts)) parsed.techPayouts = [];
      if (!parsed.config?.statusesSimplifiedV1 && Array.isArray(parsed.statuses)) {
        const readyIds = new Set(
          parsed.statuses.filter((s: any) => s.code === 'READY' || s.code === 'DELIVERED').map((s: any) => s.id),
        );
        parsed.statuses = [
          { id: 'st-prog', code: 'IN_PROGRESS', name: 'В роботі', color: '#0D9488', sortOrder: 0, isInitial: true, isFinal: false, isCancelled: false, triggersPayrollAccrual: false },
          { id: 'st-rdy', code: 'READY', name: 'Робота готова', color: '#10B981', sortOrder: 1, isInitial: false, isFinal: true, isCancelled: false, triggersPayrollAccrual: true },
        ];
        if (Array.isArray(parsed.orders)) {
          parsed.orders = parsed.orders.map((o: any) => ({
            ...o,
            statusId: readyIds.has(o.statusId) ? 'st-rdy' : 'st-prog',
          }));
        }
        parsed.config = { ...(parsed.config || {}), statusesSimplifiedV1: true };
        saveDb(parsed);
      }
      return parsed;
    }
  } catch {}
  const fresh = createInitialDb();
  saveDb(fresh);
  return fresh;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

async function fileToLogoDataUrl(file: File): Promise<string> {
  const raw = await fileToDataUrl(file);
  if (!raw || typeof document === 'undefined' || !file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    return raw;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 512;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(raw);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(raw);
    img.src = raw;
  });
}

function saveDb(db: any) {
  try {
    localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db));
  } catch {}
}

function buildSession(db: any, emp: any) {
  const role = db.roles.find((r: any) => r.id === emp.roleId) || db.roles[0];
  return {
    accessToken: `demo-token-${emp.user.login}`,
    refreshToken: `demo-refresh-${emp.user.login}`,
    user: emp.user,
    activeLaboratory: { ...db.laboratory, settings: db.config },
    activeMembership: { id: emp.id, position: emp.position, roleId: role.id, roleCode: role.code, roleName: role.name },
    laboratories: [{ id: db.laboratory.id, name: db.laboratory.name, roleName: role.name, roleCode: role.code }],
    permissions: role.permissionsJson || [],
    preferences: db.preferences,
  };
}

function enrichOrder(db: any, o: any, roleCode: string, empId: string) {
  const doctor = db.doctors.find((d: any) => d.id === o.doctorId) || { id: o.doctorId, fullName: 'Лікар' };
  const tech = db.employees.find((e: any) => e.id === o.technicianId) || null;
  const status = db.statuses.find((s: any) => s.id === o.statusId) || db.statuses[0];
  const canFin = roleCode === 'OWNER' || roleCode === 'ADMIN';
  const isDoc = roleCode === 'DOCTOR';

  return {
    ...o,
    approvalStatus: o.approvalStatus || 'approved',
    techPayoutStatus: isDoc ? null : o.techPayoutStatus || 'unpaid',
    issuedDate: o.issuedDate || o.createdAt,
    autoDoctorPrice: null,
    discountType: 'none',
    discountValue: null,
    discountAmount: null,
    surchargeType: 'none',
    surchargeValue: null,
    surchargeAmount: null,
    manualTotalPrice: null,
    isManualTotalPrice: false,
    priceAdjustmentReason: null,
    doctor,
    technician: isDoc ? null : tech,
    technicians: isDoc
      ? []
      : (o.technicianIds?.length ? o.technicianIds : o.technicianId ? [o.technicianId] : [])
          .map((id: string) => db.employees.find((e: any) => e.id === id))
          .filter(Boolean),
    status,
    totalDoctorPrice: null,
    totalTechPay: canFin && o.totalTechPay != null ? Number(o.totalTechPay) : null,
    totalMaterialCost: null,
    labProfit: null,
    paidAmount: canFin || isDoc ? o.paidAmount : null,
    debtAmount: null,
    toothConnections: normalizeToothConnections(o.toothConnections || []),
    items: (o.items || []).map((it: any) => {
      const canSeeItemPay =
        canFin ||
        (roleCode === 'TECHNICIAN' &&
          (it.assignedTechnicianId === empId || (!it.assignedTechnicianId && o.technicianId === empId)));
      const meta = (it.metadata && typeof it.metadata === 'object' ? it.metadata : {}) as any;
      const rawPay =
        it.manualTechPay !== undefined
          ? it.manualTechPay
          : meta.manualTechPay !== undefined
            ? meta.manualTechPay
            : Number(it.lineTechTotal) > 0
              ? Number(it.lineTechTotal)
              : null;
      const assignedTechnician = it.assignedTechnicianId
        ? db.employees.find((e: any) => e.id === it.assignedTechnicianId) || null
        : null;
      return {
        ...it,
        unitDoctorPrice: null,
        lineDoctorTotal: null,
        lineMaterialTotal: null,
        lineLabProfit: null,
        unitTechPay: canSeeItemPay ? rawPay : null,
        lineTechTotal: canSeeItemPay ? rawPay : null,
        manualTechPay: canSeeItemPay ? rawPay : null,
        assignedTechnician,
        metadata: { ...meta, manualTechPay: canSeeItemPay ? rawPay : null },
      };
    }),
    _count: { attachments: o.attachments?.length || 0, comments: o.comments?.length || 0 },
  };
}

export async function demoApiRequest<T = any>(
  rawPath: string,
  options: { method?: string; body?: any } = {},
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const [pathname, qs] = rawPath.split('?');
  const params = new URLSearchParams(qs || '');
  const body = options.body;
  const db = loadDb();

  const currentEmp =
    db.employees.find((e: any) => e.user.login === db.currentUserLogin) || db.employees[0];
  const currentRole = db.roles.find((r: any) => r.id === currentEmp.roleId) || db.roles[0];

  // AUTH
  if (pathname === '/auth/login' && method === 'POST') {
    const idf = String(body?.identifier || 'owner').toLowerCase();
    const emp =
      db.employees.find(
        (e: any) => e.user.login.toLowerCase() === idf || e.user.email.toLowerCase() === idf,
      ) || db.employees[0];
    db.currentUserLogin = emp.user.login;
    saveDb(db);
    return buildSession(db, emp) as T;
  }
  if (pathname === '/auth/me') {
    return buildSession(db, currentEmp) as T;
  }
  if (pathname === '/auth/logout' || pathname === '/auth/profile') {
    return { ok: true } as T;
  }

  // NOTIFICATIONS
  if (pathname === '/notifications' && method === 'GET') {
    return {
      items: db.notifications,
      unreadCount: db.notifications.filter((n: any) => !n.isRead).length,
    } as T;
  }
  if (pathname === '/notifications/read-all') {
    db.notifications.forEach((n: any) => (n.isRead = true));
    saveDb(db);
    return { ok: true } as T;
  }

  // DASHBOARD
  if (pathname === '/orders/statuses' && method === 'GET') return db.statuses as T;
  if (pathname === '/orders/statuses' && method === 'POST') {
    const st = { id: uid(), code: `ST_${Date.now()}`, name: body.name, color: body.color || '#3B82F6', sortOrder: db.statuses.length, isInitial: false, isFinal: false, isCancelled: false, triggersPayrollAccrual: Boolean(body.triggersPayrollAccrual) };
    db.statuses.push(st);
    saveDb(db);
    return st as T;
  }
  if (pathname.startsWith('/orders/statuses/') && method === 'PATCH') {
    const id = pathname.split('/').pop();
    const st = db.statuses.find((s: any) => s.id === id);
    if (st) Object.assign(st, body);
    saveDb(db);
    return st as T;
  }
  if (pathname.startsWith('/orders/statuses/') && method === 'DELETE') {
    const id = pathname.split('/').pop();
    db.statuses = db.statuses.filter((s: any) => s.id !== id);
    saveDb(db);
    return { ok: true } as T;
  }
  if (pathname === '/orders/templates') return db.orderTemplates as T;
  if (pathname === '/orders/incoming/count' && method === 'GET') {
    const canViewAll = currentRole.code === 'OWNER' || currentRole.code === 'ADMIN';
    if (!canViewAll) return { pendingCount: 0 } as T;
    return {
      pendingCount: db.orders.filter((o: any) => (o.approvalStatus || 'approved') === 'pending').length,
    } as T;
  }
  if (pathname === '/orders/payouts/history' && method === 'GET') {
    const items = db.techPayouts || [];
    const totalPaid = roundMoney(items.reduce((sum: number, r: any) => sum + (Number(r.amount) || 0), 0));
    return { items, summary: { totalPaid, count: items.length } } as T;
  }

  if (pathname === '/orders' && method === 'GET') {
    let list = db.orders.map((o: any) => enrichOrder(db, o, currentRole.code, currentEmp.id));
    if (currentRole.code === 'TECHNICIAN') {
      list = list.filter(
        (o: any) =>
          o.approvalStatus !== 'pending' &&
          (o.technicianId === currentEmp.id || (o.technicianIds || []).includes(currentEmp.id)),
      );
    }
    if (currentRole.code === 'DOCTOR') {
      const doc = db.doctors.find((d: any) => d.userId === currentEmp.userId);
      if (doc) list = list.filter((o: any) => o.doctorId === doc.id);
    }
    const approvalFilter = params.get('approvalStatus');
    if (approvalFilter === 'pending') {
      list = list.filter((o: any) => o.approvalStatus === 'pending');
    } else if (approvalFilter === 'approved') {
      list = list.filter((o: any) => o.approvalStatus !== 'pending');
    } else if (approvalFilter !== 'all' && currentRole.code !== 'DOCTOR') {
      list = list.filter((o: any) => o.approvalStatus !== 'pending');
    }
    const q = (params.get('search') || '').toLowerCase();
    if (q) {
      list = list.filter(
        (o: any) =>
          o.orderNumber.toLowerCase().includes(q) ||
          o.patientName.toLowerCase().includes(q) ||
          o.doctor.fullName.toLowerCase().includes(q) ||
          (o.teeth || []).some((t: any) => t.toothCode.includes(q)),
      );
    }
    const stF = params.get('statusId');
    if (stF && stF !== 'all') list = list.filter((o: any) => o.statusId === stF);
    const docF = params.get('doctorId');
    if (docF && docF !== 'all') list = list.filter((o: any) => o.doctorId === docF);
    const prF = params.get('priority');
    if (prF && prF !== 'all') list = list.filter((o: any) => o.priority === prF);
    if (params.get('overdue') === 'true') {
      list = list.filter((o: any) => !o.status.isFinal && !o.status.isCancelled && new Date(o.dueDate).getTime() < Date.now());
    }
    return list as T;
  }

  if (pathname === '/orders' && method === 'POST') {
    const isDoctorSubmission = currentRole.code === 'DOCTOR';
    const patient = readOrderPatientName(body);
    if (!patient.patientName) throw new Error('Вкажіть ім’я пацієнта');
    const seq = db.config.nextOrderSequence++;
    const num = `${db.config.orderNumberPrefix || 'DA'}-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`;
    const issuedDateIso = body.issuedDate || new Date().toISOString();
    const doctorProfile = isDoctorSubmission
      ? db.doctors.find((d: any) => d.userId === currentEmp.userId)
      : null;
    const rawTotal =
      !isDoctorSubmission && body.totalTechPay !== undefined && body.totalTechPay !== null && String(body.totalTechPay).trim() !== ''
        ? Number(String(body.totalTechPay).replace(',', '.').trim())
        : 0;
    if (!isDoctorSubmission && (!Number.isFinite(rawTotal) || rawTotal < 0)) {
      throw new Error('Вкажіть коректну загальну вартість роботи (грн)');
    }
    const newOrder = {
      id: uid(),
      orderNumber: num,
      doctorId: (isDoctorSubmission ? doctorProfile?.id : body.doctorId) || db.doctors[0].id,
      ...patient,
      patientAge: body.patientAge ? Number(body.patientAge) : null,
      toothShade: body.toothShade || 'A2',
      technicianId: isDoctorSubmission ? null : (Array.isArray(body.technicianIds) ? body.technicianIds[0] : body.technicianId) || null,
      technicianIds: isDoctorSubmission ? [] : Array.isArray(body.technicianIds) ? body.technicianIds : body.technicianId ? [body.technicianId] : [],
      statusId: isDoctorSubmission ? db.statuses[0].id : body.statusId || db.statuses[0].id,
      priority: body.priority || 'normal',
      approvalStatus: isDoctorSubmission ? 'pending' : 'approved',
      submittedAt: isDoctorSubmission ? new Date().toISOString() : null,
      createdAt: new Date().toISOString(),
      issuedDate: issuedDateIso,
      dueDate: body.dueDate || new Date(Date.now() + 5 * 86400000).toISOString(),
      completedAt: null,
      comment: body.comment || '',
      currency: db.laboratory.defaultCurrency,
      autoDoctorPrice: 0,
      discountType: 'none',
      discountValue: 0,
      discountAmount: 0,
      surchargeType: 'none',
      surchargeValue: 0,
      surchargeAmount: 0,
      manualTotalPrice: null,
      isManualTotalPrice: false,
      priceAdjustmentReason: null,
      totalDoctorPrice: 0,
      totalTechPay: isDoctorSubmission ? 0 : roundMoney(rawTotal),
      totalMaterialCost: 0,
      labProfit: 0,
      paidAmount: 0,
      paymentStatus: 'unpaid',
      techPayoutStatus: 'unpaid',
      payrollAccrued: false,
      version: 1,
      teeth: body.teeth || [],
      toothConnections: normalizeToothConnections(body.toothConnections || []),
      items: (body.items || []).map((it: any) => {
        const pay =
          it.manualTechPay != null && String(it.manualTechPay).trim() !== ''
            ? Math.max(0, Number(it.manualTechPay) || 0)
            : null;
        const denture = isDentureWorkType(it.metadata?.constructionType);
        const toothCodes = !denture && Array.isArray(it.toothCodes) ? it.toothCodes : [];
        return {
          id: uid(),
          workItemId: it.workItemId || null,
          titleSnapshot: it.titleSnapshot || it.metadata?.groupName || 'Конструкція',
          unit: denture ? 'piece' : it.unit || 'tooth',
          quantity: toothCodes.length || Math.max(1, Number(it.quantity) || 1),
          toothCodes,
          unitDoctorPrice: 0,
          unitTechPay: pay ?? 0,
          unitMaterialCost: 0,
          isManualPrice: pay !== null,
          lineDoctorTotal: 0,
          lineTechTotal: pay ?? 0,
          manualTechPay: pay,
          lineMaterialTotal: 0,
          lineLabProfit: 0,
          assignedTechnicianId: it.assignedTechnicianId || body.technicianId || null,
          metadata: { ...(it.metadata || {}), ...(denture ? { teeth: [] } : {}), manualTechPay: pay },
          notes: it.notes || '',
        };
      }),
      attachments: [],
      comments: [],
      history: [
        {
          id: uid(),
          action: 'ORDER_CREATED',
          createdAt: new Date().toISOString(),
          actor: { fullName: currentEmp.user.fullName },
          changesJson: { worksCount: (body.items || []).length },
        },
      ],
    };
    db.orders.unshift(newOrder);
    db.auditLogs.unshift({ id: uid(), module: 'orders', action: 'ORDER_CREATED', entityType: 'order', afterJson: { orderNumber: num }, actor: { fullName: currentEmp.user.fullName }, createdAt: new Date().toISOString() });
    saveDb(db);
    return enrichOrder(db, newOrder, currentRole.code, currentEmp.id) as T;
  }

  if (pathname.match(/^\/orders\/[^/]+\/status$/) && method === 'PATCH') {
    const id = pathname.split('/')[2];
    const order = db.orders.find((o: any) => o.id === id);
    if (order) {
      const nextSt = db.statuses.find((s: any) => s.id === body.statusId);
      order.statusId = body.statusId;
      order.history.unshift({ id: uid(), action: 'STATUS_CHANGED', createdAt: new Date().toISOString(), actor: { fullName: currentEmp.user.fullName }, changesJson: { to: nextSt?.name } });
      if (nextSt?.triggersPayrollAccrual && !order.payrollAccrued) {
        const payable = (order.items || []).filter((it: any) => Number(it.lineTechTotal) > 0 && (it.assignedTechnicianId || order.technicianId));
        if (payable.length > 0) {
          order.payrollAccrued = true;
          for (const it of payable) {
            db.salaryAccruals.unshift({
              id: uid(),
              memberId: it.assignedTechnicianId || order.technicianId,
              orderId: order.id,
              orderItemId: it.id,
              kind: 'piecework',
              amount: Number(it.lineTechTotal),
              periodKey: '2026-12',
              description: `${it.titleSnapshot} — ${order.orderNumber} (${order.patientName})`,
              createdAt: new Date().toISOString(),
            });
          }
        }
      }
      saveDb(db);
      return enrichOrder(db, order, currentRole.code, currentEmp.id) as T;
    }
  }

  if (pathname.match(/^\/orders\/[^/]+\/approve$/) && method === 'POST') {
    const id = pathname.split('/')[2];
    const order = db.orders.find((o: any) => o.id === id);
    if (!order) throw new Error('Наряд не знайдено');
    if ((order.approvalStatus || 'approved') !== 'pending') {
      throw new Error('Цей наряд уже схвалено');
    }
    let nextTotal = Number(order.totalTechPay) > 0 ? Number(order.totalTechPay) : 0;
    if (body?.totalTechPay !== undefined) {
      if (body.totalTechPay === null || String(body.totalTechPay).trim() === '') {
        nextTotal = 0;
      } else {
        const parsed = Number(String(body.totalTechPay).replace(',', '.').trim());
        if (!Number.isFinite(parsed) || parsed < 0) {
          throw new Error('Вкажіть коректну загальну вартість роботи (грн)');
        }
        nextTotal = roundMoney(parsed);
      }
    }
    order.approvalStatus = 'approved';
    order.approvedAt = new Date().toISOString();
    order.approvedById = currentEmp.userId;
    order.statusId = db.statuses[0]?.id || order.statusId;
    order.totalTechPay = nextTotal;
    order.version = (order.version || 1) + 1;
    order.history = [
      {
        id: uid(),
        action: 'ORDER_APPROVED',
        createdAt: new Date().toISOString(),
        actor: { fullName: currentEmp.user.fullName },
        changesJson: { from: 'Очікує підтвердження', to: db.statuses[0]?.name || 'В роботі', totalTechPay: nextTotal },
      },
      ...(order.history || []),
    ];
    saveDb(db);
    return enrichOrder(db, order, currentRole.code, currentEmp.id) as T;
  }

  if (pathname.match(/^\/orders\/[^/]+\/payout$/) && method === 'POST') {
    const id = pathname.split('/')[2];
    const order = db.orders.find((o: any) => o.id === id);
    if (!order) throw new Error('Наряд не знайдено');
    const existingPay = Number(order.totalTechPay || 0);
    const amount = existingPay > 0 ? existingPay : Number(String(body?.amount || '').replace(',', '.').trim());
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Вкажіть загальну суму до виплати (грн)');
    }
    const nowIso = new Date().toISOString();
    const doc = db.doctors.find((d: any) => d.id === order.doctorId);
    const techNames = (order.technicianIds?.length ? order.technicianIds : order.technicianId ? [order.technicianId] : [])
      .map((tid: string) => db.employees.find((e: any) => e.id === tid)?.user?.fullName)
      .filter(Boolean)
      .join(', ');
    order.techPayoutStatus = 'paid';
    order.techPaidAt = nowIso;
    order.techPaidAmount = roundMoney(amount);
    order.totalTechPay = roundMoney(amount);
    const payout = {
      id: uid(),
      orderId: id,
      amount: roundMoney(amount),
      currency: order.currency || 'UAH',
      paymentMethod: body?.paymentMethod || 'cash',
      comment: body?.comment || null,
      paidAt: nowIso,
      paidBy: { id: currentEmp.user.id, fullName: currentEmp.user.fullName },
      orderNumberSnapshot: order.orderNumber,
      patientNameSnapshot: order.patientName,
      doctorNameSnapshot: doc?.fullName || 'Без лікаря',
      technicianNamesSnapshot: techNames || null,
    };
    order.techPayout = payout;
    db.techPayouts = [payout, ...(db.techPayouts || [])];
    saveDb(db);
    return enrichOrder(db, order, currentRole.code, currentEmp.id) as T;
  }

  if (pathname.match(/^\/orders\/[^/]+\/attachments$/) && method === 'POST') {
    const id = pathname.split('/')[2];
    const order = db.orders.find((o: any) => o.id === id);
    const fd = body instanceof FormData ? body : null;
    const file = fd?.get('file') as File | null;
    const dataUrl = file ? await fileToDataUrl(file) : '';
    const att = {
      id: uid(),
      orderId: id,
      fileName: file?.name || 'photo.jpg',
      mimeType: file?.type || 'image/jpeg',
      fileSize: file?.size || 0,
      storagePath: dataUrl,
      kind: file?.name?.toLowerCase().endsWith('.stl') ? 'stl' : 'photo',
      category: String(fd?.get('category') || 'order'),
      commentId: fd?.get('commentId') ? String(fd.get('commentId')) : null,
      orderItemId: fd?.get('orderItemId') ? String(fd.get('orderItemId')) : null,
      caption: fd?.get('caption') ? String(fd.get('caption')) : null,
      createdAt: new Date().toISOString(),
    };
    if (order) {
      order.attachments = [att, ...(order.attachments || [])];
      saveDb(db);
    }
    return att as T;
  }

  if (pathname.match(/^\/orders\/[^/]+\/attachments\/[^/]+$/) && method === 'PATCH') {
    const [, , id, , attId] = pathname.split('/');
    const order = db.orders.find((o: any) => o.id === id);
    const att = order?.attachments?.find((a: any) => a.id === attId);
    if (att) {
      const fd = body instanceof FormData ? body : null;
      const file = fd?.get('file') as File | null;
      if (file) {
        att.storagePath = await fileToDataUrl(file);
        att.fileName = file.name;
        att.mimeType = file.type;
        att.fileSize = file.size;
      }
      if (fd?.get('caption') != null) att.caption = String(fd.get('caption'));
      saveDb(db);
    }
    return att as T;
  }

  if (pathname.match(/^\/orders\/[^/]+\/attachments\/[^/]+$/) && method === 'DELETE') {
    const [, , id, , attId] = pathname.split('/');
    const order = db.orders.find((o: any) => o.id === id);
    if (order) {
      order.attachments = (order.attachments || []).filter((a: any) => a.id !== attId);
      saveDb(db);
    }
    return { ok: true } as T;
  }

  if (pathname.match(/^\/orders\/[^/]+\/comments$/) && method === 'POST') {
    const id = pathname.split('/')[2];
    const order = db.orders.find((o: any) => o.id === id);
    const comment = { id: uid(), body: body.body, isInternal: Boolean(body.isInternal), author: { fullName: currentEmp.user.fullName }, createdAt: new Date().toISOString() };
    order?.comments.push(comment);
    saveDb(db);
    return comment as T;
  }

  if (pathname.match(/^\/orders\/[^/]+$/) && method === 'GET') {
    const id = pathname.split('/')[2];
    const order = db.orders.find((o: any) => o.id === id);
    return (order ? enrichOrder(db, order, currentRole.code, currentEmp.id) : null) as T;
  }

  if (pathname.match(/^\/orders\/[^/]+$/) && method === 'PATCH') {
    const id = pathname.split('/')[2];
    const order = db.orders.find((o: any) => o.id === id);
    if (order) {
      if (body.version != null && Number(body.version) !== order.version) {
        throw new Error('Наряд змінено на іншому пристрої. Оновіть сторінку.');
      }
      const changesName = ['patientName', 'patientFirstName', 'patientLastName'].some((key) => body[key] !== undefined);
      const nameInput = body.patientFirstName !== undefined || body.patientLastName !== undefined
        ? { patientFirstName: body.patientFirstName ?? order.patientFirstName, patientLastName: body.patientLastName ?? order.patientLastName }
        : body;
      const patient = changesName ? readOrderPatientName(nameInput) : null;
      if (patient && !patient.patientName) throw new Error('Вкажіть ім’я пацієнта');
      if (Array.isArray(body.items)) {
        order.items = body.items.map((it: any) => {
          const pay =
            it.manualTechPay != null && String(it.manualTechPay).trim() !== ''
              ? Math.max(0, Number(it.manualTechPay) || 0)
              : null;
          const denture = isDentureWorkType(it.metadata?.constructionType);
          const toothCodes = !denture && Array.isArray(it.toothCodes) ? it.toothCodes : [];
          return {
            id: uid(),
            workItemId: it.workItemId || null,
            titleSnapshot: it.titleSnapshot || it.metadata?.groupName || 'Конструкція',
            unit: denture ? 'piece' : it.unit || 'tooth',
            quantity: toothCodes.length || Math.max(1, Number(it.quantity) || 1),
            toothCodes,
            unitDoctorPrice: 0,
            unitTechPay: pay ?? 0,
            unitMaterialCost: 0,
            isManualPrice: pay !== null,
            lineDoctorTotal: 0,
            lineTechTotal: pay ?? 0,
            manualTechPay: pay,
            lineMaterialTotal: 0,
            lineLabProfit: 0,
            assignedTechnicianId: it.assignedTechnicianId || body.technicianId || order.technicianId || null,
            metadata: { ...(it.metadata || {}), ...(denture ? { teeth: [] } : {}), manualTechPay: pay },
            notes: it.notes || '',
          };
        });
      }
      order.totalDoctorPrice = 0;
      if (body.totalTechPay !== undefined) {
        order.totalTechPay =
          body.totalTechPay !== null && String(body.totalTechPay).trim() !== ''
            ? Math.max(0, Number(String(body.totalTechPay).replace(',', '.')) || 0)
            : 0;
      }
      order.labProfit = 0;

      Object.assign(order, {
        doctorId: body.doctorId ?? order.doctorId,
        ...patient,
        patientAge: body.patientAge !== undefined ? body.patientAge : order.patientAge,
        toothShade: body.toothShade ?? order.toothShade,
        technicianId: Array.isArray(body.technicianIds) ? body.technicianIds[0] || null : body.technicianId !== undefined ? body.technicianId : order.technicianId,
        technicianIds: Array.isArray(body.technicianIds) ? body.technicianIds : order.technicianIds,
        statusId: body.statusId ?? order.statusId,
        priority: body.priority ?? order.priority,
        issuedDate: body.issuedDate ?? order.issuedDate,
        dueDate: body.dueDate ?? order.dueDate,
        comment: body.comment ?? order.comment,
        teeth: body.teeth ?? order.teeth,
        toothConnections:
          body.toothConnections !== undefined
            ? normalizeToothConnections(body.toothConnections)
            : normalizeToothConnections(order.toothConnections || []),
        version: (order.version || 1) + 1,
      });
      saveDb(db);
      return enrichOrder(db, order, currentRole.code, currentEmp.id) as T;
    }
  }

  if (pathname.match(/^\/orders\/[^/]+$/) && method === 'DELETE') {
    const id = pathname.split('/')[2];
    db.orders = db.orders.filter((o: any) => o.id !== id);
    saveDb(db);
    return { ok: true } as T;
  }

  // CATALOG
  if (pathname === '/catalog' && method === 'GET') {
    return [...db.categories]
      .sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .map((c: any) => ({
        ...c,
        workItems: db.works
          .filter((w: any) => w.categoryId === c.id)
          .sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
          .map((w: any) => ({ ...w, labProfit: roundMoney(w.doctorPrice - w.technicianPay - w.materialCost) })),
      })) as T;
  }
  if (pathname === '/catalog/categories' && method === 'POST') {
    const cat = { id: uid(), name: body.name, color: body.color || '#0D9488', sortOrder: db.categories.length };
    db.categories.push(cat);
    saveDb(db);
    return cat as T;
  }
  if (pathname.startsWith('/catalog/categories/') && method === 'PATCH') {
    const id = pathname.split('/').pop();
    const cat = db.categories.find((c: any) => c.id === id);
    if (cat) Object.assign(cat, body);
    saveDb(db);
    return cat as T;
  }
  if (pathname.startsWith('/catalog/categories/') && method === 'DELETE') {
    const id = pathname.split('/').pop();
    db.categories = db.categories.filter((c: any) => c.id !== id);
    saveDb(db);
    return { ok: true } as T;
  }
  if (pathname === '/catalog/works' && method === 'POST') {
    const w = { id: uid(), sortOrder: db.works.length, ...body, materialLinks: [] };
    db.works.push(w);
    saveDb(db);
    return w as T;
  }
  if (pathname.startsWith('/catalog/works/') && method === 'DELETE') {
    const id = pathname.split('/').pop();
    db.works = db.works.filter((x: any) => x.id !== id);
    saveDb(db);
    return { ok: true } as T;
  }
  if (pathname.startsWith('/catalog/works/') && method === 'PATCH') {
    const id = pathname.split('/').pop();
    const w = db.works.find((x: any) => x.id === id);
    if (w) Object.assign(w, body);
    saveDb(db);
    return w as T;
  }
  if (pathname === '/catalog/doctor-prices' && method === 'GET') {
    return db.doctorPrices.map((dp: any) => ({
      ...dp,
      doctor: db.doctors.find((d: any) => d.id === dp.doctorId) || { fullName: 'Лікар' },
      workItem: db.works.find((w: any) => w.id === dp.workItemId) || { name: 'Робота', doctorPrice: 0 },
    })) as T;
  }
  if (pathname === '/catalog/doctor-prices' && method === 'PUT') {
    db.doctorPrices.push({ id: uid(), ...body });
    saveDb(db);
    return { ok: true } as T;
  }
  if (pathname === '/catalog/tech-rates') return db.techRates as T;
  if (pathname === '/catalog/price-history') return db.priceHistory as T;

  // FORMULAS
  if (pathname === '/formulas' && method === 'GET') return db.rules as T;
  if (pathname === '/formulas' && method === 'POST') {
    const r = { id: uid(), ...body };
    db.rules.push(r);
    saveDb(db);
    return r as T;
  }
  if (pathname.startsWith('/formulas/') && method === 'PATCH') {
    const id = pathname.split('/').pop();
    const r = db.rules.find((x: any) => x.id === id);
    if (r) Object.assign(r, body);
    saveDb(db);
    return r as T;
  }
  if (pathname.startsWith('/formulas/') && method === 'DELETE') {
    const id = pathname.split('/').pop();
    db.rules = db.rules.filter((x: any) => x.id !== id);
    saveDb(db);
    return { ok: true } as T;
  }
  if (pathname === '/formulas/validate') {
    try {
      const sampleResult = evaluateSafeFormula(body.expression || '', {
        doctor_price: 1000, tech_pay: 350, material_cost: 150, qty: 3, teeth_count: 3, is_urgent: 1, current: 350,
      });
      return { valid: true, sampleResult } as T;
    } catch (err: any) {
      return { valid: false, error: err.message } as T;
    }
  }
  if (pathname === '/formulas/simulate') {
    const doc = db.doctors.find((d: any) => d.id === body.doctorId);
    const items = (body.items || []).map((it: any) => {
      const w = db.works.find((x: any) => x.id === it.workItemId);
      const ov = db.doctorPrices.find((p: any) => p.doctorId === body.doctorId && p.workItemId === it.workItemId);
      return {
        workItemId: it.workItemId,
        categoryId: w?.categoryId,
        quantity: Number(it.quantity) || 1,
        teethCount: Number(it.teethCount ?? it.quantity) || 1,
        baseDoctorPrice: w?.doctorPrice || 0,
        baseTechPay: w?.technicianPay || 0,
        baseMaterialCost: w?.materialCost || 0,
        doctorOverridePrice: ov?.customPrice ?? null,
        doctorDiscountPct: ov?.discountPct ?? null,
        manualDoctorPrice: it.manualDoctorPrice ?? null,
        manualTechPay: it.manualTechPay ?? null,
      };
    });
    return calculateOrderPricing(items, db.rules, {
      priority: body.priority || 'normal',
      doctorId: body.doctorId,
      technicianId: body.technicianId,
      doctorDefaultDiscountPct: doc?.defaultDiscountPct || 0,
      discountType: body.discountType || 'none',
      discountValue: Number(body.discountValue) || 0,
      surchargeType: body.surchargeType || 'none',
      surchargeValue: Number(body.surchargeValue) || 0,
      manualTotalPrice:
        body.manualTotalPrice !== undefined && body.manualTotalPrice !== null && body.manualTotalPrice !== ''
          ? Number(body.manualTotalPrice)
          : null,
    }) as T;
  }

  // DOCTORS
  if (pathname === '/doctors' && method === 'GET') {
    const q = (params.get('search') || '').toLowerCase();
    return db.doctors
      .filter((d: any) => !q || d.fullName.toLowerCase().includes(q) || (d.clinicName || '').toLowerCase().includes(q))
      .map((d: any) => {
        const dOrders = db.orders.filter((o: any) => o.doctorId === d.id);
        const totalOrdersAmount = roundMoney(dOrders.reduce((s: number, o: any) => s + o.totalDoctorPrice, 0));
        const totalPaid = roundMoney(db.payments.filter((p: any) => p.doctorId === d.id).reduce((s: number, p: any) => (p.kind === 'refund' ? s - p.amount : s + p.amount), 0));
        return {
          ...d,
          portalAccount: d.userId ? { id: d.userId } : null,
          ordersCount: dOrders.length,
          totalOrdersAmount,
          totalPaid,
          debt: roundMoney(totalOrdersAmount - totalPaid),
          customPricesCount: db.doctorPrices.filter((p: any) => p.doctorId === d.id).length,
        };
      }) as T;
  }
  if (pathname === '/doctors' && method === 'POST') {
    const d = { id: uid(), ...body, isActive: true, createdAt: new Date().toISOString() };
    db.doctors.push(d);
    saveDb(db);
    return d as T;
  }
  if (pathname.match(/^\/doctors\/[^/]+$/) && method === 'DELETE') {
    const id = pathname.split('/')[2];
    const d = db.doctors.find((x: any) => x.id === id);
    db.doctors = db.doctors.filter((x: any) => x.id !== id);
    if (d?.userId) db.employees = db.employees.filter((e: any) => e.userId !== d.userId);
    saveDb(db);
    return { ok: true } as T;
  }
  if (pathname.match(/^\/employees\/[^/]+$/) && method === 'DELETE') {
    const id = pathname.split('/')[2];
    const e = db.employees.find((x: any) => x.id === id);
    db.employees = db.employees.filter((x: any) => x.id !== id);
    if (e?.userId) db.doctors = db.doctors.filter((d: any) => d.userId !== e.userId);
    saveDb(db);
    return { ok: true } as T;
  }
  if (pathname.match(/^\/doctors\/[^/]+$/) && method === 'PATCH') {
    const id = pathname.split('/')[2];
    const d = db.doctors.find((x: any) => x.id === id);
    if (d) Object.assign(d, body);
    saveDb(db);
    return d as T;
  }
  if (pathname.match(/^\/doctors\/[^/]+$/) && method === 'GET') {
    const id = pathname.split('/')[2];
    const d = db.doctors.find((x: any) => x.id === id);
    if (!d) return null as T;
    const dOrders = db.orders.filter((o: any) => o.doctorId === id).map((o: any) => enrichOrder(db, o, currentRole.code, currentEmp.id));
    const dPays = db.payments.filter((p: any) => p.doctorId === id);
    const attachments = db.mediaAttachments.filter((m: any) => m.entityType === 'doctor' && m.entityId === id);
    const totalOrdersAmount = roundMoney(dOrders.reduce((s: number, o: any) => s + (o.totalDoctorPrice || 0), 0));
    const totalPaid = roundMoney(dPays.reduce((s: number, p: any) => (p.kind === 'refund' ? s - p.amount : s + p.amount), 0));
    return { ...d, attachments, orders: dOrders, payments: dPays, totalOrdersAmount, totalPaid, debt: roundMoney(totalOrdersAmount - totalPaid) } as T;
  }

  // PATIENTS
  if (pathname === '/media' && method === 'GET') {
    const et = params.get('entityType');
    const eid = params.get('entityId');
    return db.mediaAttachments.filter((m: any) => m.entityType === et && m.entityId === eid) as T;
  }
  if (pathname === '/media/upload' && method === 'POST') {
    const fd = body instanceof FormData ? body : null;
    const file = fd?.get('file') as File | null;
    const storagePath = file ? await fileToDataUrl(file) : '';
    const m = {
      id: uid(),
      entityType: String(fd?.get('entityType') || 'order'),
      entityId: String(fd?.get('entityId') || ''),
      fileName: file?.name || 'photo.jpg',
      mimeType: file?.type || 'image/jpeg',
      fileSize: file?.size || 0,
      storagePath,
      kind: String(fd?.get('kind') || 'photo'),
      caption: fd?.get('caption') ? String(fd.get('caption')) : null,
      createdAt: new Date().toISOString(),
    };
    db.mediaAttachments.unshift(m);
    if (m.entityType === 'doctor' && fd?.get('setAsAvatar') === 'true') {
      const doctor = db.doctors.find((x: any) => x.id === m.entityId);
      if (doctor) doctor.avatarUrl = storagePath;
    }
    saveDb(db);
    return m as T;
  }
  if (pathname.match(/^\/media\/[^/]+$/) && method === 'PATCH') {
    const id = pathname.split('/')[2];
    const m = db.mediaAttachments.find((x: any) => x.id === id);
    if (m) {
      const fd = body instanceof FormData ? body : null;
      const file = fd?.get('file') as File | null;
      if (file) {
        m.storagePath = await fileToDataUrl(file);
        m.fileName = file.name;
      }
      if (fd?.get('caption') != null) m.caption = String(fd.get('caption'));
      saveDb(db);
    }
    return m as T;
  }
  if (pathname.match(/^\/media\/[^/]+$/) && method === 'DELETE') {
    const id = pathname.split('/')[2];
    db.mediaAttachments = db.mediaAttachments.filter((x: any) => x.id !== id);
    saveDb(db);
    return { ok: true } as T;
  }

  // EMPLOYEES
  if (pathname === '/employees' && method === 'GET') {
    return db.employees.map((e: any) => {
      const role = db.roles.find((r: any) => r.id === e.roleId);
      const eOrders = db.orders.filter((o: any) => o.technicianId === e.id);
      const totalAccrued = roundMoney(db.salaryAccruals.filter((a: any) => a.memberId === e.id).reduce((s: number, a: any) => s + a.amount, 0));
      const totalPaidOut = roundMoney(db.salaryPayouts.filter((p: any) => p.memberId === e.id).reduce((s: number, p: any) => s + p.amount, 0));
      return {
        ...e,
        role,
        stats: {
          assignedOrdersCount: eOrders.length,
          completedOrdersCount: eOrders.filter((o: any) => o.statusId === 'st-del' || o.statusId === 'st-rdy').length,
          activeOrdersCount: eOrders.filter((o: any) => o.statusId !== 'st-del' && o.statusId !== 'st-can').length,
        },
        payroll: { periodAccrued: totalAccrued, totalAccrued, totalPaidOut, balanceOwed: roundMoney(totalAccrued - totalPaidOut) },
      };
    }) as T;
  }
  if (pathname === '/employees' && method === 'POST') {
    const emp = {
      id: uid(),
      userId: uid(),
      roleId: body.roleId || 'role-tech',
      position: body.position || 'Зубний технік',
      status: body.status || 'active',
      salaryConfig: body.salaryConfig || { mode: 'piecework', percent: 35, fixedMonthly: 0 },
      user: {
        id: uid(),
        login: body.login || `tech_${Date.now().toString(36)}`,
        email: body.email || '',
        fullName: body.fullName,
        phone: body.phone || '',
        language: 'uk',
        isActive: true,
      },
    };
    db.employees.push(emp);
    saveDb(db);
    return emp as T;
  }
  if (pathname.match(/^\/employees\/[^/]+$/) && method === 'PATCH') {
    const id = pathname.split('/')[2];
    const e = db.employees.find((x: any) => x.id === id);
    if (e) {
      if (body.fullName) e.user.fullName = body.fullName;
      if (body.phone !== undefined) e.user.phone = body.phone;
      if (body.email !== undefined) e.user.email = body.email;
      if (body.position !== undefined) e.position = body.position;
      if (body.roleId) e.roleId = body.roleId;
      if (body.status) e.status = body.status;
      if (body.salaryConfig) e.salaryConfig = body.salaryConfig;
      saveDb(db);
    }
    return e as T;
  }
  if (pathname.match(/^\/employees\/[^/]+$/) && method === 'GET') {
    const id = pathname.split('/')[2];
    const e = db.employees.find((x: any) => x.id === id);
    if (!e) return null as T;
    const role = db.roles.find((r: any) => r.id === e.roleId);
    const acc = db.salaryAccruals.filter((a: any) => a.memberId === id);
    const pay = db.salaryPayouts.filter((p: any) => p.memberId === id);
    const totalAccrued = roundMoney(acc.reduce((s: number, a: any) => s + a.amount, 0));
    const totalPaidOut = roundMoney(pay.reduce((s: number, p: any) => s + p.amount, 0));
    const assignedWorkItems: any[] = [];
    for (const o of db.orders) {
      const st = db.statuses.find((s: any) => s.id === o.statusId) || null;
      for (const it of o.items || []) {
        const belongsToTech =
          it.assignedTechnicianId === id || (!it.assignedTechnicianId && o.technicianId === id);
        if (!belongsToTech) continue;
        const rawPay =
          it.manualTechPay !== undefined
            ? it.manualTechPay
            : it.metadata?.manualTechPay !== undefined
              ? it.metadata.manualTechPay
              : Number(it.lineTechTotal) > 0
                ? Number(it.lineTechTotal)
                : null;
        assignedWorkItems.push({
          id: it.id,
          orderId: o.id,
          orderNumber: o.orderNumber,
          patientName: o.patientName,
          currency: o.currency,
          status: st,
          createdAt: o.createdAt,
          titleSnapshot: it.titleSnapshot,
          toothCodes: it.toothCodes || [],
          metadata: it.metadata || {},
          manualTechPay: rawPay,
        });
      }
    }
    return {
      ...e,
      role,
      assignedWorkItems,
      salaryAccruals: acc,
      salaryPayouts: pay,
      payrollSummary: { totalAccrued, totalPaidOut, balanceOwed: roundMoney(totalAccrued - totalPaidOut) },
    } as T;
  }
  if (pathname.match(/^\/employees\/[^/]+\/accruals$/) && method === 'POST') {
    const id = pathname.split('/')[2];
    let amt = Number(body.amount);
    if (body.kind === 'deduction' && amt > 0) amt = -amt;
    const rec = { id: uid(), memberId: id, kind: body.kind, amount: amt, description: body.description, createdAt: new Date().toISOString() };
    db.salaryAccruals.unshift(rec);
    saveDb(db);
    return rec as T;
  }
  if (pathname.match(/^\/employees\/[^/]+\/payouts$/) && method === 'POST') {
    const id = pathname.split('/')[2];
    const rec = { id: uid(), memberId: id, amount: Number(body.amount), currency: 'UAH', kind: body.kind || 'salary', paymentMethod: body.paymentMethod || 'cash', paidAt: new Date().toISOString(), comment: body.comment };
    db.salaryPayouts.unshift(rec);
    saveDb(db);
    return rec as T;
  }

  // FINANCE
  if (pathname === '/settings' && method === 'GET') {
    return { laboratory: db.laboratory, config: db.config, preferences: db.preferences, statuses: db.statuses, roles: db.roles, orderTemplates: db.orderTemplates } as T;
  }
  if (pathname === '/settings/lab' && method === 'PATCH') {
    Object.assign(db.laboratory, body);
    saveDb(db);
    return db.laboratory as T;
  }
  if (pathname === '/settings/lab/logo' && method === 'POST') {
    const fd = body instanceof FormData ? body : null;
    const file = fd?.get('file') as File | null;
    if (!file) throw new Error('Файл логотипа не передано');
    const logoUrl = await fileToLogoDataUrl(file);
    db.laboratory.logoUrl = logoUrl;
    saveDb(db);
    return { logoUrl } as T;
  }
  if (pathname === '/settings/lab/logo' && method === 'DELETE') {
    db.laboratory.logoUrl = null;
    saveDb(db);
    return { logoUrl: null } as T;
  }
  if (pathname === '/settings/custom-shades' && method === 'PUT') {
    db.config = { ...db.config, customShades: Array.isArray(body?.shades) ? body.shades : [] };
    saveDb(db);
    return { customShades: db.config.customShades } as T;
  }
  if (pathname === '/settings/config' && method === 'PATCH') {
    db.config = { ...db.config, ...body };
    saveDb(db);
    return db.config as T;
  }
  if (pathname === '/settings/preferences' && method === 'PATCH') {
    db.preferences = { ...db.preferences, ...body };
    saveDb(db);
    return db.preferences as T;
  }
  if (pathname === '/roles' && method === 'GET') {
    return { roles: db.roles.map((r: any) => ({ ...r, _count: { members: db.employees.filter((e: any) => e.roleId === r.id).length } })), permissionGroups: PERMISSION_GROUPS, allPermissions: ALL_PERMISSIONS } as T;
  }
  if (pathname === '/documents/templates' && method === 'GET') return db.documentTemplates as T;
  if (pathname.startsWith('/documents/templates/') && method === 'PATCH') {
    const id = pathname.split('/').pop();
    const tpl = db.documentTemplates.find((x: any) => x.id === id);
    if (tpl) Object.assign(tpl, { name: body.name ?? tpl.name, configJson: body.config ?? tpl.configJson });
    saveDb(db);
    return tpl as T;
  }
  if (pathname === '/search') {
    const q = (params.get('q') || '').toLowerCase();
    return {
      orders: db.orders.filter((o: any) => o.orderNumber.toLowerCase().includes(q) || o.patientName.toLowerCase().includes(q)).map((o: any) => enrichOrder(db, o, currentRole.code, currentEmp.id)),
      doctors: db.doctors.filter((d: any) => d.fullName.toLowerCase().includes(q)),
      works: db.works.filter((w: any) => w.name.toLowerCase().includes(q)).map((w: any) => ({ ...w, categoryName: db.categories.find((c: any) => c.id === w.categoryId)?.name })),
      employees: db.employees.filter((e: any) => e.user.fullName.toLowerCase().includes(q)).map((e: any) => ({ id: e.id, fullName: e.user.fullName, position: e.position })),
    } as T;
  }
  if (pathname === '/search/filters' && method === 'GET') return db.savedFilters as T;
  if (pathname === '/search/filters' && method === 'POST') {
    const f = { id: uid(), ...body, filterJson: body.filter };
    db.savedFilters.push(f);
    saveDb(db);
    return f as T;
  }
  if (pathname === '/audit') return { items: db.auditLogs, total: db.auditLogs.length } as T;
  if (pathname === '/backups' && method === 'GET') return db.backups as T;
  if (pathname === '/backups/create' && method === 'POST') {
    const b = { id: uid(), fileName: `dentallab-snapshot-${new Date().toISOString().slice(0, 10)}.json`, fileSize: JSON.stringify(db).length, triggerType: 'manual', createdAt: new Date().toISOString() };
    db.backups.unshift(b);
    saveDb(db);
    return b as T;
  }

  return { ok: true } as T;
}
