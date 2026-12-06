import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { newId } from '../../common/crypto';
import { toNum } from '../../common/decimal';
import type { AuthContext } from '../../common/auth.types';

@Injectable()
export class PatientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Automatically backfills Patient records from legacy Orders that do not yet have patientId.
   * Ensures existing databases immediately populate the Patients section without losing data.
   */
  private async ensureBackfill(laboratoryId: string) {
    const unlinked = await this.prisma.order.findMany({
      where: { laboratoryId, deletedAt: null, patientId: null },
      select: {
        id: true,
        patientName: true,
        patientAge: true,
        patientGender: true,
        toothShade: true,
        doctorId: true,
      },
      take: 200,
    });
    if (unlinked.length === 0) return;

    const existingPatients = await this.prisma.patient.findMany({
      where: { laboratoryId, deletedAt: null },
      select: { id: true, fullName: true },
    });
    const byName = new Map(
      existingPatients.map((p) => [p.fullName.trim().toLowerCase(), p.id]),
    );

    for (const o of unlinked) {
      const name = (o.patientName || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      let pid = byName.get(key);
      if (!pid) {
        pid = newId();
        await this.prisma.patient.create({
          data: {
            id: pid,
            laboratoryId,
            doctorId: o.doctorId,
            fullName: name,
            age: o.patientAge,
            gender: o.patientGender,
            defaultShade: o.toothShade,
          },
        });
        byName.set(key, pid);
      }
      await this.prisma.order.update({
        where: { id: o.id },
        data: { patientId: pid },
      });
    }
  }

  async list(auth: AuthContext, search?: string, doctorId?: string) {
    await this.ensureBackfill(auth.laboratoryId);

    const where: any = { laboratoryId: auth.laboratoryId, deletedAt: null };
    if (auth.roleCode === 'DOCTOR' && auth.doctorProfileId) {
      where.doctorId = auth.doctorProfileId;
    } else if (doctorId && doctorId !== 'all') {
      where.doctorId = doctorId;
    }

    if (search?.trim()) {
      const q = search.trim();
      where.OR = [
        { fullName: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { notes: { contains: q, mode: 'insensitive' } },
        { doctor: { fullName: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const patients = await this.prisma.patient.findMany({
      where,
      include: {
        doctor: { select: { id: true, fullName: true, clinicName: true } },
        orders: {
          where: { deletedAt: null },
          select: { id: true, orderNumber: true, createdAt: true, totalDoctorPrice: true, status: { select: { name: true, color: true } } },
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
        _count: { select: { orders: { where: { deletedAt: null } } } },
      },
      orderBy: [{ updatedAt: 'desc' }, { fullName: 'asc' }],
      take: 250,
    });

    const patientIds = patients.map((p) => p.id);
    const mediaCounts = patientIds.length
      ? await this.prisma.mediaAttachment.groupBy({
          by: ['entityId'],
          where: {
            laboratoryId: auth.laboratoryId,
            entityType: 'patient',
            entityId: { in: patientIds },
          },
          _count: { id: true },
        })
      : [];
    const mediaCountMap = new Map(mediaCounts.map((m) => [m.entityId, m._count.id]));

    return patients.map((p) => ({
      id: p.id,
      fullName: p.fullName,
      phone: p.phone,
      email: p.email,
      age: p.age,
      gender: p.gender,
      defaultShade: p.defaultShade,
      avatarUrl: p.avatarUrl,
      notes: p.notes,
      doctorId: p.doctorId,
      doctor: p.doctor,
      ordersCount: p._count.orders,
      photosCount: mediaCountMap.get(p.id) || 0,
      lastOrder: p.orders[0]
        ? {
            id: p.orders[0].id,
            orderNumber: p.orders[0].orderNumber,
            createdAt: p.orders[0].createdAt,
            status: p.orders[0].status,
          }
        : null,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }));
  }

  async getById(auth: AuthContext, id: string) {
    const patient = await this.prisma.patient.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
      include: {
        doctor: { select: { id: true, fullName: true, clinicName: true, phone: true } },
        orders: {
          where: { deletedAt: null },
          include: {
            status: true,
            doctor: { select: { id: true, fullName: true, clinicName: true } },
            technician: { include: { user: { select: { fullName: true } } } },
            items: { select: { titleSnapshot: true, quantity: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
      },
    });
    if (!patient) throw new NotFoundException('Пацієнта не знайдено');

    const attachments = await this.prisma.mediaAttachment.findMany({
      where: {
        laboratoryId: auth.laboratoryId,
        entityType: 'patient',
        entityId: id,
      },
      include: { uploadedBy: { select: { id: true, fullName: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return {
      ...patient,
      orders: patient.orders.map((o) => ({
        ...o,
        totalDoctorPrice: toNum(o.totalDoctorPrice),
        paidAmount: toNum(o.paidAmount),
      })),
      attachments,
    };
  }

  async create(auth: AuthContext, body: any) {
    if (!body.fullName?.trim()) {
      throw new BadRequestException('Вкажіть ПІБ пацієнта');
    }
    const doctorId =
      auth.roleCode === 'DOCTOR' && auth.doctorProfileId
        ? auth.doctorProfileId
        : body.doctorId || null;

    const created = await this.prisma.patient.create({
      data: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        doctorId,
        fullName: body.fullName.trim(),
        phone: body.phone?.trim() || null,
        email: body.email?.trim() || null,
        age: body.age != null && body.age !== '' ? Number(body.age) : null,
        gender: body.gender || null,
        defaultShade: body.defaultShade || null,
        avatarUrl: body.avatarUrl || null,
        notes: body.notes?.trim() || null,
      },
      include: {
        doctor: { select: { id: true, fullName: true, clinicName: true } },
      },
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'patients',
      action: 'PATIENT_CREATED',
      entityType: 'patient',
      entityId: created.id,
      after: { fullName: created.fullName, phone: created.phone },
    });

    return created;
  }

  async update(auth: AuthContext, id: string, body: any) {
    const existing = await this.prisma.patient.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Пацієнта не знайдено');

    const updated = await this.prisma.patient.update({
      where: { id },
      data: {
        ...(body.fullName?.trim() ? { fullName: body.fullName.trim() } : {}),
        ...(body.doctorId !== undefined ? { doctorId: body.doctorId || null } : {}),
        ...(body.phone !== undefined ? { phone: body.phone?.trim() || null } : {}),
        ...(body.email !== undefined ? { email: body.email?.trim() || null } : {}),
        ...(body.age !== undefined ? { age: body.age === '' || body.age == null ? null : Number(body.age) } : {}),
        ...(body.gender !== undefined ? { gender: body.gender || null } : {}),
        ...(body.defaultShade !== undefined ? { defaultShade: body.defaultShade || null } : {}),
        ...(body.avatarUrl !== undefined ? { avatarUrl: body.avatarUrl || null } : {}),
        ...(body.notes !== undefined ? { notes: body.notes?.trim() || null } : {}),
      },
      include: {
        doctor: { select: { id: true, fullName: true, clinicName: true } },
      },
    });

    // Keep linked orders patientName synced if fullName changed
    if (body.fullName?.trim() && body.fullName.trim() !== existing.fullName) {
      await this.prisma.order.updateMany({
        where: { laboratoryId: auth.laboratoryId, patientId: id },
        data: { patientName: updated.fullName },
      });
    }

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'patients',
      action: 'PATIENT_UPDATED',
      entityType: 'patient',
      entityId: id,
      before: { fullName: existing.fullName, phone: existing.phone },
      after: { fullName: updated.fullName, phone: updated.phone },
    });

    return updated;
  }

  async remove(auth: AuthContext, id: string) {
    const existing = await this.prisma.patient.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Пацієнта не знайдено');

    await this.prisma.patient.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'patients',
      action: 'PATIENT_DELETED',
      entityType: 'patient',
      entityId: id,
      before: { fullName: existing.fullName },
    });

    return { ok: true };
  }
}
