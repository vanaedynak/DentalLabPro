import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { releaseUserIfOrphaned } from '../../common/release-user';
import { DEFAULT_USER_PREFERENCES } from '@dentallab/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { hashPassword, newId } from '../../common/crypto';
import { round2, toNum } from '../../common/decimal';
import type { AuthContext } from '../../common/auth.types';

@Injectable()
export class DoctorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(auth: AuthContext, search?: string) {
    const where: any = { laboratoryId: auth.laboratoryId, deletedAt: null };
    if (auth.roleCode === 'DOCTOR' && auth.doctorProfileId) {
      where.id = auth.doctorProfileId;
    }
    if (search) {
      where.OR = [
        { fullName: { contains: search, mode: 'insensitive' } },
        { clinicName: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
      ];
    }

    const doctors = await this.prisma.doctor.findMany({
      where,
      include: {
        user: { select: { id: true, login: true, email: true, isActive: true } },
        orders: {
          where: { deletedAt: null, status: { isCancelled: false } },
          select: { id: true, totalDoctorPrice: true },
        },
        payments: {
          select: { amount: true, kind: true },
        },
        _count: { select: { priceOverrides: true } },
      },
      orderBy: { fullName: 'asc' },
    });

    return doctors.map((d) => {
      const totalOrdersAmount = round2(
        d.orders.reduce((acc, o) => acc + toNum(o.totalDoctorPrice), 0),
      );
      const totalPaid = round2(
        d.payments.reduce((acc, p) => {
          const amt = toNum(p.amount);
          return p.kind === 'refund' ? acc - amt : acc + amt;
        }, 0),
      );
      const debt = round2(totalOrdersAmount - totalPaid);

      return {
        id: d.id,
        fullName: d.fullName,
        clinicName: d.clinicName,
        phone: d.phone,
        email: d.email,
        address: d.address,
        avatarUrl: d.avatarUrl,
        notes: d.notes,
        defaultDiscountPct: toNum(d.defaultDiscountPct),
        creditLimit: d.creditLimit != null ? toNum(d.creditLimit) : null,
        isActive: d.isActive,
        portalAccount: d.user,
        ordersCount: d.orders.length,
        totalOrdersAmount,
        totalPaid,
        debt,
        customPricesCount: d._count.priceOverrides,
        createdAt: d.createdAt,
      };
    });
  }

  async getById(auth: AuthContext, id: string) {
    if (auth.roleCode === 'DOCTOR' && auth.doctorProfileId && id !== auth.doctorProfileId) {
      throw new ForbiddenException('Немає доступу до картки іншого лікаря');
    }
    const doctor = await this.prisma.doctor.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
      include: {
        user: { select: { id: true, login: true, email: true, isActive: true } },
        priceOverrides: {
          include: { workItem: { select: { id: true, name: true, code: true, doctorPrice: true } } },
        },
        orders: {
          where: { deletedAt: null },
          include: {
            status: true,
            technician: { include: { user: { select: { id: true, fullName: true } } } },
            teeth: { orderBy: { toothCode: 'asc' } },
            items: {
              include: {
                workItem: { select: { id: true, code: true, defaultColor: true, categoryId: true } },
              },
              orderBy: { createdAt: 'asc' },
            },
            _count: { select: { attachments: true, comments: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        payments: {
          orderBy: { paidAt: 'desc' },
          take: 50,
        },
      },
    });
    if (!doctor) throw new NotFoundException('Лікаря не знайдено');

    const activeOrders = doctor.orders.filter((o) => !o.status.isCancelled);
    const totalOrdersAmount = round2(
      activeOrders.reduce((acc, o) => acc + toNum(o.totalDoctorPrice), 0),
    );
    const totalPaid = round2(
      doctor.payments.reduce((acc, p) => {
        const amt = toNum(p.amount);
        return p.kind === 'refund' ? acc - amt : acc + amt;
      }, 0),
    );

    const attachments = await this.prisma.mediaAttachment.findMany({
      where: { laboratoryId: auth.laboratoryId, entityType: 'doctor', entityId: id },
      include: { uploadedBy: { select: { id: true, fullName: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return {
      ...doctor,
      defaultDiscountPct: toNum(doctor.defaultDiscountPct),
      creditLimit: doctor.creditLimit != null ? toNum(doctor.creditLimit) : null,
      totalOrdersAmount,
      totalPaid,
      debt: round2(totalOrdersAmount - totalPaid),
      attachments,
      orders: doctor.orders.map((o) => ({
        ...o,
        ...(auth.roleCode === 'DOCTOR'
          ? { technicianId: null, technicianIds: [], technician: null }
          : {}),
        autoDoctorPrice: toNum(o.autoDoctorPrice || o.totalDoctorPrice),
        discountAmount: toNum(o.discountAmount),
        surchargeAmount: toNum(o.surchargeAmount),
        manualTotalPrice: o.manualTotalPrice != null ? toNum(o.manualTotalPrice) : null,
        totalDoctorPrice: toNum(o.totalDoctorPrice),
        paidAmount: toNum(o.paidAmount),
        debtAmount: round2(Math.max(0, toNum(o.totalDoctorPrice) - toNum(o.paidAmount))),
        items: (o.items || []).map((it) => {
          const meta = (it.metadataJson && typeof it.metadataJson === 'object' ? it.metadataJson : {}) as any;
          return {
            ...it,
            ...(auth.roleCode === 'DOCTOR'
              ? {
                  assignedTechnicianId: null,
                  unitTechPay: null,
                  lineTechTotal: null,
                  metadataJson: { ...meta, manualTechPay: null },
                }
              : {}),
            quantity: toNum(it.quantity),
            unitDoctorPrice: toNum(it.unitDoctorPrice),
            lineDoctorTotal: toNum(it.lineDoctorTotal),
            toothCodes: Array.isArray(it.toothCodesJson) ? it.toothCodesJson : [],
          };
        }),
      })),
      payments: doctor.payments.map((p) => ({ ...p, amount: toNum(p.amount) })),
      priceOverrides: doctor.priceOverrides.map((po) => ({
        ...po,
        customPrice: po.customPrice != null ? toNum(po.customPrice) : null,
        discountPct: po.discountPct != null ? toNum(po.discountPct) : null,
        workItem: { ...po.workItem, doctorPrice: toNum(po.workItem.doctorPrice) },
      })),
    };
  }

  async create(auth: AuthContext, body: any) {
    if (!body.fullName?.trim()) throw new BadRequestException('Вкажіть ПІБ лікаря');
    const created = await this.prisma.doctor.create({
      data: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        fullName: body.fullName.trim(),
        clinicName: body.clinicName || null,
        phone: body.phone || null,
        email: body.email || null,
        address: body.address || null,
        avatarUrl: body.avatarUrl || null,
        notes: body.notes || null,
        defaultDiscountPct: Number(body.defaultDiscountPct) || 0,
        creditLimit: body.creditLimit != null && body.creditLimit !== '' ? Number(body.creditLimit) : null,
      },
    });
    if (body.portalLogin?.trim() && body.portalPassword && body.portalPassword.length >= 6) {
      await this.createPortalAccount(auth, created.id, {
        login: body.portalLogin.trim(),
        password: body.portalPassword,
        email: body.email,
      });
    }
    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'doctors',
      action: 'DOCTOR_CREATED',
      entityType: 'doctor',
      entityId: created.id,
      after: created,
    });
    return created;
  }

  async update(auth: AuthContext, id: string, body: any) {
    const existing = await this.prisma.doctor.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Лікаря не знайдено');
    const updated = await this.prisma.doctor.update({
      where: { id },
      data: {
        ...(body.fullName ? { fullName: body.fullName.trim() } : {}),
        ...(body.clinicName !== undefined ? { clinicName: body.clinicName } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        ...(body.email !== undefined ? { email: body.email } : {}),
        ...(body.address !== undefined ? { address: body.address } : {}),
        ...(body.avatarUrl !== undefined ? { avatarUrl: body.avatarUrl || null } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
        ...(body.defaultDiscountPct !== undefined ? { defaultDiscountPct: Number(body.defaultDiscountPct) } : {}),
        ...(body.creditLimit !== undefined
          ? { creditLimit: body.creditLimit === null || body.creditLimit === '' ? null : Number(body.creditLimit) }
          : {}),
        ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
      },
    });
    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'doctors',
      action: 'DOCTOR_UPDATED',
      entityType: 'doctor',
      entityId: id,
      before: existing,
      after: updated,
    });
    return updated;
  }

  async remove(auth: AuthContext, id: string) {
    const existing = await this.prisma.doctor.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Лікаря не знайдено');
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.doctor.update({
        where: { id },
        data: { deletedAt: now, isActive: false },
      }),
      // Close the doctor's portal access too, if they had one.
      ...(existing.userId
        ? [
            this.prisma.laboratoryMember.updateMany({
              where: { laboratoryId: auth.laboratoryId, userId: existing.userId, deletedAt: null },
              data: { deletedAt: now, status: 'inactive' },
            }),
          ]
        : []),
    ]);
    await releaseUserIfOrphaned(this.prisma, existing.userId);
    return { ok: true };
  }

  async createPortalAccount(
    auth: AuthContext,
    doctorId: string,
    body: { login: string; password: string; email?: string },
  ) {
    const doctor = await this.prisma.doctor.findFirst({
      where: { id: doctorId, laboratoryId: auth.laboratoryId, deletedAt: null },
    });
    if (!doctor) throw new NotFoundException('Лікаря не знайдено');
    if (doctor.userId) throw new ConflictException('У цього лікаря вже є акаунт порталу');

    const doctorRole = await this.prisma.role.findFirst({
      where: { laboratoryId: auth.laboratoryId, code: 'DOCTOR' },
    });
    if (!doctorRole) throw new BadRequestException('Налаштуйте роль лікаря');

    const userId = newId();
    await this.prisma.$transaction(async (tx) => {
      await tx.user.create({
        data: {
          id: userId,
          login: body.login.trim().toLowerCase(),
          email: (body.email || doctor.email || `${body.login}@portal.dentallab.local`).toLowerCase(),
          passwordHash: hashPassword(body.password),
          fullName: doctor.fullName,
          phone: doctor.phone,
        },
      });
      await tx.laboratoryMember.create({
        data: {
          id: newId(),
          laboratoryId: auth.laboratoryId,
          userId,
          roleId: doctorRole.id,
          position: 'Лікар (Портал)',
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
      await tx.doctor.update({
        where: { id: doctorId },
        data: { userId },
      });
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'doctors',
      action: 'DOCTOR_PORTAL_ENABLED',
      entityType: 'doctor',
      entityId: doctorId,
      after: { login: body.login },
    });

    return { ok: true, userId, login: body.login };
  }
}
