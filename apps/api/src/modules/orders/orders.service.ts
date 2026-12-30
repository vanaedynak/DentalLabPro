import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DEFAULT_LAB_SETTINGS, DENTURE_WORKS, isDentureWorkType, readOrderPatientName, extractToothConnectionsFromMeta, mergeToothConnectionsIntoMeta, PERMISSIONS, REALTIME_EVENTS } from '@dentallab/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { FormulasService } from '../formulas/formulas.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { newId } from '../../common/crypto';
import { publishUpload } from '../../common/storage';
import { round2, toNum } from '../../common/decimal';
import type { AuthContext } from '../../common/auth.types';

@Injectable()
export class OrdersService {
  private readonly simplifiedStatusLabs = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly formulas: FormulasService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeGateway,
    private readonly notifications: NotificationsService,
  ) {}

  private async ensureSimplifiedStatuses(laboratoryId: string) {
    if (this.simplifiedStatusLabs.has(laboratoryId)) return;
    const lab = await this.prisma.laboratory.findUnique({ where: { id: laboratoryId } });
    if (!lab) return;
    const cfg = (lab.settingsJson as any) || {};
    if (cfg.statusesSimplifiedV1) {
      this.simplifiedStatusLabs.add(laboratoryId);
      return;
    }

    const existing = await this.prisma.orderStatus.findMany({
      where: { laboratoryId },
      orderBy: { sortOrder: 'asc' },
    });

    const redundantCodes = new Set(['NEW', 'ACCEPTED', 'TRY_IN', 'REWORK', 'DELIVERED', 'CANCELLED']);
    let inProgress = existing.find((s) => s.code === 'IN_PROGRESS');
    let ready = existing.find((s) => s.code === 'READY');

    await this.prisma.$transaction(async (tx) => {
      if (!inProgress) {
        inProgress = await tx.orderStatus.create({
          data: {
            id: newId(),
            laboratoryId,
            code: 'IN_PROGRESS',
            name: 'В роботі',
            color: '#0D9488',
            sortOrder: 0,
            isInitial: true,
            isFinal: false,
            isCancelled: false,
            triggersPayrollAccrual: false,
          },
        });
      } else {
        inProgress = await tx.orderStatus.update({
          where: { id: inProgress.id },
          data: {
            name: 'В роботі',
            color: '#0D9488',
            sortOrder: 0,
            isInitial: true,
            isFinal: false,
            isCancelled: false,
          },
        });
      }

      if (!ready) {
        ready = await tx.orderStatus.create({
          data: {
            id: newId(),
            laboratoryId,
            code: 'READY',
            name: 'Робота готова',
            color: '#10B981',
            sortOrder: 1,
            isInitial: false,
            isFinal: true,
            isCancelled: false,
            triggersPayrollAccrual: true,
          },
        });
      } else {
        ready = await tx.orderStatus.update({
          where: { id: ready.id },
          data: {
            name: 'Робота готова',
            color: '#10B981',
            sortOrder: 1,
            isInitial: false,
            isFinal: true,
            isCancelled: false,
            triggersPayrollAccrual: true,
          },
        });
      }

      const toReadyIds = existing.filter((s) => s.code === 'DELIVERED').map((s) => s.id);
      if (toReadyIds.length > 0) {
        await tx.order.updateMany({
          where: { laboratoryId, statusId: { in: toReadyIds } },
          data: { statusId: ready.id },
        });
      }

      const toProgressIds = existing
        .filter((s) => redundantCodes.has(s.code) && s.code !== 'DELIVERED')
        .map((s) => s.id);
      if (toProgressIds.length > 0) {
        await tx.order.updateMany({
          where: { laboratoryId, statusId: { in: toProgressIds } },
          data: { statusId: inProgress.id },
        });
      }

      const deleteIds = existing.filter((s) => redundantCodes.has(s.code)).map((s) => s.id);
      if (deleteIds.length > 0) {
        await tx.orderStatus.deleteMany({
          where: { laboratoryId, id: { in: deleteIds } },
        });
      }

      await tx.laboratory.update({
        where: { id: laboratoryId },
        data: {
          settingsJson: { ...cfg, statusesSimplifiedV1: true } as any,
        },
      });
    });

    this.simplifiedStatusLabs.add(laboratoryId);
  }

  /** Technicians assigned to the order: main, extra or per-work. */
  private isTechnicianOnOrder(order: any, memberId?: string | null) {
    if (!memberId) return false;
    return (
      order.technicianId === memberId ||
      (Array.isArray(order.technicianIds) && order.technicianIds.includes(memberId)) ||
      (order.items || []).some((it: any) => it.assignedTechnicianId === memberId)
    );
  }

  private technicianScope(memberId: string) {
    return {
      OR: [
        { technicianId: memberId },
        { technicianIds: { has: memberId } },
        { items: { some: { assignedTechnicianId: memberId } } },
      ],
    };
  }

  /** Normalises technicianIds/technicianId from a request body; undefined = not sent. */
  private async readTechnicianIds(auth: AuthContext, body: any): Promise<string[] | undefined> {
    let ids: string[] | undefined;
    if (Array.isArray(body.technicianIds)) ids = body.technicianIds.map(String);
    else if (body.technicianId !== undefined) ids = body.technicianId ? [String(body.technicianId)] : [];
    if (!ids) return undefined;
    ids = Array.from(new Set(ids.filter(Boolean)));
    if (ids.length === 0) return [];
    const found = await this.prisma.laboratoryMember.findMany({
      where: { laboratoryId: auth.laboratoryId, id: { in: ids }, deletedAt: null },
      select: { id: true },
    });
    const valid = new Set(found.map((m) => m.id));
    return ids.filter((id) => valid.has(id));
  }

  /** Adds `technicians` (id + name) for every order, keeping the chosen order. */
  private async attachTechnicians<T extends { technicianId?: string | null; technicianIds?: string[] }>(orders: T[]) {
    const allIds = new Set<string>();
    for (const o of orders) {
      for (const id of o.technicianIds?.length ? o.technicianIds : o.technicianId ? [o.technicianId] : []) allIds.add(id);
    }
    const members = allIds.size
      ? await this.prisma.laboratoryMember.findMany({
          where: { id: { in: Array.from(allIds) } },
          select: { id: true, position: true, user: { select: { id: true, fullName: true } } },
        })
      : [];
    const byId = new Map(members.map((m) => [m.id, m]));
    return orders.map((o) => {
      const ids = o.technicianIds?.length ? o.technicianIds : o.technicianId ? [o.technicianId] : [];
      return { ...o, technicianIds: ids, technicians: ids.map((id) => byId.get(id)).filter(Boolean) };
    });
  }

  private parsePositiveAmount(raw: any): number | null {
    if (raw === undefined || raw === null || String(raw).trim() === '') return null;
    const n = Number(String(raw).replace(',', '.').trim());
    if (!Number.isFinite(n) || n <= 0) return null;
    return round2(n);
  }

  private parseNonNegativeAmount(raw: any): number | null {
    if (raw === undefined || raw === null || String(raw).trim() === '') return null;
    const n = Number(String(raw).replace(',', '.').trim());
    if (!Number.isFinite(n) || n < 0) return null;
    return round2(n);
  }

  private sanitizeOrderForRole(order: any, auth: AuthContext) {
    const canSeeFinancials = auth.permissions.has(PERMISSIONS.ORDERS_VIEW_FINANCIALS);
    const isDoctor = auth.roleCode === 'DOCTOR';
    const canSeeAllSalaries = auth.permissions.has(PERMISSIONS.SALARIES_VIEW_ALL);
    const canSeeTechTotals = canSeeFinancials || canSeeAllSalaries;

    return {
      ...order,
      ...(isDoctor
        ? {
            technicianId: null,
            technicianIds: [],
            technician: null,
            technicians: [],
            techPayoutStatus: null,
            techPaidAt: null,
            techPaidAmount: null,
            techPaidById: null,
            techPayout: null,
          }
        : {
            techPaidAmount: canSeeTechTotals && order.techPaidAmount != null ? toNum(order.techPaidAmount) : null,
            techPaidAt: canSeeTechTotals ? order.techPaidAt : null,
            techPaidById: canSeeTechTotals ? order.techPaidById : null,
            techPayout: canSeeTechTotals && order.techPayout
              ? { ...order.techPayout, amount: toNum(order.techPayout.amount) }
              : null,
          }),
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
      totalDoctorPrice: null,
      totalTechPay: canSeeTechTotals ? toNum(order.totalTechPay) : null,
      totalMaterialCost: null,
      labProfit: null,
      paidAmount: canSeeFinancials || isDoctor ? toNum(order.paidAmount) : null,
      debtAmount: null,
      toothConnections: extractToothConnectionsFromMeta(order.appliedRulesJson),
      items: (order.items || []).map((it: any) => {
        const meta = (it.metadataJson && typeof it.metadataJson === 'object' ? it.metadataJson : {}) as any;
        const canSeeItemPay =
          canSeeFinancials ||
          canSeeAllSalaries ||
          (auth.permissions.has(PERMISSIONS.SALARIES_VIEW_OWN) &&
            (it.assignedTechnicianId === auth.memberId ||
              (!it.assignedTechnicianId && order.technicianId === auth.memberId)));
        const rawManualPay =
          meta.manualTechPay !== undefined
            ? meta.manualTechPay
            : toNum(it.lineTechTotal) > 0
              ? toNum(it.lineTechTotal)
              : null;
        return {
          ...it,
          ...(isDoctor ? { assignedTechnicianId: null, assignedTechnician: null } : {}),
          quantity: toNum(it.quantity),
          unitDoctorPrice: null,
          unitTechPay: canSeeItemPay ? (rawManualPay != null ? toNum(rawManualPay) : null) : null,
          unitMaterialCost: null,
          lineDoctorTotal: null,
          lineTechTotal: canSeeItemPay ? (rawManualPay != null ? toNum(rawManualPay) : null) : null,
          manualTechPay: canSeeItemPay ? (rawManualPay != null ? toNum(rawManualPay) : null) : null,
          lineMaterialTotal: null,
          lineLabProfit: null,
          metadata: {
            ...meta,
            manualTechPay: canSeeItemPay ? (rawManualPay != null ? toNum(rawManualPay) : null) : null,
          },
          toothCodes: Array.isArray(it.toothCodesJson) ? it.toothCodesJson : [],
        };
      }),
      comments: (order.comments || []).filter((c: any) => !(isDoctor && c.isInternal)),
    };
  }

  // ---- STATUSES ----
  async listStatuses(laboratoryId: string) {
    await this.ensureSimplifiedStatuses(laboratoryId);
    return this.prisma.orderStatus.findMany({
      where: { laboratoryId },
      include: { _count: { select: { orders: { where: { deletedAt: null } } } } },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async createStatus(auth: AuthContext, body: any) {
    if (!body.name?.trim()) throw new BadRequestException('Вкажіть назву статусу');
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
    if (!existing) throw new NotFoundException('Статус не знайдено');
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
    if (!existing) throw new NotFoundException('Статус не знайдено');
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
    if (!body.name?.trim()) throw new BadRequestException('Вкажіть назву шаблону');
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

  // ---- INCOMING COUNT & PAYOUT HISTORY ----
  async getIncomingCount(auth: AuthContext) {
    if (!auth.permissions.has(PERMISSIONS.ORDERS_VIEW_ALL)) {
      return { pendingCount: 0 };
    }
    const pendingCount = await this.prisma.order.count({
      where: { laboratoryId: auth.laboratoryId, deletedAt: null, approvalStatus: 'pending' },
    });
    return { pendingCount };
  }

  async listTechPayoutHistory(auth: AuthContext, query: any) {
    const where: any = { laboratoryId: auth.laboratoryId };
    if (query?.from || query?.to) {
      where.paidAt = {};
      if (query.from) where.paidAt.gte = new Date(query.from);
      if (query.to) where.paidAt.lte = new Date(query.to);
    }
    const rows = await this.prisma.orderTechPayout.findMany({
      where,
      include: {
        paidBy: { select: { id: true, fullName: true } },
        order: { select: { id: true, orderNumber: true, patientName: true, deletedAt: true } },
      },
      orderBy: { paidAt: 'desc' },
      take: Math.min(300, Number(query?.limit) || 100),
    });
    const items = rows.map((r) => ({ ...r, amount: toNum(r.amount) }));
    const totalPaid = round2(items.reduce((sum, r) => sum + r.amount, 0));
    return { items, summary: { totalPaid, count: items.length } };
  }

  // ---- ORDERS ----
  async listOrders(auth: AuthContext, query: any) {
    const where: any = { laboratoryId: auth.laboratoryId, deletedAt: null };

    // Strict RBAC scope enforcement
    if (!auth.permissions.has(PERMISSIONS.ORDERS_VIEW_ALL)) {
      if (auth.roleCode === 'DOCTOR' && auth.doctorProfileId) {
        where.doctorId = auth.doctorProfileId;
      } else {
        where.AND = [...(where.AND || []), this.technicianScope(auth.memberId)];
      }
    }

    if (query.approvalStatus === 'pending') {
      if (!auth.permissions.has(PERMISSIONS.ORDERS_VIEW_ALL) && auth.roleCode !== 'DOCTOR') {
        throw new ForbiddenException('Немає доступу до вхідних нарядів від лікарів');
      }
      where.approvalStatus = 'pending';
    } else if (query.approvalStatus === 'approved') {
      where.approvalStatus = 'approved';
    } else if (query.approvalStatus !== 'all' && auth.roleCode !== 'DOCTOR') {
      // Pending doctor orders stay strictly inside «Наряди (від лікарів)» for lab staff
      where.approvalStatus = 'approved';
    }

    if (query.techPayoutStatus && query.techPayoutStatus !== 'all') {
      where.techPayoutStatus = query.techPayoutStatus;
    }

    if (query.statusId && query.statusId !== 'all') where.statusId = query.statusId;
    if (query.doctorId && query.doctorId !== 'all') where.doctorId = query.doctorId;
    if (query.technicianId && query.technicianId !== 'all') {
      where.AND = [...(where.AND || []), this.technicianScope(String(query.technicianId))];
    }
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
        technician: { include: { user: { select: { id: true, fullName: true } } } },
        status: true,
        teeth: true,
        items: {
          include: {
            workItem: { select: { id: true, code: true, defaultColor: true, categoryId: true } },
          },
        },
        _count: { select: { attachments: true, comments: true } },
        techPayout: {
          include: { paidBy: { select: { id: true, fullName: true } } },
        },
      },
      orderBy,
      take: Math.min(200, Number(query.limit) || 100),
    });

    return (await this.attachTechnicians(orders)).map((o) => this.sanitizeOrderForRole(o, auth));
  }

  async getById(auth: AuthContext, id: string) {
    const order = await this.prisma.order.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
      include: {
        doctor: true,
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
        techPayout: {
          include: { paidBy: { select: { id: true, fullName: true } } },
        },
      },
    });

    if (!order) throw new NotFoundException('Наряд не знайдено');

    if (!auth.permissions.has(PERMISSIONS.ORDERS_VIEW_ALL)) {
      if (auth.roleCode === 'DOCTOR' && order.doctorId !== auth.doctorProfileId) {
        throw new ForbiddenException('Немає доступу до цього наряду');
      }
      if (
        auth.roleCode === 'TECHNICIAN' &&
        (order.approvalStatus === 'pending' || !this.isTechnicianOnOrder(order, auth.memberId))
      ) {
        throw new ForbiddenException('Немає доступу до цього наряду');
      }
    }

    const [withTechs] = await this.attachTechnicians([order]);
    return this.sanitizeOrderForRole(withTechs, auth);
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

  private normalizeManualWorkItem(raw: any, work: any, defaultTechnicianId: string | null) {
    const meta = raw.metadata && typeof raw.metadata === 'object' ? { ...raw.metadata } : {};
    const denture = isDentureWorkType(meta.constructionType) ? DENTURE_WORKS[meta.constructionType] : null;
    if (denture) meta.teeth = [];
    const toothCodes: string[] = denture ? [] : Array.isArray(raw.toothCodes)
      ? raw.toothCodes.map(String)
      : Array.isArray(meta.teeth)
        ? meta.teeth.map((t: any) => String(t.toothCode))
        : [];
    const rawPay =
      raw.manualTechPay !== undefined
        ? raw.manualTechPay
        : meta.manualTechPay !== undefined
          ? meta.manualTechPay
          : null;
    const manualTechPay =
      rawPay !== null && rawPay !== undefined && String(rawPay).trim() !== ''
        ? round2(Math.max(0, Number(rawPay) || 0))
        : null;

    const titleSnapshot =
      (raw.titleSnapshot && String(raw.titleSnapshot).trim()) ||
      (meta.groupName && String(meta.groupName).trim()) ||
      work?.name ||
      denture?.name || 'Конструкція';

    return {
      workItemId: raw.workItemId || null,
      titleSnapshot,
      unit: denture ? 'piece' : work?.unit || raw.unit || 'tooth',
      quantity: toothCodes.length > 0 ? toothCodes.length : Math.max(1, Number(raw.quantity) || 1),
      toothCodesJson: toothCodes,
      // Strict manual technician pay: NEVER multiplied by teeth count, NEVER auto-calculated!
      unitDoctorPrice: 0,
      unitTechPay: manualTechPay ?? 0,
      unitMaterialCost: 0,
      isManualPrice: manualTechPay !== null,
      appliedRulesJson: [],
      lineDoctorTotal: 0,
      lineTechTotal: manualTechPay ?? 0,
      lineMaterialTotal: 0,
      lineLabProfit: 0,
      metadataJson: {
        ...meta,
        jaw: meta.jaw ?? null,
        dentureTeeth: Array.isArray(meta.dentureTeeth) ? meta.dentureTeeth.map(String) : undefined,
        groupName: meta.groupName || titleSnapshot,
        manualTechPay,
      },
      assignedTechnicianId: raw.assignedTechnicianId || defaultTechnicianId || null,
      notes: raw.notes || null,
    };
  }

  async createOrder(auth: AuthContext, body: any) {
    await this.ensureSimplifiedStatuses(auth.laboratoryId);
    const isDoctorSubmission = auth.roleCode === 'DOCTOR';
    const doctorId = isDoctorSubmission ? auth.doctorProfileId : body.doctorId;

    if (!doctorId) throw new BadRequestException('Необхідно вказати лікаря');
    const patient = readOrderPatientName(body);
    if (!patient.patientName) throw new BadRequestException('Вкажіть ім’я пацієнта');

    let totalTechPay = 0;
    if (!isDoctorSubmission && body.totalTechPay !== undefined && body.totalTechPay !== null && String(body.totalTechPay).trim() !== '') {
      const parsedTotal = this.parseNonNegativeAmount(body.totalTechPay);
      if (parsedTotal === null) {
        throw new BadRequestException('Вкажіть коректну загальну вартість роботи (грн)');
      }
      totalTechPay = parsedTotal;
    }

    const appliedRulesJson = mergeToothConnectionsIntoMeta([], body.toothConnections);

    const lab = await this.prisma.laboratory.findUnique({ where: { id: auth.laboratoryId } });
    const cfg = { ...DEFAULT_LAB_SETTINGS, ...((lab?.settingsJson as any) || {}) };

    let statusId = isDoctorSubmission ? null : body.statusId;
    if (!statusId) {
      const initStatus = await this.prisma.orderStatus.findFirst({
        where: { laboratoryId: auth.laboratoryId },
        orderBy: [{ isInitial: 'desc' }, { sortOrder: 'asc' }],
      });
      if (!initStatus) throw new BadRequestException('Налаштуйте статуси нарядів');
      statusId = initStatus.id;
    }

    const rawItems: any[] = Array.isArray(body.items) ? body.items : [];
    const workIds = rawItems.map((i) => i.workItemId).filter(Boolean);
    const workCatalog = workIds.length
      ? await this.prisma.workItem.findMany({
          where: { laboratoryId: auth.laboratoryId, id: { in: workIds } },
        })
      : [];
    const workMap = new Map(workCatalog.map((w) => [w.id, w]));

    const orderNumber = body.orderNumber?.trim() || (await this.generateOrderNumber(auth.laboratoryId));
    const issuedDate = body.issuedDate ? new Date(body.issuedDate) : new Date();
    const dueDate = body.dueDate
      ? new Date(body.dueDate)
      : new Date(issuedDate.getTime() + (Number(cfg.defaultDueDays) || 5) * 86400000);

    const orderId = newId();
    const teethInput: any[] = Array.isArray(body.teeth) ? body.teeth : [];
    const technicianIds = isDoctorSubmission ? [] : (await this.readTechnicianIds(auth, body)) || [];
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.order.create({
        data: {
          id: orderId,
          laboratoryId: auth.laboratoryId,
          orderNumber,
          doctorId,
          ...patient,
          patientAge: body.patientAge ? Number(body.patientAge) : null,
          patientGender: body.patientGender || null,
          toothShade: body.toothShade || null,
          technicianId: technicianIds[0] || null,
          technicianIds,
          statusId,
          priority: body.priority || 'normal',
          issuedDate,
          dueDate,
          comment: body.comment || null,
          currency: body.currency || lab?.defaultCurrency || 'UAH',
          // No automatic price calculation, summing, or lab profit computation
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
          totalTechPay,
          totalMaterialCost: 0,
          labProfit: 0,
          appliedRulesJson,
          approvalStatus: isDoctorSubmission ? 'pending' : 'approved',
          submittedById: isDoctorSubmission ? auth.userId : null,
          submittedAt: isDoctorSubmission ? now : null,
          techPayoutStatus: 'unpaid',
        },
      });

      for (const raw of rawItems) {
        const work = raw.workItemId ? workMap.get(raw.workItemId) : null;
        const normalized = this.normalizeManualWorkItem(
          isDoctorSubmission
            ? {
                ...raw,
                manualTechPay: null,
                assignedTechnicianId: null,
                metadata: { ...(raw.metadata || {}), manualTechPay: null },
              }
            : raw,
          work,
          technicianIds[0] || null,
        );
        await tx.orderItem.create({
          data: {
            id: newId(),
            orderId,
            ...normalized,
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
          action: isDoctorSubmission ? 'DOCTOR_ORDER_SUBMITTED' : 'ORDER_CREATED',
          changesJson: {
            orderNumber,
            patientName: patient.patientName,
            issuedDate: issuedDate.toISOString(),
            dueDate: dueDate.toISOString(),
            worksCount: rawItems.length,
            ...(isDoctorSubmission ? { approvalStatus: 'pending' } : { totalTechPay }),
          },
        },
      });
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'orders',
      action: isDoctorSubmission ? 'DOCTOR_ORDER_SUBMITTED' : 'ORDER_CREATED',
      entityType: 'order',
      entityId: orderId,
      after: {
        orderNumber,
        patientName: patient.patientName,
        worksCount: rawItems.length,
        approvalStatus: isDoctorSubmission ? 'pending' : 'approved',
        ...(isDoctorSubmission ? {} : { totalTechPay }),
      },
    });

    if (isDoctorSubmission) {
      await this.notifications.notifyLabRoles({
        laboratoryId: auth.laboratoryId,
        roleCodes: ['OWNER', 'ADMIN'],
        excludeUserId: auth.userId,
        eventType: 'incoming_doctor_order',
        title: `Новий наряд від лікаря (${orderNumber})`,
        body: `Пацієнт: ${patient.patientName} — очікує підтвердження`,
        entityType: 'order',
        entityId: orderId,
      });
    } else if (cfg.notifications?.newOrder) {
      await this.notifications.notifyLabRoles({
        laboratoryId: auth.laboratoryId,
        roleCodes: ['OWNER', 'ADMIN'],
        excludeUserId: auth.userId,
        eventType: 'new_order',
        title: `Новий наряд ${orderNumber}`,
        body: `Пацієнт: ${patient.patientName} (робіт: ${rawItems.length})`,
        entityType: 'order',
        entityId: orderId,
      });
    }

    if (!isDoctorSubmission) {
      await this.handleStatusSideEffects(auth, orderId, statusId);
    }
    const fullOrder = await this.getById(auth, orderId);
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.ORDER_CREATED, {
      id: orderId,
      orderNumber,
      approvalStatus: isDoctorSubmission ? 'pending' : 'approved',
    });
    return fullOrder;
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
    if (existing.status.isFinal && existing.approvalStatus === 'approved' && !cfg.allowOrderEditAfterDelivered && auth.roleCode !== 'OWNER') {
      throw new ForbiddenException('Редагування виданого наряду заборонено налаштуваннями');
    }

    if (auth.roleCode === 'DOCTOR') {
      throw new ForbiddenException('Редагувати наряди може лише лабораторія');
    }

    let nextTotalTechPay: number | undefined;
    if (body.totalTechPay !== undefined) {
      if (existing.techPayoutStatus === 'paid') {
        const incoming = this.parseNonNegativeAmount(body.totalTechPay);
        if (incoming !== toNum(existing.totalTechPay)) {
          throw new ConflictException('Неможливо змінити суму вже оплаченого наряду');
        }
      } else if (body.totalTechPay === null || String(body.totalTechPay).trim() === '') {
        nextTotalTechPay = 0;
      } else {
        const parsed = this.parseNonNegativeAmount(body.totalTechPay);
        if (parsed === null) {
          throw new BadRequestException('Вкажіть коректну загальну вартість роботи (грн)');
        }
        nextTotalTechPay = parsed;
      }
    }

    const nextAppliedRulesJson =
      body.toothConnections !== undefined
        ? mergeToothConnectionsIntoMeta(existing.appliedRulesJson, body.toothConnections)
        : undefined;

    const doctorId = body.doctorId || existing.doctorId;
    const sentTechIds = await this.readTechnicianIds(auth, body);
    const technicianId = sentTechIds !== undefined ? sentTechIds[0] || null : existing.technicianId;
    const priority = body.priority || existing.priority;
    const changesName = ['patientName', 'patientFirstName', 'patientLastName'].some((key) => body[key] !== undefined);
    const nameInput = body.patientFirstName !== undefined || body.patientLastName !== undefined
      ? {
          patientFirstName: body.patientFirstName ?? existing.patientFirstName,
          patientLastName: body.patientLastName ?? existing.patientLastName,
        }
      : body;
    const patient = changesName ? readOrderPatientName(nameInput) : null;
    if (patient && !patient.patientName) throw new BadRequestException('Вкажіть ім’я пацієнта');

    const hasItemsUpdate = Array.isArray(body.items);
    let workMap = new Map<string, any>();

    if (hasItemsUpdate) {
      const workIds = (body.items as any[]).map((i) => i.workItemId).filter(Boolean);
      if (workIds.length > 0) {
        const works = await this.prisma.workItem.findMany({
          where: { laboratoryId: auth.laboratoryId, id: { in: workIds } },
        });
        workMap = new Map(works.map((w) => [w.id, w]));
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id },
        data: {
          doctorId,
          ...patient,
          ...(body.patientAge !== undefined ? { patientAge: body.patientAge ? Number(body.patientAge) : null } : {}),
          ...(body.patientGender !== undefined ? { patientGender: body.patientGender } : {}),
          ...(body.toothShade !== undefined ? { toothShade: body.toothShade } : {}),
          technicianId: technicianId || null,
          ...(sentTechIds !== undefined ? { technicianIds: sentTechIds } : {}),
          ...(existing.approvalStatus === 'approved' && body.statusId ? { statusId: body.statusId } : {}),
          priority,
          ...(body.issuedDate ? { issuedDate: new Date(body.issuedDate) } : {}),
          ...(body.dueDate ? { dueDate: new Date(body.dueDate) } : {}),
          ...(body.comment !== undefined ? { comment: body.comment } : {}),
          ...(nextTotalTechPay !== undefined ? { totalTechPay: nextTotalTechPay } : {}),
          // Never auto-calculate doctor totals or lab profit
          autoDoctorPrice: 0,
          discountType: 'none',
          discountValue: 0,
          discountAmount: 0,
          surchargeType: 'none',
          surchargeValue: 0,
          surchargeAmount: 0,
          manualTotalPrice: null,
          isManualTotalPrice: false,
          totalDoctorPrice: 0,
          totalMaterialCost: 0,
          labProfit: 0,
          ...(nextAppliedRulesJson !== undefined ? { appliedRulesJson: nextAppliedRulesJson } : {}),
          version: { increment: 1 },
        },
      });

      if (hasItemsUpdate) {
        await tx.orderItem.deleteMany({ where: { orderId: id } });
        const rawItems = body.items as any[];
        for (const raw of rawItems) {
          const work = raw.workItemId ? workMap.get(raw.workItemId) : null;
          const normalized = this.normalizeManualWorkItem(raw, work, technicianId || null);
          await tx.orderItem.create({
            data: {
              id: newId(),
              orderId: id,
              ...normalized,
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

      await tx.orderHistory.create({
        data: {
          id: newId(),
          orderId: id,
          actorId: auth.userId,
          action: 'ORDER_UPDATED',
          changesJson: {
            patientName: patient?.patientName ?? existing.patientName,
            priority,
            worksCount: hasItemsUpdate ? (body.items as any[]).length : existing.items.length,
          },
        },
      });
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'orders',
      action: 'ORDER_UPDATED',
      entityType: 'order',
      entityId: id,
      before: { statusId: existing.statusId },
      after: { statusId: body.statusId ?? existing.statusId },
    });

    if (existing.approvalStatus === 'approved' && body.statusId && body.statusId !== existing.statusId) {
      await this.handleStatusSideEffects(auth, id, body.statusId);
    }

    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.ORDER_UPDATED, { id });
    return this.getById(auth, id);
  }

  async approveOrder(auth: AuthContext, id: string, body: any = {}) {
    await this.ensureSimplifiedStatuses(auth.laboratoryId);
    const existing = await this.prisma.order.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
      include: { doctor: true, items: true },
    });
    if (!existing) throw new NotFoundException('Наряд не знайдено');
    if (existing.approvalStatus !== 'pending') {
      throw new ConflictException('Цей наряд уже схвалено');
    }

    let incomingTotal = toNum(existing.totalTechPay) > 0 ? toNum(existing.totalTechPay) : 0;
    if (body.totalTechPay !== undefined) {
      if (body.totalTechPay === null || String(body.totalTechPay).trim() === '') {
        incomingTotal = 0;
      } else {
        const parsed = this.parseNonNegativeAmount(body.totalTechPay);
        if (parsed === null) {
          throw new BadRequestException('Вкажіть коректну загальну вартість роботи (грн)');
        }
        incomingTotal = parsed;
      }
    }

    const initStatus = await this.prisma.orderStatus.findFirst({
      where: { laboratoryId: auth.laboratoryId },
      orderBy: [{ isInitial: 'desc' }, { sortOrder: 'asc' }],
    });
    if (!initStatus) throw new BadRequestException('Налаштуйте статуси нарядів');

    const sentTechIds = await this.readTechnicianIds(auth, body);
    const technicianId = sentTechIds !== undefined ? sentTechIds[0] || null : existing.technicianId;
    const now = new Date();

    const updatedCount = await this.prisma.$transaction(async (tx) => {
      const res = await tx.order.updateMany({
        where: {
          id,
          laboratoryId: auth.laboratoryId,
          deletedAt: null,
          approvalStatus: 'pending',
        },
        data: {
          approvalStatus: 'approved',
          approvedById: auth.userId,
          approvedAt: now,
          statusId: initStatus.id,
          totalTechPay: incomingTotal,
          technicianId: technicianId || null,
          ...(sentTechIds !== undefined ? { technicianIds: sentTechIds } : {}),
          ...(body.toothShade !== undefined ? { toothShade: body.toothShade } : {}),
          ...(body.comment !== undefined ? { comment: body.comment } : {}),
          ...(body.dueDate ? { dueDate: new Date(body.dueDate) } : {}),
          ...(body.priority ? { priority: body.priority } : {}),
          version: { increment: 1 },
        },
      });
      if (res.count === 0) return 0;

      await tx.orderHistory.create({
        data: {
          id: newId(),
          orderId: id,
          actorId: auth.userId,
          action: 'ORDER_APPROVED',
          changesJson: {
            from: 'Очікує підтвердження',
            to: initStatus.name,
            totalTechPay: incomingTotal,
          },
        },
      });
      return res.count;
    });

    if (updatedCount !== 1) {
      throw new ConflictException('Цей наряд уже схвалено');
    }

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'orders',
      action: 'ORDER_APPROVED',
      entityType: 'order',
      entityId: id,
      before: { approvalStatus: 'pending' },
      after: { approvalStatus: 'approved', status: initStatus.name, totalTechPay: incomingTotal },
    });

    if (existing.doctor?.userId) {
      await this.notifications.notifyUser({
        laboratoryId: auth.laboratoryId,
        userId: existing.doctor.userId,
        eventType: 'order_approved',
        title: `Наряд ${existing.orderNumber} схвалено`,
        body: `Пацієнт: ${existing.patientName} — передано в роботу`,
        entityType: 'order',
        entityId: id,
      });
    }

    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.ORDER_UPDATED, {
      id,
      approvalStatus: 'approved',
    });
    return this.getById(auth, id);
  }

  async payoutOrder(
    auth: AuthContext,
    id: string,
    body: { amount?: number | string; paymentMethod?: string; comment?: string } = {},
  ) {
    if (!auth.permissions.has(PERMISSIONS.SALARIES_PAYOUT)) {
      throw new ForbiddenException('Виплачувати наряди може лише власник лабораторії');
    }

    const order = await this.prisma.order.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
      include: {
        status: true,
        doctor: { select: { id: true, fullName: true } },
        technician: { include: { user: { select: { id: true, fullName: true } } } },
      },
    });
    if (!order) throw new NotFoundException('Наряд не знайдено');
    if (order.approvalStatus === 'pending') {
      throw new BadRequestException('Спочатку схваліть наряд від лікаря');
    }
    if (!order.status.isFinal || order.status.isCancelled) {
      throw new BadRequestException('Виплата можлива лише для готових нарядів');
    }
    if (order.techPayoutStatus === 'paid') {
      throw new ConflictException('Цей наряд уже оплачено');
    }

    const existingPay = toNum(order.totalTechPay);
    const amount = existingPay > 0 ? existingPay : this.parsePositiveAmount(body.amount);
    if (amount === null || amount <= 0) {
      throw new BadRequestException('Вкажіть загальну суму до виплати (грн)');
    }

    const [enriched] = await this.attachTechnicians([order]);
    const techIds: string[] = Array.isArray(enriched.technicianIds) ? enriched.technicianIds : [];
    const techNames = (enriched.technicians || [])
      .map((t: any) => t?.user?.fullName)
      .filter(Boolean)
      .join(', ');

    const paymentMethod = ['cash', 'card', 'bank_transfer', 'other'].includes(body.paymentMethod || '')
      ? body.paymentMethod!
      : 'cash';
    const now = new Date();

    let payoutRecord: any = null;
    try {
      payoutRecord = await this.prisma.$transaction(async (tx) => {
        const res = await tx.order.updateMany({
          where: {
            id,
            laboratoryId: auth.laboratoryId,
            deletedAt: null,
            techPayoutStatus: 'unpaid',
          },
          data: {
            techPayoutStatus: 'paid',
            techPaidAt: now,
            techPaidAmount: amount,
            techPaidById: auth.userId,
            totalTechPay: amount,
            version: { increment: 1 },
          },
        });
        if (res.count !== 1) {
          throw new ConflictException('Цей наряд уже оплачено');
        }

        const payout = await tx.orderTechPayout.create({
          data: {
            id: newId(),
            laboratoryId: auth.laboratoryId,
            orderId: id,
            amount,
            currency: order.currency || 'UAH',
            paymentMethod,
            comment: body.comment?.trim() || null,
            paidAt: now,
            paidById: auth.userId,
            orderNumberSnapshot: order.orderNumber,
            patientNameSnapshot: order.patientName,
            doctorNameSnapshot: order.doctor?.fullName || 'Без лікаря',
            technicianIds: techIds,
            technicianNamesSnapshot: techNames || null,
          },
        });

        await tx.orderHistory.create({
          data: {
            id: newId(),
            orderId: id,
            actorId: auth.userId,
            action: 'ORDER_TECH_PAID',
            changesJson: {
              amount,
              currency: order.currency || 'UAH',
              paymentMethod,
              technicians: techNames || null,
              comment: body.comment?.trim() || null,
            },
          },
        });

        return payout;
      });
    } catch (err: any) {
      if (err instanceof ConflictException) throw err;
      if (err?.code === 'P2002') {
        throw new ConflictException('Цей наряд уже оплачено');
      }
      throw err;
    }

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'finance',
      action: 'ORDER_TECH_PAID',
      entityType: 'order_tech_payout',
      entityId: payoutRecord.id,
      after: {
        orderId: id,
        orderNumber: order.orderNumber,
        amount,
        currency: order.currency || 'UAH',
        paymentMethod,
        technicians: techNames || null,
      },
    });

    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.ORDER_UPDATED, {
      id,
      techPayoutStatus: 'paid',
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.COMPENSATION_UPDATED, { orderId: id });
    return this.getById(auth, id);
  }

  async changeStatus(auth: AuthContext, id: string, statusId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
      include: { status: true, items: { select: { assignedTechnicianId: true } } },
    });
    if (!order) throw new NotFoundException('Наряд не знайдено');
    if (order.approvalStatus === 'pending') {
      throw new BadRequestException('Спочатку схваліть наряд від лікаря');
    }

    if (!auth.permissions.has(PERMISSIONS.ORDERS_VIEW_ALL) && auth.roleCode === 'TECHNICIAN') {
      if (!this.isTechnicianOnOrder(order, auth.memberId)) {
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
        include: {
          technician: { include: { user: true } },
          items: {
            include: { assignedTechnician: { include: { user: true } } },
          },
        },
      }),
      this.prisma.orderStatus.findUnique({ where: { id: statusId } }),
      this.prisma.laboratory.findUnique({ where: { id: auth.laboratoryId } }),
    ]);
    if (!order || !status || order.approvalStatus === 'pending') return;
    const cfg = { ...DEFAULT_LAB_SETTINGS, ...((lab?.settingsJson as any) || {}) };

    // Accrue each work item's EXACT manually entered technician pay individually (no summing or multiplying!)
    if (cfg.autoAccruePayrollOnStatus && status.triggersPayrollAccrual && !order.payrollAccrued) {
      const payableItems = order.items.filter((it) => {
        const pay = toNum(it.lineTechTotal);
        const targetMember = it.assignedTechnicianId || order.technicianId;
        return pay > 0 && Boolean(targetMember);
      });

      if (payableItems.length > 0) {
        const now = new Date();
        const periodKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        await this.prisma.$transaction(async (tx) => {
          for (const item of payableItems) {
            const targetMemberId = item.assignedTechnicianId || order.technicianId!;
            const teethList = Array.isArray(item.toothCodesJson)
              ? (item.toothCodesJson as string[]).join(', ')
              : '';
            await tx.salaryAccrual.create({
              data: {
                id: newId(),
                laboratoryId: auth.laboratoryId,
                memberId: targetMemberId,
                orderId: order.id,
                orderItemId: item.id,
                kind: 'piecework',
                amount: toNum(item.lineTechTotal),
                periodKey,
                description: `${item.titleSnapshot}${teethList ? ` (зуби: ${teethList})` : ''} — ${order.orderNumber} (${order.patientName})`,
                createdById: auth.userId,
              },
            });
          }
          await tx.order.update({
            where: { id: order.id },
            data: { payrollAccrued: true },
          });
        });

        for (const item of payableItems) {
          const targetUserId = item.assignedTechnician?.userId || order.technician?.userId;
          if (targetUserId) {
            await this.notifications.notifyUser({
              laboratoryId: auth.laboratoryId,
              userId: targetUserId,
              eventType: 'salary_accrued',
              title: `Оплата за роботу (${order.orderNumber})`,
              body: `${item.titleSnapshot}: ${toNum(item.lineTechTotal)} ${order.currency} (${order.patientName})`,
              entityType: 'order',
              entityId: order.id,
            });
          }
        }
        this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.COMPENSATION_UPDATED, {});
      }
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
        storagePath: await publishUpload(file, 'orders'),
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
              storagePath: await publishUpload(file, 'orders'),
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
    if (!body.body?.trim()) throw new BadRequestException('Напишіть коментар');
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
