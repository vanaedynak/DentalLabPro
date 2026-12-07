import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { REALTIME_EVENTS } from '@dentallab/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { newId } from '../../common/crypto';
import { round2, toNum } from '../../common/decimal';
import type { AuthContext } from '../../common/auth.types';

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async listCatalog(laboratoryId: string, includeInactive = false) {
    const categories = await this.prisma.workCategory.findMany({
      where: { laboratoryId, ...(includeInactive ? {} : { isActive: true }) },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        workItems: {
          where: { deletedAt: null, ...(includeInactive ? {} : { isActive: true }) },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          include: {
            materialLinks: {
              include: {
                material: { select: { id: true, name: true, unit: true, purchasePrice: true } },
              },
            },
          },
        },
      },
    });

    return categories.map((c) => ({
      ...c,
      workItems: c.workItems.map((w) => {
        const dp = toNum(w.doctorPrice);
        const tp = toNum(w.technicianPay);
        const mc = toNum(w.materialCost);
        return {
          ...w,
          doctorPrice: dp,
          technicianPay: tp,
          materialCost: mc,
          labProfit: round2(dp - tp - mc),
          estimatedHours: toNum(w.estimatedHours),
          materialLinks: w.materialLinks.map((ml) => ({
            id: ml.id,
            materialId: ml.materialId,
            quantityPerUnit: toNum(ml.quantityPerUnit),
            material: {
              ...ml.material,
              purchasePrice: toNum(ml.material.purchasePrice),
            },
          })),
        };
      }),
    }));
  }

  async createCategory(auth: AuthContext, body: { name: string; color?: string; sortOrder?: number }) {
    if (!body.name?.trim()) throw new BadRequestException('Category name is required');
    const maxSort = await this.prisma.workCategory.aggregate({
      where: { laboratoryId: auth.laboratoryId },
      _max: { sortOrder: true },
    });
    const created = await this.prisma.workCategory.create({
      data: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        name: body.name.trim(),
        color: body.color || '#0D9488',
        sortOrder: body.sortOrder ?? (maxSort._max.sortOrder ?? -1) + 1,
      },
    });
    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'catalog',
      action: 'CATEGORY_CREATED',
      entityType: 'work_category',
      entityId: created.id,
      after: created,
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.CATALOG_UPDATED, {});
    return created;
  }

  async updateCategory(auth: AuthContext, id: string, body: { name?: string; color?: string; sortOrder?: number; isActive?: boolean }) {
    const existing = await this.prisma.workCategory.findFirst({ where: { id, laboratoryId: auth.laboratoryId } });
    if (!existing) throw new NotFoundException('Category not found');

    const updated = await this.prisma.workCategory.update({
      where: { id },
      data: {
        ...(body.name ? { name: body.name.trim() } : {}),
        ...(body.color ? { color: body.color } : {}),
        ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.CATALOG_UPDATED, {});
    return updated;
  }

  async deleteCategory(auth: AuthContext, id: string) {
    const existing = await this.prisma.workCategory.findFirst({
      where: { id, laboratoryId: auth.laboratoryId },
      include: { _count: { select: { workItems: { where: { deletedAt: null } } } } },
    });
    if (!existing) throw new NotFoundException('Category not found');
    if (existing._count.workItems > 0) {
      throw new BadRequestException('Спочатку перемістіть або видаліть роботи з цієї категорії');
    }
    await this.prisma.workCategory.delete({ where: { id } });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.CATALOG_UPDATED, {});
    return { ok: true };
  }

  async createWork(auth: AuthContext, body: any) {
    if (!body.name?.trim() || !body.categoryId) {
      throw new BadRequestException('Work name and categoryId are required');
    }
    const created = await this.prisma.workItem.create({
      data: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        categoryId: body.categoryId,
        code: body.code || null,
        name: body.name.trim(),
        description: body.description || null,
        unit: body.unit || 'tooth',
        doctorPrice: Number(body.doctorPrice) || 0,
        technicianPay: Number(body.technicianPay) || 0,
        materialCost: Number(body.materialCost) || 0,
        estimatedHours: Number(body.estimatedHours) || 2,
        defaultColor: body.defaultColor || '#0D9488',
        metadataJson: body.metadata || {},
        sortOrder: Number(body.sortOrder) || 0,
      },
    });
    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'catalog',
      action: 'WORK_CREATED',
      entityType: 'work_item',
      entityId: created.id,
      after: created,
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.CATALOG_UPDATED, {});
    return created;
  }

  async updateWork(auth: AuthContext, id: string, body: any) {
    const existing = await this.prisma.workItem.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Work item not found');

    const trackedFields: Array<['doctorPrice' | 'technicianPay' | 'materialCost', number | undefined]> = [
      ['doctorPrice', body.doctorPrice !== undefined ? Number(body.doctorPrice) : undefined],
      ['technicianPay', body.technicianPay !== undefined ? Number(body.technicianPay) : undefined],
      ['materialCost', body.materialCost !== undefined ? Number(body.materialCost) : undefined],
    ];

    for (const [field, nextVal] of trackedFields) {
      if (nextVal !== undefined && toNum(existing[field]) !== nextVal) {
        await this.prisma.priceChangeHistory.create({
          data: {
            id: newId(),
            laboratoryId: auth.laboratoryId,
            entityType: 'work_item',
            entityId: id,
            fieldName: field,
            oldValue: toNum(existing[field]),
            newValue: nextVal,
            reason: body.priceChangeReason || 'Оновлення прайсу',
            changedById: auth.userId,
          },
        });
      }
    }

    const updated = await this.prisma.workItem.update({
      where: { id },
      data: {
        ...(body.categoryId ? { categoryId: body.categoryId } : {}),
        ...(body.code !== undefined ? { code: body.code } : {}),
        ...(body.name ? { name: body.name.trim() } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.unit ? { unit: body.unit } : {}),
        ...(body.doctorPrice !== undefined ? { doctorPrice: Number(body.doctorPrice) } : {}),
        ...(body.technicianPay !== undefined ? { technicianPay: Number(body.technicianPay) } : {}),
        ...(body.materialCost !== undefined ? { materialCost: Number(body.materialCost) } : {}),
        ...(body.estimatedHours !== undefined ? { estimatedHours: Number(body.estimatedHours) } : {}),
        ...(body.defaultColor ? { defaultColor: body.defaultColor } : {}),
        ...(body.sortOrder !== undefined ? { sortOrder: Number(body.sortOrder) } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        ...(body.metadata ? { metadataJson: body.metadata } : {}),
      },
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'catalog',
      action: 'WORK_UPDATED',
      entityType: 'work_item',
      entityId: id,
      before: existing,
      after: updated,
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.CATALOG_UPDATED, {});
    return updated;
  }

  async deleteWork(auth: AuthContext, id: string) {
    const existing = await this.prisma.workItem.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Work item not found');
    await this.prisma.workItem.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.CATALOG_UPDATED, {});
    return { ok: true };
  }

  async listDoctorOverrides(laboratoryId: string, doctorId?: string) {
    const rows = await this.prisma.doctorPriceOverride.findMany({
      where: { laboratoryId, ...(doctorId ? { doctorId } : {}) },
      include: {
        doctor: { select: { id: true, fullName: true, clinicName: true } },
        workItem: { select: { id: true, name: true, code: true, doctorPrice: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((r) => ({
      ...r,
      customPrice: r.customPrice != null ? toNum(r.customPrice) : null,
      discountPct: r.discountPct != null ? toNum(r.discountPct) : null,
      workItem: { ...r.workItem, doctorPrice: toNum(r.workItem.doctorPrice) },
    }));
  }

  async upsertDoctorOverride(
    auth: AuthContext,
    body: { doctorId: string; workItemId: string; customPrice?: number | null; discountPct?: number | null },
  ) {
    const result = await this.prisma.doctorPriceOverride.upsert({
      where: {
        doctorId_workItemId: { doctorId: body.doctorId, workItemId: body.workItemId },
      },
      create: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        doctorId: body.doctorId,
        workItemId: body.workItemId,
        customPrice: body.customPrice ?? null,
        discountPct: body.discountPct ?? null,
      },
      update: {
        customPrice: body.customPrice ?? null,
        discountPct: body.discountPct ?? null,
      },
    });
    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'catalog',
      action: 'DOCTOR_PRICE_OVERRIDE_SAVED',
      entityType: 'doctor_price_override',
      entityId: result.id,
      after: result,
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.CATALOG_UPDATED, {});
    return result;
  }

  async deleteDoctorOverride(auth: AuthContext, id: string) {
    await this.prisma.doctorPriceOverride.deleteMany({
      where: { id, laboratoryId: auth.laboratoryId },
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.CATALOG_UPDATED, {});
    return { ok: true };
  }

  async listTechOverrides(laboratoryId: string, memberId?: string) {
    const rows = await this.prisma.technicianRateOverride.findMany({
      where: { laboratoryId, ...(memberId ? { memberId } : {}) },
      include: {
        member: { include: { user: { select: { id: true, fullName: true } } } },
        workItem: { select: { id: true, name: true, code: true, technicianPay: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((r) => ({
      ...r,
      value: toNum(r.value),
      workItem: { ...r.workItem, technicianPay: toNum(r.workItem.technicianPay) },
    }));
  }

  async upsertTechOverride(
    auth: AuthContext,
    body: { memberId: string; workItemId: string; payType: 'fixed' | 'percent'; value: number },
  ) {
    const result = await this.prisma.technicianRateOverride.upsert({
      where: {
        memberId_workItemId: { memberId: body.memberId, workItemId: body.workItemId },
      },
      create: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        memberId: body.memberId,
        workItemId: body.workItemId,
        payType: body.payType || 'fixed',
        value: Number(body.value) || 0,
      },
      update: {
        payType: body.payType || 'fixed',
        value: Number(body.value) || 0,
      },
    });
    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'catalog',
      action: 'TECH_RATE_OVERRIDE_SAVED',
      entityType: 'technician_rate_override',
      entityId: result.id,
      after: result,
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.CATALOG_UPDATED, {});
    return result;
  }

  async deleteTechOverride(auth: AuthContext, id: string) {
    await this.prisma.technicianRateOverride.deleteMany({
      where: { id, laboratoryId: auth.laboratoryId },
    });
    return { ok: true };
  }

  async getPriceHistory(laboratoryId: string) {
    const rows = await this.prisma.priceChangeHistory.findMany({
      where: { laboratoryId },
      include: { changedBy: { select: { id: true, fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => ({
      ...r,
      oldValue: toNum(r.oldValue),
      newValue: toNum(r.newValue),
    }));
  }
}
