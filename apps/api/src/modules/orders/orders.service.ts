import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DEFAULT_LAB_SETTINGS, PERMISSIONS, REALTIME_EVENTS } from '@dentallab/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { FormulasService } from '../formulas/formulas.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { newId } from '../../common/crypto';
import { round2, toNum } from '../../common/decimal';
import type { AuthContext } from '../../common/auth.types';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly formulas: FormulasService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeGateway,
    private readonly notifications: NotificationsService,
  ) {}

  private sanitizeOrderForRole(order: any, auth: AuthContext) {
    const canSeeFinancials = auth.permissions.has(PERMISSIONS.ORDERS_VIEW_FINANCIALS);
    const isDoctor = auth.roleCode === 'DOCTOR';
    const canSeeOwnSalary =
      auth.permissions.has(PERMISSIONS.SALARIES_VIEW_ALL) ||
      (auth.permissions.has(PERMISSIONS.SALARIES_VIEW_OWN) &&
        order.technicianId === auth.memberId);

    return {
      ...order,
      autoDoctorPrice: canSeeFinancials || isDoctor ? toNum(order.autoDoctorPrice || order.totalDoctorPrice) : null,
      discountType: order.discountType || 'none',
      discountValue: canSeeFinancials || isDoctor ? toNum(order.discountValue) : null,
      discountAmount: canSeeFinancials || isDoctor ? toNum(order.discountAmount) : null,
      surchargeType: order.surchargeType || 'none',
      surchargeValue: canSeeFinancials || isDoctor ? toNum(order.surchargeValue) : null,
      surchargeAmount: canSeeFinancials || isDoctor ? toNum(order.surchargeAmount) : null,
      manualTotalPrice:
        (canSeeFinancials || isDoctor) && order.manualTotalPrice != null ? toNum(order.manualTotalPrice) : null,
      isManualTotalPrice: Boolean(order.isManualTotalPrice),
      priceAdjustmentReason: canSeeFinancials || isDoctor ? order.priceAdjustmentReason || null : null,
      totalDoctorPrice: canSeeFinancials || isDoctor ? toNum(order.totalDoctorPrice) : null,
      totalTechPay: canSeeFinancials || canSeeOwnSalary ? toNum(order.totalTechPay) : null,
      totalMaterialCost: canSeeFinancials ? toNum(order.totalMaterialCost) : null,
      labProfit: canSeeFinancials ? toNum(order.labProfit) : null,
      paidAmount: canSeeFinancials || isDoctor ? toNum(order.paidAmount) : null,
      debtAmount:
        canSeeFinancials || isDoctor
          ? round2(Math.max(0, toNum(order.totalDoctorPrice) - toNum(order.paidAmount)))
          : null,
      items: (order.items || []).map((it: any) => ({
        ...it,
        quantity: toNum(it.quantity),
        unitDoctorPrice: canSeeFinancials || isDoctor ? toNum(it.unitDoctorPrice) : null,
        unitTechPay: canSeeFinancials || canSeeOwnSalary ? toNum(it.unitTechPay) : null,
        unitMaterialCost: canSeeFinancials ? toNum(it.unitMaterialCost) : null,
        lineDoctorTotal: canSeeFinancials || isDoctor ? toNum(it.lineDoctorTotal) : null,
        lineTechTotal: canSeeFinancials || canSeeOwnSalary ? toNum(it.lineTechTotal) : null,
        lineMaterialTotal: canSeeFinancials ? toNum(it.lineMaterialTotal) : null,
        lineLabProfit: canSeeFinancials ? toNum(it.lineLabProfit) : null,
        toothCodes: Array.isArray(it.toothCodesJson) ? it.toothCodesJson : [],
      })),
      comments: (order.comments || []).filter((c: any) => !(isDoctor && c.isInternal)),
    };
  }

  // ---- STATUSES ----
  async listStatuses(laboratoryId: string) {
    return this.prisma.orderStatus.findMany({
      where: { laboratoryId },
      include: { _count: { select: { orders: { where: { deletedAt: null } } } } },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async createStatus(auth: AuthContext, body: any) {
    if (!body.name?.trim()) throw new BadRequestException('Status name is required');
    const maxSort = await this.prisma.orderStatus.aggregate({
      where: { laboratoryId: auth.laboratoryId },
      _max: { sortOrder: true },
    });
    const code = (body.code || body.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_')).slice(0, 24) || `ST_${Date.now()}`;
    const created = await this.prisma.orderStatus.create({
      data: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        code,
        name: body.name.trim(),
        color: body.color || '#3B82F6',
        sortOrder: body.sortOrder ?? (maxSort._max.sortOrder ?? -1) + 1,
        isInitial: Boolean(body.isInitial),
        isFinal: Boolean(body.isFinal),
        isCancelled: Boolean(body.isCancelled),
        triggersPayrollAccrual: Boolean(body.triggersPayrollAccrual),
        allowedNextIdsJson: body.allowedNextIds || [],
        notifyRolesJson: body.notifyRoles || [],
      },
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.SETTINGS_UPDATED, { section: 'statuses' });
    return created;
  }

  async updateStatus(auth: AuthContext, id: string, body: any) {
    const existing = await this.prisma.orderStatus.findFirst({
      where: { id, laboratoryId: auth.laboratoryId },
    });
    if (!existing) throw new NotFoundException('Status not found');
    const updated = await this.prisma.orderStatus.update({
      where: { id },
      data: {
        ...(body.name ? { name: body.name.trim() } : {}),
        ...(body.color ? { color: body.color } : {}),
        ...(body.sortOrder !== undefined ? { sortOrder: Number(body.sortOrder) } : {}),
        ...(body.isInitial !== undefined ? { isInitial: Boolean(body.isInitial) } : {}),
        ...(body.isFinal !== undefined ? { isFinal: Boolean(body.isFinal) } : {}),
        ...(body.isCancelled !== undefined ? { isCancelled: Boolean(body.isCancelled) } : {}),
        ...(body.triggersPayrollAccrual !== undefined ? { triggersPayrollAccrual: Boolean(body.triggersPayrollAccrual) } : {}),
        ...(body.allowedNextIds !== undefined ? { allowedNextIdsJson: body.allowedNextIds } : {}),
        ...(body.notifyRoles !== undefined ? { notifyRolesJson: body.notifyRoles } : {}),
      },
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.SETTINGS_UPDATED, { section: 'statuses' });
    return updated;
  }

  async deleteStatus(auth: AuthContext, id: string) {
    const existing = await this.prisma.orderStatus.findFirst({
      where: { id, laboratoryId: auth.laboratoryId },
      include: { _count: { select: { orders: { where: { deletedAt: null } } } } },
    });
    if (!existing) throw new NotFoundException('Status not found');
    if (existing._count.orders > 0) {
      throw new BadRequestException('Є наряди з цим статусом. Спочатку змініть їх статус.');
    }
    await this.prisma.orderStatus.delete({ where: { id } });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.SETTINGS_UPDATED, { section: 'statuses' });
    return { ok: true };
  }

  // ---- TEMPLATES ----
  async listTemplates(laboratoryId: string) {
    return this.prisma.orderTemplate.findMany({
      where: { laboratoryId },
      orderBy: { name: 'asc' },
    });
  }

  async createTemplate(auth: AuthContext, body: any) {
    if (!body.name?.trim()) throw new BadRequestException('Template name is required');
    return this.prisma.orderTemplate.create({
      data: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        name: body.name.trim(),
        description: body.description || null,
        defaultPriority: body.defaultPriority || 'normal',
        defaultDueDays: Number(body.defaultDueDays) || 5,
        itemsJson: body.items || [],
        teethJson: body.teeth || [],
        notes: body.notes || null,
      },
    });
  }

  async deleteTemplate(auth: AuthContext, id: string) {
    await this.prisma.orderTemplate.deleteMany({
      where: { id, laboratoryId: auth.laboratoryId },
    });
    return { ok: true };
  }

  // ---- ORDERS ----
  async listOrders(auth: AuthContext, query: any) {
    const where: any = { laboratoryId: auth.laboratoryId, deletedAt: null };

    // Strict RBAC scope enforcement
    if (!auth.permissions.has(PERMISSIONS.ORDERS_VIEW_ALL)) {
      if (auth.roleCode === 'DOCTOR' && auth.doctorProfileId) {
        where.doctorId = auth.doctorProfileId;
      } else {
        where.technicianId = auth.memberId;
      }
    }

    if (query.statusId && query.statusId !== 'all') where.statusId = query.statusId;
    if (query.doctorId && query.doctorId !== 'all') where.doctorId = query.doctorId;
    if (query.technicianId && query.technicianId !== 'all') where.technicianId = query.technicianId;
    if (query.priority && query.priority !== 'all') where.priority = query.priority;
    if (query.paymentStatus && query.paymentStatus !== 'all') where.paymentStatus = query.paymentStatus;
    if (query.overdue === 'true') {
      where.dueDate = { lt: new Date() };
      where.status = { isFinal: false, isCancelled: false };
    }
    if (query.from || query.to) {
      where.createdAt = {};
      if (query.from) where.createdAt.gte = new Date(query.from);
      if (query.to) where.createdAt.lte = new Date(query.to);
    }
    if (query.tooth) {
      where.teeth = { some: { toothCode: query.tooth } };
    }
    if (query.search) {
      const s = String(query.search).trim();
      where.OR = [
        { orderNumber: { contains: s, mode: 'insensitive' } },
        { patientName: { contains: s, mode: 'insensitive' } },
        { comment: { contains: s, mode: 'insensitive' } },
        { doctor: { fullName: { contains: s, mode: 'insensitive' } } },
        { doctor: { clinicName: { contains: s, mode: 'insensitive' } } },
        { items: { some: { titleSnapshot: { contains: s, mode: 'insensitive' } } } },
        { teeth: { some: { toothCode: { contains: s } } } },
      ];
    }

    const sortBy = query.sortBy || 'createdAt';
    const sortDir = query.sortDir === 'asc' ? 'asc' : 'desc';
    const allowedSorts = ['createdAt', 'issuedDate', 'dueDate', 'orderNumber', 'totalDoctorPrice', 'priority'];
    const orderBy: any = allowedSorts.includes(sortBy)
      ? { [sortBy]: sortDir }
      : { createdAt: 'desc' };

    const orders = await this.prisma.order.findMany({
      where,
      include: {
        doctor: { select: { id: true, fullName: true, clinicName: true, phone: true, avatarUrl: true } },
        patient: { select: { id: true, fullName: true, phone: true, age: true, avatarUrl: true } },
        technician: { include: { user: { select: { id: true, fullName: true } } } },
        status: true,
        teeth: true,
        items: {
          include: {
            workItem: { select: { id: true, code: true, defaultColor: true, categoryId: true } },
          },
        },
        _count: { select: { attachments: true, comments: true } },
      },
      orderBy,
      take: Math.min(200, Number(query.limit) || 100),
    });

    return orders.map((o) => this.sanitizeOrderForRole(o, auth));
  }

  async getById(auth: AuthContext, id: string) {
    const order = await this.prisma.order.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
      include: {
        doctor: true,
        patient: true,
        technician: { include: { user: { select: { id: true, fullName: true, phone: true } } } },
        status: true,
        teeth: { orderBy: { toothCode: 'asc' } },
        items: {
          include: {
            workItem: { include: { category: { select: { id: true, name: true, color: true } } } },
            assignedTechnician: { include: { user: { select: { id: true, fullName: true } } } },
          },
          orderBy: { createdAt: 'asc' },
        },
        attachments: {
          include: { uploadedBy: { select: { id: true, fullName: true } } },
          orderBy: { createdAt: 'desc' },
        },
        comments: {
          include: { author: { select: { id: true, fullName: true } } },
          orderBy: { createdAt: 'asc' },
        },
        history: {
          include: { actor: { select: { id: true, fullName: true } } },
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
        payments: { orderBy: { paidAt: 'desc' } },
      },
    });

    if (!order) throw new NotFoundException('Наряд не знайдено');

    if (!auth.permissions.has(PERMISSIONS.ORDERS_VIEW_ALL)) {
      if (auth.roleCode === 'DOCTOR' && order.doctorId !== auth.doctorProfileId) {
        throw new ForbiddenException('Немає доступу до цього наряду');
      }
      if (auth.roleCode === 'TECHNICIAN' && order.technicianId !== auth.memberId) {
        throw new ForbiddenException('Немає доступу до цього наряду');
      }
    }

    return this.sanitizeOrderForRole(order, auth);
  }

  private async generateOrderNumber(laboratoryId: string): Promise<string> {
    const lab = await this.prisma.laboratory.findUnique({ where: { id: laboratoryId } });
    const cfg = { ...DEFAULT_LAB_SETTINGS, ...((lab?.settingsJson as any) || {}) };
    const seq = Number(cfg.nextOrderSequence) || 1;
    const prefix = (cfg.orderNumberPrefix || 'DL').trim();
    const pad = Math.max(2, Math.min(8, Number(cfg.orderNumberPadding) || 4));
    const year = new Date().getFullYear();

    await this.prisma.laboratory.update({
      where: { id: laboratoryId },
      data: {
        settingsJson: { ...cfg, nextOrderSequence: seq + 1 } as any,
      },
    });

    const seqStr = String(seq).padStart(pad, '0');
    return cfg.orderNumberIncludeYear ? `${prefix}-${year}-${seqStr}` : `${prefix}-${seqStr}`;
  }

  async createOrder(auth: AuthContext, body: any) {
    const doctorId =
      auth.roleCode === 'DOCTOR' && auth.doctorProfileId ? auth.doctorProfileId : body.doctorId;

    if (!doctorId) throw new BadRequestException('Необхідно вказати лікаря');
    if (!body.patientName?.trim()) throw new BadRequestException('Необхідно вказати ПІБ пацієнта');

    const lab = await this.prisma.laboratory.findUnique({ where: { id: auth.laboratoryId } });
    const cfg = { ...DEFAULT_LAB_SETTINGS, ...((lab?.settingsJson as any) || {}) };

    let statusId = body.statusId;
    if (!statusId) {
      const initStatus = await this.prisma.orderStatus.findFirst({
        where: { laboratoryId: auth.laboratoryId },
        orderBy: [{ isInitial: 'desc' }, { sortOrder: 'asc' }],
      });
      if (!initStatus) throw new BadRequestException('Order statuses not configured');
      statusId = initStatus.id;
    }

    const canOverridePrice = auth.permissions.has(PERMISSIONS.ORDERS_OVERRIDE_PRICE);
    const rawItems: any[] = Array.isArray(body.items) ? body.items : [];
    const discountType = canOverridePrice && body.discountType ? body.discountType : 'none';
    const discountValue = canOverridePrice ? Math.max(0, Number(body.discountValue) || 0) : 0;
    const surchargeType = canOverridePrice && body.surchargeType ? body.surchargeType : 'none';
    const surchargeValue = canOverridePrice ? Math.max(0, Number(body.surchargeValue) || 0) : 0;
    const manualTotalPrice =
      canOverridePrice && body.manualTotalPrice !== undefined && body.manualTotalPrice !== null && body.manualTotalPrice !== ''
        ? Math.max(0, Number(body.manualTotalPrice))
        : null;
    const priceAdjustmentReason =
      canOverridePrice && body.priceAdjustmentReason ? String(body.priceAdjustmentReason).trim() : null;

    const pricing = await this.formulas.simulate(auth.laboratoryId, {
      doctorId,
      technicianId: body.technicianId || null,
      priority: body.priority || 'normal',
      discountType,
      discountValue,
      surchargeType,
      surchargeValue,
      manualTotalPrice,
      items: rawItems.map((it) => ({
        workItemId: it.workItemId,
        quantity: Number(it.quantity) || 1,
        teethCount: Array.isArray(it.toothCodes) ? it.toothCodes.length || Number(it.quantity) || 1 : Number(it.quantity) || 1,
        manualDoctorPrice: canOverridePrice && it.manualDoctorPrice != null ? Number(it.manualDoctorPrice) : null,
        manualTechPay: canOverridePrice && it.manualTechPay != null ? Number(it.manualTechPay) : null,
        manualMaterialCost: canOverridePrice && it.manualMaterialCost != null ? Number(it.manualMaterialCost) : null,
      })),
    });

    const workIds = rawItems.map((i) => i.workItemId).filter(Boolean);
    const workCatalog = await this.prisma.workItem.findMany({
      where: { laboratoryId: auth.laboratoryId, id: { in: workIds } },
    });
    const workMap = new Map(workCatalog.map((w) => [w.id, w]));

    const orderNumber = body.orderNumber?.trim() || (await this.generateOrderNumber(auth.laboratoryId));
    const issuedDate = body.issuedDate ? new Date(body.issuedDate) : new Date();
    const dueDate = body.dueDate
      ? new Date(body.dueDate)
      : new Date(issuedDate.getTime() + (Number(cfg.defaultDueDays) || 5) * 86400000);

    const orderId = newId();
    const teethInput: any[] = Array.isArray(body.teeth) ? body.teeth : [];

    // Resolve or auto-create Patient CRM record so duplicates are avoided
    let resolvedPatientId: string | null = body.patientId || null;
    if (!resolvedPatientId && body.patientName?.trim()) {
      const existingPatient = await this.prisma.patient.findFirst({
        where: {
          laboratoryId: auth.laboratoryId,
          deletedAt: null,
          fullName: { equals: body.patientName.trim(), mode: 'insensitive' },
        },
      });
      if (existingPatient) {
        resolvedPatientId = existingPatient.id;
      } else {
        const createdPatient = await this.prisma.patient.create({
          data: {
            id: newId(),
            laboratoryId: auth.laboratoryId,
            doctorId,
            fullName: body.patientName.trim(),
            age: body.patientAge ? Number(body.patientAge) : null,
            gender: body.patientGender || null,
            defaultShade: body.toothShade || null,
          },
        });
        resolvedPatientId = createdPatient.id;
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.order.create({
        data: {
          id: orderId,
          laboratoryId: auth.laboratoryId,
          orderNumber,
          doctorId,
          patientId: resolvedPatientId,
          patientName: body.patientName.trim(),
          patientAge: body.patientAge ? Number(body.patientAge) : null,
          patientGender: body.patientGender || null,
          toothShade: body.toothShade || null,
          technicianId: body.technicianId || null,
          statusId,
          priority: body.priority || 'normal',
          issuedDate,
          dueDate,
          comment: body.comment || null,
          currency: body.currency || lab?.defaultCurrency || 'UAH',
          autoDoctorPrice: pricing.autoDoctorPrice,
          discountType,
          discountValue,
          discountAmount: pricing.discountAmount,
          surchargeType,
          surchargeValue,
          surchargeAmount: pricing.surchargeAmount,
          manualTotalPrice: pricing.isManualTotalPrice ? pricing.totalDoctorPrice : null,
          isManualTotalPrice: pricing.isManualTotalPrice,
          priceAdjustmentReason,
          totalDoctorPrice: pricing.totalDoctorPrice,
          totalTechPay: pricing.totalTechPay,
          totalMaterialCost: pricing.totalMaterialCost,
          labProfit: pricing.labProfit,
          appliedRulesJson: pricing.orderLevelRules as any,
        },
      });

      for (let i = 0; i < rawItems.length; i++) {
        const raw = rawItems[i];
        const calc = pricing.items[i];
        const work = workMap.get(raw.workItemId);
        await tx.orderItem.create({
          data: {
            id: newId(),
            orderId,
            workItemId: raw.workItemId || null,
            titleSnapshot: raw.titleSnapshot || work?.name || 'Робота',
            unit: work?.unit || raw.unit || 'tooth',
            quantity: calc.quantity,
            toothCodesJson: Array.isArray(raw.toothCodes) ? raw.toothCodes : [],
            unitDoctorPrice: calc.unitDoctorPrice,
            unitTechPay: calc.unitTechPay,
            unitMaterialCost: calc.unitMaterialCost,
            isManualPrice: Boolean(raw.manualDoctorPrice != null || raw.manualTechPay != null),
            appliedRulesJson: calc.appliedRules as any,
            lineDoctorTotal: calc.lineDoctorTotal,
            lineTechTotal: calc.lineTechTotal,
            lineMaterialTotal: calc.lineMaterialTotal,
            lineLabProfit: calc.lineLabProfit,
            assignedTechnicianId: raw.assignedTechnicianId || body.technicianId || null,
            notes: raw.notes || null,
          },
        });
      }

      for (const t of teethInput) {
        if (!t.toothCode) continue;
        await tx.orderTooth.create({
          data: {
            id: newId(),
            orderId,
            toothCode: String(t.toothCode),
            dentition: t.dentition || 'permanent',
            state: t.state || 'present',
            colorHex: t.colorHex || null,
            comment: t.comment || null,
          },
        });
      }

      await tx.orderHistory.create({
        data: {
          id: newId(),
          orderId,
          actorId: auth.userId,
          action: 'ORDER_CREATED',
          changesJson: {
            orderNumber,
            patientName: body.patientName.trim(),
            issuedDate: issuedDate.toISOString(),
            dueDate: dueDate.toISOString(),
            initialAutoPrice: pricing.autoDoctorPrice,
            totalDoctorPrice: pricing.totalDoctorPrice,
            discountAmount: pricing.discountAmount,
            surchargeAmount: pricing.surchargeAmount,
            isManualTotalPrice: pricing.isManualTotalPrice,
            priceAdjustmentReason,
          },
        },
      });

      if (pricing.isManualTotalPrice || pricing.discountAmount > 0 || pricing.surchargeAmount > 0) {
        await tx.orderHistory.create({
          data: {
            id: newId(),
            orderId,
            actorId: auth.userId,
            action: 'PRICE_ADJUSTED',
            changesJson: {
              initialAutoPrice: pricing.autoDoctorPrice,
              newTotalPrice: pricing.totalDoctorPrice,
              discountAmount: pricing.discountAmount,
              surchargeAmount: pricing.surchargeAmount,
              isManualTotalPrice: pricing.isManualTotalPrice,
              reason: priceAdjustmentReason,
            },
          },
        });
      }
    });

    // Optional automatic inventory consumption based on material recipes
    if (cfg.autoConsumeInventoryOnOrder && rawItems.length > 0) {
      await this.consumeMaterialsForOrder(auth, orderId);
    }

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'orders',
      action: 'ORDER_CREATED',
      entityType: 'order',
      entityId: orderId,
      after: { orderNumber, patientName: body.patientName, totalDoctorPrice: pricing.totalDoctorPrice },
    });

    if (cfg.notifications?.newOrder) {
      await this.notifications.notifyLabRoles({
        laboratoryId: auth.laboratoryId,
        roleCodes: ['OWNER', 'ADMIN'],
        excludeUserId: auth.userId,
        eventType: 'new_order',
        title: `Новий наряд ${orderNumber}`,
        body: `Пацієнт: ${body.patientName.trim()} (${pricing.totalDoctorPrice} ${lab?.defaultCurrency || 'UAH'})`,
        entityType: 'order',
        entityId: orderId,
      });
    }

    const fullOrder = await this.getById(auth, orderId);
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.ORDER_CREATED, { id: orderId, orderNumber });
    return fullOrder;
  }

  private async consumeMaterialsForOrder(auth: AuthContext, orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order || order.inventoryConsumed) return;

    const workIds = order.items.map((i) => i.workItemId).filter((x): x is string => Boolean(x));
    if (workIds.length === 0) return;

    const links = await this.prisma.workItemMaterial.findMany({
      where: { workItemId: { in: workIds } },
      include: { material: true },
    });
    if (links.length === 0) return;

    await this.prisma.$transaction(async (tx) => {
      for (const item of order.items) {
        const itemLinks = links.filter((l) => l.workItemId === item.workItemId);
        for (const link of itemLinks) {
          const consumeQty = round2(toNum(link.quantityPerUnit) * toNum(item.quantity));
          if (consumeQty <= 0) continue;
          const unitCost = toNum(link.material.purchasePrice);
          const updatedMat = await tx.material.update({
            where: { id: link.materialId },
            data: { quantityOnHand: { decrement: consumeQty } },
          });
          await tx.materialMovement.create({
            data: {
              id: newId(),
              laboratoryId: auth.laboratoryId,
              materialId: link.materialId,
              orderId,
              type: 'consumption',
              quantityDelta: -consumeQty,
              unitCost,
              totalCost: round2(consumeQty * unitCost),
              note: `Автосписання по наряду ${order.orderNumber}`,
              actorId: auth.userId,
            },
          });
          if (toNum(updatedMat.quantityOnHand) <= toNum(updatedMat.minQuantity)) {
            await this.notifications.notifyLabRoles({
              laboratoryId: auth.laboratoryId,
              roleCodes: ['OWNER', 'ADMIN'],
              eventType: 'low_stock',
              title: `Низький залишок: ${updatedMat.name}`,
              body: `Залишок ${toNum(updatedMat.quantityOnHand)} ${updatedMat.unit} (мінімум ${toNum(updatedMat.minQuantity)})`,
              entityType: 'material',
              entityId: updatedMat.id,
            });
          }
        }
      }
      await tx.order.update({ where: { id: orderId }, data: { inventoryConsumed: true } });
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.INVENTORY_UPDATED, {});
  }

  async updateOrder(auth: AuthContext, id: string, body: any) {
    const existing = await this.prisma.order.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
      include: { status: true, items: true, teeth: true },
    });
    if (!existing) throw new NotFoundException('Наряд не знайдено');

    if (body.version != null && Number(body.version) !== existing.version) {
      throw new ConflictException(
        'Наряд був змінений на іншому пристрої. Оновіть сторінку для отримання актуальної версії.',
      );
    }

    const lab = await this.prisma.laboratory.findUnique({ where: { id: auth.laboratoryId } });
    const cfg = { ...DEFAULT_LAB_SETTINGS, ...((lab?.settingsJson as any) || {}) };
    if (existing.status.isFinal && !cfg.allowOrderEditAfterDelivered && auth.roleCode !== 'OWNER') {
      throw new ForbiddenException('Редагування виданого наряду заборонено налаштуваннями');
    }

    const doctorId = body.doctorId || existing.doctorId;
    const technicianId = body.technicianId !== undefined ? body.technicianId : existing.technicianId;
    const priority = body.priority || existing.priority;

    const canOverridePrice = auth.permissions.has(PERMISSIONS.ORDERS_OVERRIDE_PRICE);
    const hasItemsUpdate = Array.isArray(body.items);
    const hasPriceAdjustmentUpdate =
      canOverridePrice &&
      (body.discountType !== undefined ||
        body.discountValue !== undefined ||
        body.surchargeType !== undefined ||
        body.surchargeValue !== undefined ||
        body.manualTotalPrice !== undefined ||
        body.priceAdjustmentReason !== undefined);

    const nextDiscountType =
      canOverridePrice && body.discountType !== undefined ? body.discountType : existing.discountType || 'none';
    const nextDiscountValue =
      canOverridePrice && body.discountValue !== undefined
        ? Math.max(0, Number(body.discountValue) || 0)
        : toNum(existing.discountValue);
    const nextSurchargeType =
      canOverridePrice && body.surchargeType !== undefined ? body.surchargeType : existing.surchargeType || 'none';
    const nextSurchargeValue =
      canOverridePrice && body.surchargeValue !== undefined
        ? Math.max(0, Number(body.surchargeValue) || 0)
        : toNum(existing.surchargeValue);
    const nextManualTotalPrice =
      canOverridePrice && body.manualTotalPrice !== undefined
        ? body.manualTotalPrice === null || body.manualTotalPrice === ''
          ? null
          : Math.max(0, Number(body.manualTotalPrice))
        : existing.manualTotalPrice != null
          ? toNum(existing.manualTotalPrice)
          : null;
    const nextPriceAdjustmentReason =
      canOverridePrice && body.priceAdjustmentReason !== undefined
        ? body.priceAdjustmentReason
          ? String(body.priceAdjustmentReason).trim()
          : null
        : existing.priceAdjustmentReason;

    let totalsUpdate: any = {};
    let calculatedPricing: any = null;
    let workMap = new Map<string, any>();

    if (hasItemsUpdate || hasPriceAdjustmentUpdate) {
      const rawItems = hasItemsUpdate
        ? (body.items as any[])
        : existing.items.map((it) => ({
            workItemId: it.workItemId,
            quantity: toNum(it.quantity),
            toothCodes: Array.isArray(it.toothCodesJson) ? it.toothCodesJson : [],
            manualDoctorPrice: it.isManualPrice ? toNum(it.unitDoctorPrice) : null,
            manualTechPay: null,
            manualMaterialCost: null,
          }));

      calculatedPricing = await this.formulas.simulate(auth.laboratoryId, {
        doctorId,
        technicianId: technicianId || null,
        priority,
        discountType: nextDiscountType as any,
        discountValue: nextDiscountValue,
        surchargeType: nextSurchargeType as any,
        surchargeValue: nextSurchargeValue,
        manualTotalPrice: nextManualTotalPrice,
        items: rawItems.map((it) => ({
          workItemId: it.workItemId,
          quantity: Number(it.quantity) || 1,
          teethCount: Array.isArray(it.toothCodes) ? it.toothCodes.length || Number(it.quantity) || 1 : Number(it.quantity) || 1,
          manualDoctorPrice: canOverridePrice && it.manualDoctorPrice != null ? Number(it.manualDoctorPrice) : null,
          manualTechPay: canOverridePrice && it.manualTechPay != null ? Number(it.manualTechPay) : null,
          manualMaterialCost: canOverridePrice && it.manualMaterialCost != null ? Number(it.manualMaterialCost) : null,
        })),
      });
      if (hasItemsUpdate) {
        const workIds = rawItems.map((i) => i.workItemId).filter(Boolean);
        const works = await this.prisma.workItem.findMany({
          where: { laboratoryId: auth.laboratoryId, id: { in: workIds } },
        });
        workMap = new Map(works.map((w) => [w.id, w]));
      }

      const paid = toNum(existing.paidAmount);
      const nextTotal = calculatedPricing.totalDoctorPrice;
      const nextPayStatus =
        paid <= 0 ? 'unpaid' : paid > nextTotal ? 'overpaid' : paid >= nextTotal ? 'paid' : 'partial';

      totalsUpdate = {
        autoDoctorPrice: calculatedPricing.autoDoctorPrice,
        discountType: nextDiscountType,
        discountValue: nextDiscountValue,
        discountAmount: calculatedPricing.discountAmount,
        surchargeType: nextSurchargeType,
        surchargeValue: nextSurchargeValue,
        surchargeAmount: calculatedPricing.surchargeAmount,
        manualTotalPrice: calculatedPricing.isManualTotalPrice ? calculatedPricing.totalDoctorPrice : null,
        isManualTotalPrice: calculatedPricing.isManualTotalPrice,
        priceAdjustmentReason: nextPriceAdjustmentReason,
        totalDoctorPrice: nextTotal,
        totalTechPay: calculatedPricing.totalTechPay,
        totalMaterialCost: calculatedPricing.totalMaterialCost,
        labProfit: calculatedPricing.labProfit,
        paymentStatus: nextPayStatus,
        appliedRulesJson: calculatedPricing.orderLevelRules,
      };
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id },
        data: {
          doctorId,
          ...(body.patientId !== undefined ? { patientId: body.patientId || null } : {}),
          ...(body.patientName ? { patientName: body.patientName.trim() } : {}),
          ...(body.patientAge !== undefined ? { patientAge: body.patientAge ? Number(body.patientAge) : null } : {}),
          ...(body.patientGender !== undefined ? { patientGender: body.patientGender } : {}),
          ...(body.toothShade !== undefined ? { toothShade: body.toothShade } : {}),
          technicianId: technicianId || null,
          ...(body.statusId ? { statusId: body.statusId } : {}),
          priority,
          ...(body.issuedDate ? { issuedDate: new Date(body.issuedDate) } : {}),
          ...(body.dueDate ? { dueDate: new Date(body.dueDate) } : {}),
          ...(body.comment !== undefined ? { comment: body.comment } : {}),
          ...totalsUpdate,
          version: { increment: 1 },
        },
      });

      if (hasItemsUpdate && calculatedPricing) {
        await tx.orderItem.deleteMany({ where: { orderId: id } });
        const rawItems = body.items as any[];
        for (let i = 0; i < rawItems.length; i++) {
          const raw = rawItems[i];
          const calc = calculatedPricing.items[i];
          const work = workMap.get(raw.workItemId);
          await tx.orderItem.create({
            data: {
              id: newId(),
              orderId: id,
              workItemId: raw.workItemId || null,
              titleSnapshot: raw.titleSnapshot || work?.name || 'Робота',
              unit: work?.unit || raw.unit || 'tooth',
              quantity: calc.quantity,
              toothCodesJson: Array.isArray(raw.toothCodes) ? raw.toothCodes : [],
              unitDoctorPrice: calc.unitDoctorPrice,
              unitTechPay: calc.unitTechPay,
              unitMaterialCost: calc.unitMaterialCost,
              isManualPrice: Boolean(raw.manualDoctorPrice != null || raw.manualTechPay != null),
              appliedRulesJson: calc.appliedRules as any,
              lineDoctorTotal: calc.lineDoctorTotal,
              lineTechTotal: calc.lineTechTotal,
              lineMaterialTotal: calc.lineMaterialTotal,
              lineLabProfit: calc.lineLabProfit,
              assignedTechnicianId: raw.assignedTechnicianId || technicianId || null,
              notes: raw.notes || null,
            },
          });
        }
      }

      if (Array.isArray(body.teeth)) {
        await tx.orderTooth.deleteMany({ where: { orderId: id } });
        for (const t of body.teeth) {
          if (!t.toothCode) continue;
          await tx.orderTooth.create({
            data: {
              id: newId(),
              orderId: id,
              toothCode: String(t.toothCode),
              dentition: t.dentition || 'permanent',
              state: t.state || 'present',
              colorHex: t.colorHex || null,
              comment: t.comment || null,
            },
          });
        }
      }

      const prevTotal = toNum(existing.totalDoctorPrice);
      const nextTotal = totalsUpdate.totalDoctorPrice ?? prevTotal;
      const nextAuto = totalsUpdate.autoDoctorPrice ?? toNum(existing.autoDoctorPrice || existing.totalDoctorPrice);

      await tx.orderHistory.create({
        data: {
          id: newId(),
          orderId: id,
          actorId: auth.userId,
          action: 'ORDER_UPDATED',
          changesJson: {
            patientName: body.patientName ?? existing.patientName,
            priority,
            previousTotalPrice: prevTotal,
            initialAutoPrice: nextAuto,
            totalDoctorPrice: nextTotal,
            isManualTotalPrice: totalsUpdate.isManualTotalPrice ?? existing.isManualTotalPrice,
          },
        },
      });

      if (
        totalsUpdate.totalDoctorPrice !== undefined &&
        (prevTotal !== nextTotal ||
          Boolean(totalsUpdate.isManualTotalPrice) !== Boolean(existing.isManualTotalPrice) ||
          toNum(existing.discountAmount) !== (totalsUpdate.discountAmount ?? 0) ||
          toNum(existing.surchargeAmount) !== (totalsUpdate.surchargeAmount ?? 0))
      ) {
        await tx.orderHistory.create({
          data: {
            id: newId(),
            orderId: id,
            actorId: auth.userId,
            action: 'PRICE_ADJUSTED',
            changesJson: {
              previousTotalPrice: prevTotal,
              initialAutoPrice: nextAuto,
              newTotalPrice: nextTotal,
              discountAmount: totalsUpdate.discountAmount ?? 0,
              surchargeAmount: totalsUpdate.surchargeAmount ?? 0,
              isManualTotalPrice: Boolean(totalsUpdate.isManualTotalPrice),
              reason: totalsUpdate.priceAdjustmentReason || null,
            },
          },
        });
      }
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'orders',
      action: 'ORDER_UPDATED',
      entityType: 'order',
      entityId: id,
      before: { statusId: existing.statusId, totalDoctorPrice: toNum(existing.totalDoctorPrice) },
      after: { statusId: body.statusId ?? existing.statusId, totalDoctorPrice: totalsUpdate.totalDoctorPrice ?? toNum(existing.totalDoctorPrice) },
    });

    if (body.statusId && body.statusId !== existing.statusId) {
      await this.handleStatusSideEffects(auth, id, body.statusId);
    }

    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.ORDER_UPDATED, { id });
    return this.getById(auth, id);
  }

  async changeStatus(auth: AuthContext, id: string, statusId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
      include: { status: true },
    });
    if (!order) throw new NotFoundException('Наряд не знайдено');

    if (!auth.permissions.has(PERMISSIONS.ORDERS_VIEW_ALL) && auth.roleCode === 'TECHNICIAN') {
      if (order.technicianId !== auth.memberId) {
        throw new ForbiddenException('Ви можете змінювати статус лише власних нарядів');
      }
    }

    const nextStatus = await this.prisma.orderStatus.findFirst({
      where: { id: statusId, laboratoryId: auth.laboratoryId },
    });
    if (!nextStatus) throw new NotFoundException('Статус не знайдено');

    const allowedNext = Array.isArray(order.status.allowedNextIdsJson)
      ? (order.status.allowedNextIdsJson as string[])
      : [];
    if (allowedNext.length > 0 && !allowedNext.includes(statusId) && auth.roleCode !== 'OWNER') {
      throw new BadRequestException(
        `Перехід зі статусу «${order.status.name}» у «${nextStatus.name}» заборонено правилами`,
      );
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id },
        data: {
          statusId,
          version: { increment: 1 },
          ...(nextStatus.triggersPayrollAccrual && !order.completedAt ? { completedAt: now } : {}),
          ...(nextStatus.isFinal ? { deliveredAt: now } : {}),
        },
      });
      await tx.orderHistory.create({
        data: {
          id: newId(),
          orderId: id,
          actorId: auth.userId,
          action: 'STATUS_CHANGED',
          changesJson: { from: order.status.name, to: nextStatus.name },
        },
      });
    });

    await this.handleStatusSideEffects(auth, id, statusId);
    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'orders',
      action: 'STATUS_CHANGED',
      entityType: 'order',
      entityId: id,
      before: { status: order.status.name },
      after: { status: nextStatus.name },
    });

    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.ORDER_UPDATED, { id, statusId });
    return this.getById(auth, id);
  }

  private async handleStatusSideEffects(auth: AuthContext, orderId: string, statusId: string) {
    const [order, status, lab] = await Promise.all([
      this.prisma.order.findUnique({
        where: { id: orderId },
        include: { technician: { include: { user: true } } },
      }),
      this.prisma.orderStatus.findUnique({ where: { id: statusId } }),
      this.prisma.laboratory.findUnique({ where: { id: auth.laboratoryId } }),
    ]);
    if (!order || !status) return;
    const cfg = { ...DEFAULT_LAB_SETTINGS, ...((lab?.settingsJson as any) || {}) };

    // Auto-accrue technician payroll when status triggers accrual (idempotent!)
    if (
      cfg.autoAccruePayrollOnStatus &&
      status.triggersPayrollAccrual &&
      !order.payrollAccrued &&
      order.technicianId &&
      toNum(order.totalTechPay) > 0
    ) {
      const now = new Date();
      const periodKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      await this.prisma.$transaction(async (tx) => {
        await tx.salaryAccrual.create({
          data: {
            id: newId(),
            laboratoryId: auth.laboratoryId,
            memberId: order.technicianId!,
            orderId: order.id,
            kind: 'piecework',
            amount: toNum(order.totalTechPay),
            periodKey,
            description: `Автонарахування за наряд ${order.orderNumber} (${order.patientName})`,
            createdById: auth.userId,
          },
        });
        await tx.order.update({
          where: { id: order.id },
          data: { payrollAccrued: true },
        });
      });

      if (order.technician?.userId) {
        await this.notifications.notifyUser({
          laboratoryId: auth.laboratoryId,
          userId: order.technician.userId,
          eventType: 'salary_accrued',
          title: `Нараховано ЗП за ${order.orderNumber}`,
          body: `+${toNum(order.totalTechPay)} ${order.currency} (${order.patientName})`,
          entityType: 'order',
          entityId: order.id,
        });
      }
      this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.FINANCE_UPDATED, {});
    }

    if (cfg.notifications?.statusChanged) {
      await this.notifications.notifyLabRoles({
        laboratoryId: auth.laboratoryId,
        roleCodes: ['OWNER', 'ADMIN'],
        excludeUserId: auth.userId,
        eventType: 'status_changed',
        title: `Статус ${order.orderNumber} → ${status.name}`,
        body: `Пацієнт: ${order.patientName}`,
        entityType: 'order',
        entityId: order.id,
      });
    }
  }

  async deleteOrder(auth: AuthContext, id: string) {
    const existing = await this.prisma.order.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Наряд не знайдено');
    await this.prisma.order.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'orders',
      action: 'ORDER_DELETED',
      entityType: 'order',
      entityId: id,
      before: { orderNumber: existing.orderNumber, patientName: existing.patientName },
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.ORDER_DELETED, { id });
    return { ok: true };
  }

  async addAttachment(
    auth: AuthContext,
    orderId: string,
    file: Express.Multer.File,
    body?: { category?: string; commentId?: string; orderItemId?: string; caption?: string },
  ) {
    if (!file) throw new BadRequestException('Файл не передано');
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, laboratoryId: auth.laboratoryId, deletedAt: null },
    });
    if (!order) throw new NotFoundException('Наряд не знайдено');

    const ext = file.originalname.toLowerCase();
    const kind = ext.endsWith('.stl') || ext.endsWith('.obj') || ext.endsWith('.ply')
      ? 'stl'
      : file.mimetype.startsWith('image/')
        ? 'photo'
        : file.mimetype === 'application/pdf'
          ? 'document'
          : 'other';

    const category = body?.category && ['order', 'completed_work', 'comment'].includes(body.category)
      ? body.category
      : 'order';

    const created = await this.prisma.orderAttachment.create({
      data: {
        id: newId(),
        orderId,
        uploadedById: auth.userId,
        commentId: body?.commentId || null,
        orderItemId: body?.orderItemId || null,
        category,
        caption: body?.caption?.trim() || null,
        fileName: file.originalname,
        mimeType: file.mimetype || 'application/octet-stream',
        fileSize: file.size,
        storagePath: `/uploads/orders/${file.filename}`,
        kind,
      },
      include: { uploadedBy: { select: { id: true, fullName: true } } },
    });

    await this.prisma.orderHistory.create({
      data: {
        id: newId(),
        orderId,
        actorId: auth.userId,
        action: 'ATTACHMENT_ADDED',
        changesJson: { fileName: file.originalname, kind, category },
      },
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.ORDER_UPDATED, { id: orderId });
    return created;
  }

  async replaceAttachment(
    auth: AuthContext,
    orderId: string,
    attachmentId: string,
    file?: Express.Multer.File,
    body?: { caption?: string; category?: string },
  ) {
    const existing = await this.prisma.orderAttachment.findFirst({
      where: { id: attachmentId, orderId },
    });
    if (!existing) throw new NotFoundException('Вкладення не знайдено');

    const updated = await this.prisma.orderAttachment.update({
      where: { id: attachmentId },
      data: {
        ...(file
          ? {
              fileName: file.originalname,
              mimeType: file.mimetype || existing.mimeType,
              fileSize: file.size,
              storagePath: `/uploads/orders/${file.filename}`,
            }
          : {}),
        ...(body?.caption !== undefined ? { caption: body.caption?.trim() || null } : {}),
        ...(body?.category && ['order', 'completed_work', 'comment'].includes(body.category)
          ? { category: body.category }
          : {}),
      },
      include: { uploadedBy: { select: { id: true, fullName: true } } },
    });

    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.ORDER_UPDATED, { id: orderId });
    return updated;
  }

  async deleteAttachment(auth: AuthContext, orderId: string, attachmentId: string) {
    await this.prisma.orderAttachment.deleteMany({
      where: { id: attachmentId, orderId },
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.ORDER_UPDATED, { id: orderId });
    return { ok: true };
  }

  async addComment(auth: AuthContext, orderId: string, body: { body: string; isInternal?: boolean }) {
    if (!body.body?.trim()) throw new BadRequestException('Comment text is required');
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, laboratoryId: auth.laboratoryId, deletedAt: null },
    });
    if (!order) throw new NotFoundException('Наряд не знайдено');

    const comment = await this.prisma.orderComment.create({
      data: {
        id: newId(),
        orderId,
        authorId: auth.userId,
        body: body.body.trim(),
        isInternal: auth.roleCode === 'DOCTOR' ? false : Boolean(body.isInternal),
      },
      include: { author: { select: { id: true, fullName: true } } },
    });

    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.ORDER_UPDATED, { id: orderId });
    return comment;
  }
}
