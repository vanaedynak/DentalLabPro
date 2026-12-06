import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { REALTIME_EVENTS } from '@dentallab/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { newId } from '../../common/crypto';
import { round2, toNum } from '../../common/decimal';
import type { AuthContext } from '../../common/auth.types';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async list(laboratoryId: string) {
    const [categories, materials] = await Promise.all([
      this.prisma.materialCategory.findMany({
        where: { laboratoryId },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.material.findMany({
        where: { laboratoryId, deletedAt: null },
        include: {
          category: { select: { id: true, name: true } },
          _count: { select: { workLinks: true, movements: true } },
        },
        orderBy: { name: 'asc' },
      }),
    ]);

    const mapped = materials.map((m) => {
      const qty = toNum(m.quantityOnHand);
      const min = toNum(m.minQuantity);
      const price = toNum(m.purchasePrice);
      return {
        ...m,
        quantityOnHand: qty,
        minQuantity: min,
        purchasePrice: price,
        stockValue: round2(qty * price),
        isLowStock: qty <= min,
      };
    });

    return {
      categories,
      materials: mapped,
      summary: {
        totalItems: mapped.length,
        lowStockCount: mapped.filter((m) => m.isLowStock).length,
        totalStockValue: round2(mapped.reduce((s, m) => s + m.stockValue, 0)),
      },
    };
  }

  async createCategory(auth: AuthContext, name: string) {
    if (!name?.trim()) throw new BadRequestException('Category name is required');
    return this.prisma.materialCategory.create({
      data: { id: newId(), laboratoryId: auth.laboratoryId, name: name.trim() },
    });
  }

  async createMaterial(auth: AuthContext, body: any) {
    if (!body.name?.trim()) throw new BadRequestException('Material name is required');
    const qty = Number(body.quantityOnHand) || 0;
    const price = Number(body.purchasePrice) || 0;
    const id = newId();

    const created = await this.prisma.$transaction(async (tx) => {
      const mat = await tx.material.create({
        data: {
          id,
          laboratoryId: auth.laboratoryId,
          categoryId: body.categoryId || null,
          name: body.name.trim(),
          manufacturer: body.manufacturer || null,
          sku: body.sku || null,
          unit: body.unit || 'g',
          quantityOnHand: qty,
          minQuantity: Number(body.minQuantity) || 0,
          purchasePrice: price,
          currency: body.currency || 'UAH',
        },
      });
      if (qty > 0) {
        await tx.materialMovement.create({
          data: {
            id: newId(),
            laboratoryId: auth.laboratoryId,
            materialId: id,
            type: 'receipt',
            quantityDelta: qty,
            unitCost: price,
            totalCost: round2(qty * price),
            note: 'Початковий прихід матеріалу',
            actorId: auth.userId,
          },
        });
      }
      return mat;
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'inventory',
      action: 'MATERIAL_CREATED',
      entityType: 'material',
      entityId: id,
      after: created,
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.INVENTORY_UPDATED, {});
    return created;
  }

  async updateMaterial(auth: AuthContext, id: string, body: any) {
    const existing = await this.prisma.material.findFirst({
      where: { id, laboratoryId: auth.laboratoryId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Material not found');

    const updated = await this.prisma.material.update({
      where: { id },
      data: {
        ...(body.categoryId !== undefined ? { categoryId: body.categoryId || null } : {}),
        ...(body.name ? { name: body.name.trim() } : {}),
        ...(body.manufacturer !== undefined ? { manufacturer: body.manufacturer } : {}),
        ...(body.sku !== undefined ? { sku: body.sku } : {}),
        ...(body.unit ? { unit: body.unit } : {}),
        ...(body.minQuantity !== undefined ? { minQuantity: Number(body.minQuantity) } : {}),
        ...(body.purchasePrice !== undefined ? { purchasePrice: Number(body.purchasePrice) } : {}),
        ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
      },
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.INVENTORY_UPDATED, {});
    return updated;
  }

  async deleteMaterial(auth: AuthContext, id: string) {
    await this.prisma.material.updateMany({
      where: { id, laboratoryId: auth.laboratoryId },
      data: { deletedAt: new Date(), isActive: false },
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.INVENTORY_UPDATED, {});
    return { ok: true };
  }

  async listMovements(laboratoryId: string, materialId?: string) {
    const rows = await this.prisma.materialMovement.findMany({
      where: { laboratoryId, ...(materialId ? { materialId } : {}) },
      include: {
        material: { select: { id: true, name: true, unit: true } },
        order: { select: { id: true, orderNumber: true } },
        actor: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });
    return rows.map((r) => ({
      ...r,
      quantityDelta: toNum(r.quantityDelta),
      unitCost: toNum(r.unitCost),
      totalCost: toNum(r.totalCost),
    }));
  }

  async recordMovement(
    auth: AuthContext,
    body: {
      materialId: string;
      type: 'receipt' | 'write_off' | 'consumption' | 'adjustment';
      quantity: number;
      unitCost?: number;
      orderId?: string;
      note?: string;
    },
  ) {
    const material = await this.prisma.material.findFirst({
      where: { id: body.materialId, laboratoryId: auth.laboratoryId, deletedAt: null },
    });
    if (!material) throw new NotFoundException('Material not found');

    const rawQty = Number(body.quantity);
    if (!Number.isFinite(rawQty) || rawQty === 0) {
      throw new BadRequestException('Quantity must be non-zero');
    }

    const delta =
      body.type === 'write_off' || body.type === 'consumption'
        ? -Math.abs(rawQty)
        : body.type === 'receipt'
          ? Math.abs(rawQty)
          : rawQty;

    const unitCost = body.unitCost != null ? Number(body.unitCost) : toNum(material.purchasePrice);
    const totalCost = round2(Math.abs(delta) * unitCost);

    const movement = await this.prisma.$transaction(async (tx) => {
      await tx.material.update({
        where: { id: material.id },
        data: {
          quantityOnHand: { increment: delta },
          ...(body.type === 'receipt' && body.unitCost != null ? { purchasePrice: unitCost } : {}),
        },
      });
      return tx.materialMovement.create({
        data: {
          id: newId(),
          laboratoryId: auth.laboratoryId,
          materialId: material.id,
          orderId: body.orderId || null,
          type: body.type,
          quantityDelta: delta,
          unitCost,
          totalCost,
          note: body.note || null,
          actorId: auth.userId,
        },
      });
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'inventory',
      action: `MATERIAL_${body.type.toUpperCase()}`,
      entityType: 'material',
      entityId: material.id,
      after: { materialName: material.name, delta, totalCost, note: body.note },
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.INVENTORY_UPDATED, {});
    return { ...movement, quantityDelta: toNum(movement.quantityDelta), unitCost, totalCost };
  }

  async setWorkItemRecipe(
    auth: AuthContext,
    workItemId: string,
    links: Array<{ materialId: string; quantityPerUnit: number }>,
  ) {
    const work = await this.prisma.workItem.findFirst({
      where: { id: workItemId, laboratoryId: auth.laboratoryId },
    });
    if (!work) throw new NotFoundException('Work item not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.workItemMaterial.deleteMany({ where: { workItemId } });
      for (const l of links) {
        if (!l.materialId || Number(l.quantityPerUnit) <= 0) continue;
        await tx.workItemMaterial.create({
          data: {
            id: newId(),
            workItemId,
            materialId: l.materialId,
            quantityPerUnit: Number(l.quantityPerUnit),
          },
        });
      }
    });

    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.CATALOG_UPDATED, {});
    return { ok: true };
  }
}
