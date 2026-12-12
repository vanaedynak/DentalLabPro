import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PERMISSIONS } from '@dentallab/shared';
import { canAccessOrder } from '../../common/order-access';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PrismaService } from '../../prisma/prisma.service';
import { newId } from '../../common/crypto';
import type { AuthContext } from '../../common/auth.types';

const ALLOWED_ENTITY_TYPES = new Set([
  'doctor',
  'order',
  'order_item',
  'comment',
  'employee',
]);

@Injectable()
export class MediaService {
  constructor(private readonly prisma: PrismaService) {}

  /** Checks the user may read or change files attached to the given record. */
  private async assertEntityAccess(
    auth: AuthContext,
    entityType: string,
    entityId: string,
    mode: 'read' | 'write',
  ) {
    const deny = () => {
      throw new ForbiddenException('Немає доступу до цих файлів');
    };
    const has = (p: string) => auth.permissions.has(p);

    if (entityType === 'doctor') {
      const own = auth.roleCode === 'DOCTOR' && auth.doctorProfileId === entityId;
      const ok = own || has(mode === 'read' ? PERMISSIONS.DOCTORS_VIEW : PERMISSIONS.DOCTORS_MANAGE);
      if (!ok) deny();
      const exists = await this.prisma.doctor.findFirst({
        where: { id: entityId, laboratoryId: auth.laboratoryId },
        select: { id: true },
      });
      if (!exists) throw new NotFoundException('Запис не знайдено');
      return;
    }

    if (entityType === 'employee') {
      const own = auth.memberId === entityId;
      const ok = own || has(mode === 'read' ? PERMISSIONS.EMPLOYEES_VIEW : PERMISSIONS.EMPLOYEES_MANAGE);
      if (!ok) deny();
      const exists = await this.prisma.laboratoryMember.findFirst({
        where: { id: entityId, laboratoryId: auth.laboratoryId },
        select: { id: true },
      });
      if (!exists) throw new NotFoundException('Запис не знайдено');
      return;
    }

    // order / order_item / comment -> resolve the owning order
    let orderId: string | null = null;
    if (entityType === 'order') orderId = entityId;
    else if (entityType === 'order_item') {
      const item = await this.prisma.orderItem.findFirst({ where: { id: entityId }, select: { orderId: true } });
      orderId = item?.orderId ?? null;
    } else if (entityType === 'comment') {
      const c = await this.prisma.orderComment.findFirst({ where: { id: entityId }, select: { orderId: true } });
      orderId = c?.orderId ?? null;
    } else {
      throw new BadRequestException('Непідтримуваний тип сутності');
    }
    if (!orderId) throw new NotFoundException('Запис не знайдено');

    const order = await this.prisma.order.findFirst({
      where: { id: orderId, laboratoryId: auth.laboratoryId, deletedAt: null },
      select: { doctorId: true, technicianId: true, items: { select: { assignedTechnicianId: true } } },
    });
    if (!order) throw new NotFoundException('Наряд не знайдено');
    if (!canAccessOrder(auth, order)) deny();
    if (mode === 'write' && !has(PERMISSIONS.ORDERS_UPLOAD_FILES)) deny();
  }

  async list(auth: AuthContext, entityType: string, entityId: string) {
    if (!entityType || !entityId) {
      throw new BadRequestException('Вкажіть тип і ідентифікатор запису');
    }
    await this.assertEntityAccess(auth, entityType, entityId, 'read');
    return this.prisma.mediaAttachment.findMany({
      where: {
        laboratoryId: auth.laboratoryId,
        entityType,
        entityId,
      },
      include: {
        uploadedBy: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async upload(
    auth: AuthContext,
    file: Express.Multer.File,
    body: {
      entityType: string;
      entityId: string;
      kind?: string;
      caption?: string;
      setAsAvatar?: string | boolean;
    },
  ) {
    if (!file) throw new BadRequestException('Файл не передано');
    if (!ALLOWED_ENTITY_TYPES.has(body.entityType)) {
      throw new BadRequestException('Непідтримуваний тип сутності');
    }
    if (!body.entityId) throw new BadRequestException('Запис для прикріплення файлу не вибрано');
    await this.assertEntityAccess(auth, body.entityType, body.entityId, 'write');

    const ext = file.originalname.toLowerCase();
    const kind =
      body.kind ||
      (ext.endsWith('.stl') || ext.endsWith('.obj') || ext.endsWith('.ply')
        ? 'stl'
        : file.mimetype.startsWith('image/')
          ? 'photo'
          : 'document');

    const storagePath = `/uploads/media/${file.filename}`;

    const created = await this.prisma.mediaAttachment.create({
      data: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        entityType: body.entityType,
        entityId: body.entityId,
        uploadedById: auth.userId,
        fileName: file.originalname,
        mimeType: file.mimetype || 'application/octet-stream',
        fileSize: file.size,
        storagePath,
        kind,
        caption: body.caption?.trim() || null,
      },
      include: {
        uploadedBy: { select: { id: true, fullName: true } },
      },
    });

    const wantAvatar = body.setAsAvatar === true || body.setAsAvatar === 'true';
    if (wantAvatar && file.mimetype.startsWith('image/')) {
      if (body.entityType === 'doctor') {
        await this.prisma.doctor.updateMany({
          where: { id: body.entityId, laboratoryId: auth.laboratoryId },
          data: { avatarUrl: storagePath },
        });
      } else if (body.entityType === 'employee') {
        const mem = await this.prisma.laboratoryMember.findFirst({
          where: { id: body.entityId, laboratoryId: auth.laboratoryId },
        });
        if (mem) {
          await this.prisma.user.update({
            where: { id: mem.userId },
            data: { avatarUrl: storagePath },
          });
        }
      }
    }

    return created;
  }

  async replace(
    auth: AuthContext,
    id: string,
    file?: Express.Multer.File,
    body?: { caption?: string; kind?: string },
  ) {
    const existing = await this.prisma.mediaAttachment.findFirst({
      where: { id, laboratoryId: auth.laboratoryId },
    });
    if (!existing) throw new NotFoundException('Вкладення не знайдено');
    await this.assertEntityAccess(auth, existing.entityType, existing.entityId, 'write');

    let nextStoragePath = existing.storagePath;
    if (file) {
      nextStoragePath = `/uploads/media/${file.filename}`;
      // Remove old file safely
      this.tryRemoveDiskFile(existing.storagePath);
    }

    const updated = await this.prisma.mediaAttachment.update({
      where: { id },
      data: {
        ...(file
          ? {
              fileName: file.originalname,
              mimeType: file.mimetype || existing.mimeType,
              fileSize: file.size,
              storagePath: nextStoragePath,
            }
          : {}),
        ...(body?.caption !== undefined ? { caption: body.caption?.trim() || null } : {}),
        ...(body?.kind ? { kind: body.kind } : {}),
      },
      include: {
        uploadedBy: { select: { id: true, fullName: true } },
      },
    });

    // If this attachment was used as avatar, update avatar reference too
    if (file && existing.storagePath) {
      if (existing.entityType === 'doctor') {
        await this.prisma.doctor.updateMany({
          where: { id: existing.entityId, avatarUrl: existing.storagePath },
          data: { avatarUrl: nextStoragePath },
        });
      }
    }

    return updated;
  }

  async remove(auth: AuthContext, id: string) {
    const existing = await this.prisma.mediaAttachment.findFirst({
      where: { id, laboratoryId: auth.laboratoryId },
    });
    if (!existing) throw new NotFoundException('Вкладення не знайдено');
    await this.assertEntityAccess(auth, existing.entityType, existing.entityId, 'write');

    await this.prisma.mediaAttachment.delete({ where: { id } });
    this.tryRemoveDiskFile(existing.storagePath);

    if (existing.entityType === 'doctor') {
      await this.prisma.doctor.updateMany({
        where: { id: existing.entityId, avatarUrl: existing.storagePath },
        data: { avatarUrl: null },
      });
    }

    return { ok: true };
  }

  private tryRemoveDiskFile(storagePath?: string | null) {
    if (!storagePath || !storagePath.startsWith('/uploads/')) return;
    try {
      const rel = storagePath.replace(/^\/uploads\//, '');
      const abs = path.resolve(process.cwd(), 'uploads', rel);
      if (fs.existsSync(abs)) fs.unlinkSync(abs);
    } catch {}
  }
}
