import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { releaseUserIfOrphaned } from '../../common/release-user';
import { DEFAULT_USER_PREFERENCES, PERMISSIONS, REALTIME_EVENTS } from '@dentallab/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { hashPassword, newId } from '../../common/crypto';
import { round2, toNum } from '../../common/decimal';
import type { AuthContext } from '../../common/auth.types';

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeGateway,
    private readonly notifications: NotificationsService,
  ) {}

  async list(auth: AuthContext, periodKey?: string) {
    if (auth.roleCode === 'DOCTOR') {
      throw new ForbiddenException('Доступ до розділу «Персонал» заборонено');
    }
    const canSeeAllSalaries = auth.permissions.has(PERMISSIONS.SALARIES_VIEW_ALL);
    const members = await this.prisma.laboratoryMember.findMany({
      where: { laboratoryId: auth.laboratoryId, deletedAt: null },
      include: {
        user: {
          select: {
            id: true,
            login: true,
            email: true,
            fullName: true,
            phone: true,
            avatarUrl: true,
            isActive: true,
            lastLoginAt: true,
            createdAt: true,
          },
        },
        role: { select: { id: true, code: true, name: true } },
        assignedOrders: {
          where: { deletedAt: null },
          select: { id: true, status: { select: { isFinal: true, isCancelled: true } } },
        },
        salaryAccruals: {
          where: periodKey ? { periodKey } : undefined,
          select: { amount: true, kind: true },
        },
        salaryPayouts: {
          select: { amount: true },
        },
      },
      orderBy: [{ role: { code: 'asc' } }, { joinedAt: 'asc' }],
    });

    // Also compute lifetime accruals for true remaining balance owed
    const lifetimeAccruals = await this.prisma.salaryAccrual.groupBy({
      by: ['memberId'],
      where: { laboratoryId: auth.laboratoryId },
      _sum: { amount: true },
    });
    const lifetimeAccrualMap = new Map(
      lifetimeAccruals.map((a) => [a.memberId, toNum(a._sum.amount)]),
    );

    return members.map((m) => {
      const canSeeThisSalary = canSeeAllSalaries || m.id === auth.memberId;
      const periodAccrued = round2(
        m.salaryAccruals.reduce((acc, a) => acc + toNum(a.amount), 0),
      );
      const totalAccrued = round2(lifetimeAccrualMap.get(m.id) ?? 0);
      const totalPaidOut = round2(
        m.salaryPayouts.reduce((acc, p) => acc + toNum(p.amount), 0),
      );
      const balanceOwed = round2(totalAccrued - totalPaidOut);

      return {
        id: m.id,
        userId: m.userId,
        position: m.position,
        status: m.status,
        joinedAt: m.joinedAt,
        notes: m.notes,
        user: m.user,
        role: m.role,
        customPermissions: (m.customPermissionsJson as any) || {},
        salaryConfig: (m.salaryConfigJson as any) || {},
        stats: {
          assignedOrdersCount: m.assignedOrders.filter((o) => !o.status.isCancelled).length,
          completedOrdersCount: m.assignedOrders.filter((o) => o.status.isFinal).length,
          activeOrdersCount: m.assignedOrders.filter((o) => !o.status.isFinal && !o.status.isCancelled).length,
        },
        payroll: canSeeThisSalary
          ? {
              periodAccrued,
              totalAccrued,
              totalPaidOut,
              balanceOwed,
            }
          : null,
      };
    });
  }

  async getById(auth: AuthContext, id: string) {
    if (auth.roleCode === 'DOCTOR') {
      throw new ForbiddenException('Доступ до розділу «Персонал» заборонено');
    }
    const canSeeAllSalaries = auth.permissions.has(PERMISSIONS.SALARIES_VIEW_ALL);
    if (!canSeeAllSalaries && id !== auth.memberId && !auth.permissions.has(PERMISSIONS.EMPLOYEES_VIEW)) {
      throw new ForbiddenException('Доступ заборонено');
    }

    const member = await this.prisma.laboratoryMember.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
      include: {
        user: {
          select: {
            id: true,
            login: true,
            email: true,
            fullName: true,
            phone: true,
            avatarUrl: true,
            isActive: true,
            lastLoginAt: true,
            createdAt: true,
          },
        },
        role: true,
        assignedOrders: {
          where: { deletedAt: null },
          include: {
            status: true,
            doctor: { select: { id: true, fullName: true } },
            items: {
              select: {
                id: true,
                titleSnapshot: true,
                toothCodesJson: true,
                lineTechTotal: true,
                metadataJson: true,
                assignedTechnicianId: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
        assignedItems: {
          where: { order: { deletedAt: null } },
          include: {
            order: {
              select: {
                id: true,
                orderNumber: true,
                patientName: true,
                currency: true,
                createdAt: true,
                dueDate: true,
                status: { select: { name: true, color: true, isFinal: true, isCancelled: true } },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
        },
        salaryAccruals: {
          include: { order: { select: { id: true, orderNumber: true, patientName: true } } },
          orderBy: { createdAt: 'desc' },
          take: 100,
        },
        salaryPayouts: {
          orderBy: { paidAt: 'desc' },
          take: 100,
        },
        rateOverrides: {
          include: { workItem: { select: { id: true, name: true, code: true, technicianPay: true } } },
        },
      },
    });
    if (!member) throw new NotFoundException('Працівника не знайдено');

    const canSeeSalary = canSeeAllSalaries || member.id === auth.memberId;
    const totalAccrued = round2(
      member.salaryAccruals.reduce((acc, a) => acc + toNum(a.amount), 0),
    );
    const totalPaidOut = round2(
      member.salaryPayouts.reduce((acc, p) => acc + toNum(p.amount), 0),
    );

    // Combine directly assigned items + items on orders assigned to this technician (deduplicated)
    const workItemMap = new Map<string, any>();
    for (const it of member.assignedItems || []) {
      const meta = (it.metadataJson && typeof it.metadataJson === 'object' ? it.metadataJson : {}) as any;
      const rawPay =
        meta.manualTechPay !== undefined
          ? meta.manualTechPay
          : toNum(it.lineTechTotal) > 0
            ? toNum(it.lineTechTotal)
            : null;
      workItemMap.set(it.id, {
        id: it.id,
        orderId: it.order.id,
        orderNumber: it.order.orderNumber,
        patientName: it.order.patientName,
        currency: it.order.currency,
        status: it.order.status,
        createdAt: it.createdAt,
        titleSnapshot: it.titleSnapshot,
        toothCodes: Array.isArray(it.toothCodesJson) ? it.toothCodesJson : [],
        metadata: meta,
        manualTechPay: canSeeSalary && rawPay != null ? toNum(rawPay) : null,
      });
    }
    for (const o of member.assignedOrders || []) {
      for (const it of o.items || []) {
        if (workItemMap.has(it.id)) continue;
        if (it.assignedTechnicianId && it.assignedTechnicianId !== member.id) continue;
        const meta = (it.metadataJson && typeof it.metadataJson === 'object' ? it.metadataJson : {}) as any;
        const rawPay =
          meta.manualTechPay !== undefined
            ? meta.manualTechPay
            : toNum(it.lineTechTotal) > 0
              ? toNum(it.lineTechTotal)
              : null;
        workItemMap.set(it.id, {
          id: it.id,
          orderId: o.id,
          orderNumber: o.orderNumber,
          patientName: o.patientName,
          currency: o.currency,
          status: o.status,
          createdAt: o.createdAt,
          titleSnapshot: it.titleSnapshot,
          toothCodes: Array.isArray(it.toothCodesJson) ? it.toothCodesJson : [],
          metadata: meta,
          manualTechPay: canSeeSalary && rawPay != null ? toNum(rawPay) : null,
        });
      }
    }

    return {
      ...member,
      customPermissions: (member.customPermissionsJson as any) || {},
      salaryConfig: (member.salaryConfigJson as any) || {},
      assignedWorkItems: Array.from(workItemMap.values()),
      assignedOrders: member.assignedOrders.map((o) => ({
        ...o,
        totalDoctorPrice: null,
        totalTechPay: null,
      })),
      salaryAccruals: canSeeSalary
        ? member.salaryAccruals.map((a) => ({ ...a, amount: toNum(a.amount) }))
        : [],
      salaryPayouts: canSeeSalary
        ? member.salaryPayouts.map((p) => ({ ...p, amount: toNum(p.amount) }))
        : [],
      rateOverrides: member.rateOverrides.map((r) => ({
        ...r,
        value: toNum(r.value),
        workItem: { ...r.workItem, technicianPay: toNum(r.workItem.technicianPay) },
      })),
      payrollSummary: canSeeSalary
        ? {
            totalAccrued,
            totalPaidOut,
            balanceOwed: round2(totalAccrued - totalPaidOut),
          }
        : null,
    };
  }

  async create(auth: AuthContext, body: any) {
    if (!body.fullName?.trim() || !body.login?.trim() || !body.password || !body.roleId) {
      throw new BadRequestException('Вкажіть ПІБ, логін, пароль і роль');
    }
    if (body.password.length < 6) {
      throw new BadRequestException('Пароль повинен містити щонайменше 6 символів');
    }

    const email = (body.email || `${body.login.trim().toLowerCase()}@dentallab.local`).toLowerCase();
    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [
          { login: { equals: body.login.trim(), mode: 'insensitive' } },
          { email: { equals: email, mode: 'insensitive' } },
        ],
      },
    });
    if (existing) {
      throw new ConflictException('Користувач з таким логіном або email вже існує');
    }

    const role = await this.prisma.role.findFirst({
      where: { id: body.roleId, laboratoryId: auth.laboratoryId },
    });
    if (!role) throw new BadRequestException('Роль у цій лабораторії не знайдено');

    const userId = newId();
    const memberId = newId();

    await this.prisma.$transaction(async (tx) => {
      await tx.user.create({
        data: {
          id: userId,
          login: body.login.trim().toLowerCase(),
          email,
          passwordHash: hashPassword(body.password),
          fullName: body.fullName.trim(),
          phone: body.phone || null,
          language: body.language || 'uk',
        },
      });
      await tx.laboratoryMember.create({
        data: {
          id: memberId,
          laboratoryId: auth.laboratoryId,
          userId,
          roleId: role.id,
          position: body.position || role.name,
          status: body.status || 'active',
          customPermissionsJson: body.customPermissions || {},
          salaryConfigJson: body.salaryConfig || { mode: 'piecework', percent: 35, fixedMonthly: 0 },
          notes: body.notes || null,
        },
      });
      await tx.userPreference.create({
        data: {
          id: newId(),
          userId,
          laboratoryId: auth.laboratoryId,
          preferencesJson: DEFAULT_USER_PREFERENCES as any,
        },
      });
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'employees',
      action: 'EMPLOYEE_CREATED',
      entityType: 'laboratory_member',
      entityId: memberId,
      after: { fullName: body.fullName, login: body.login, role: role.code },
    });

    return { id: memberId, userId };
  }

  async update(auth: AuthContext, id: string, body: any) {
    const member = await this.prisma.laboratoryMember.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
      include: { user: true, role: true },
    });
    if (!member) throw new NotFoundException('Працівника не знайдено');

    await this.prisma.$transaction(async (tx) => {
      const userData: any = {};
      if (body.fullName) userData.fullName = body.fullName.trim();
      if (body.phone !== undefined) userData.phone = body.phone;
      if (body.email) userData.email = body.email.trim().toLowerCase();
      if (body.avatarUrl !== undefined) userData.avatarUrl = body.avatarUrl || null;
      if (body.isActive !== undefined) userData.isActive = Boolean(body.isActive);
      if (body.newPassword && body.newPassword.length >= 6) {
        userData.passwordHash = hashPassword(body.newPassword);
      }
      if (Object.keys(userData).length > 0) {
        await tx.user.update({ where: { id: member.userId }, data: userData });
      }

      await tx.laboratoryMember.update({
        where: { id },
        data: {
          ...(body.roleId ? { roleId: body.roleId } : {}),
          ...(body.position !== undefined ? { position: body.position } : {}),
          ...(body.status ? { status: body.status } : {}),
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
          ...(body.customPermissions !== undefined ? { customPermissionsJson: body.customPermissions } : {}),
          ...(body.salaryConfig !== undefined ? { salaryConfigJson: body.salaryConfig } : {}),
        },
      });
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'employees',
      action: 'EMPLOYEE_UPDATED',
      entityType: 'laboratory_member',
      entityId: id,
      after: { position: body.position, status: body.status, roleId: body.roleId },
    });

    return this.getById(auth, id);
  }

  async remove(auth: AuthContext, id: string) {
    if (id === auth.memberId) {
      throw new BadRequestException('Неможливо видалити власний акаунт');
    }
    const member = await this.prisma.laboratoryMember.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
      include: { role: true },
    });
    if (!member) throw new NotFoundException('Працівника не знайдено');
    if (member.role?.code === 'OWNER') {
      throw new BadRequestException('Власника лабораторії видалити не можна');
    }
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.laboratoryMember.update({
        where: { id },
        data: { deletedAt: now, status: 'inactive' },
      }),
      // A doctor's portal account and their doctor card go together.
      this.prisma.doctor.updateMany({
        where: { laboratoryId: auth.laboratoryId, userId: member.userId, deletedAt: null },
        data: { deletedAt: now, isActive: false },
      }),
    ]);
    await releaseUserIfOrphaned(this.prisma, member.userId);
    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'employees',
      action: 'EMPLOYEE_DEACTIVATED',
      entityType: 'laboratory_member',
      entityId: id,
    });
    return { ok: true };
  }

  async addSalaryAccrual(
    auth: AuthContext,
    memberId: string,
    body: { kind: string; amount: number; periodKey?: string; description?: string; orderId?: string },
  ) {
    const member = await this.prisma.laboratoryMember.findFirst({
      where: { id: memberId, laboratoryId: auth.laboratoryId, deletedAt: null },
      include: { user: true },
    });
    if (!member) throw new NotFoundException('Працівника не знайдено');

    let amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount === 0) {
      throw new BadRequestException('Введіть коректну ненульову суму');
    }
    if (body.kind === 'deduction' && amount > 0) {
      amount = -amount;
    }

    const now = new Date();
    const periodKey =
      body.periodKey || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const created = await this.prisma.salaryAccrual.create({
      data: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        memberId,
        orderId: body.orderId || null,
        kind: body.kind || 'manual_adjustment',
        amount,
        periodKey,
        description: body.description || null,
        createdById: auth.userId,
      },
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'finance',
      action: 'SALARY_ACCRUAL_CREATED',
      entityType: 'salary_accrual',
      entityId: created.id,
      after: { memberId, kind: created.kind, amount, description: created.description },
    });

    await this.notifications.notifyUser({
      laboratoryId: auth.laboratoryId,
      userId: member.userId,
      eventType: 'salary_accrued',
      title: amount > 0 ? 'Нарахування до зарплати' : 'Утримання із зарплати',
      body: `${amount > 0 ? '+' : ''}${amount} грн — ${body.description || body.kind}`,
      entityType: 'salary_accrual',
      entityId: created.id,
    });

    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.COMPENSATION_UPDATED, {});
    return { ...created, amount: toNum(created.amount) };
  }

  async addSalaryPayout(
    auth: AuthContext,
    memberId: string,
    body: { amount: number; kind?: string; paymentMethod?: string; currency?: string; paidAt?: string; comment?: string },
  ) {
    const member = await this.prisma.laboratoryMember.findFirst({
      where: { id: memberId, laboratoryId: auth.laboratoryId, deletedAt: null },
      include: { user: true },
    });
    if (!member) throw new NotFoundException('Працівника не знайдено');

    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Сума виплати має бути більшою за нуль');
    }

    const created = await this.prisma.salaryPayout.create({
      data: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        memberId,
        amount,
        currency: body.currency || 'UAH',
        kind: body.kind || 'salary',
        paymentMethod: body.paymentMethod || 'cash',
        paidAt: body.paidAt ? new Date(body.paidAt) : new Date(),
        comment: body.comment || null,
        createdById: auth.userId,
      },
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'finance',
      action: 'SALARY_PAYOUT_CREATED',
      entityType: 'salary_payout',
      entityId: created.id,
      after: { memberId, memberName: member.user.fullName, amount, kind: created.kind, paymentMethod: created.paymentMethod },
    });

    await this.notifications.notifyUser({
      laboratoryId: auth.laboratoryId,
      userId: member.userId,
      eventType: 'salary_payout',
      title: 'Виплата зарплати',
      body: `Виплачено ${amount} ${created.currency} (${body.comment || created.kind})`,
      entityType: 'salary_payout',
      entityId: created.id,
    });

    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.COMPENSATION_UPDATED, {});
    return { ...created, amount: toNum(created.amount) };
  }
}
