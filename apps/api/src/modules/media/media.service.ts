import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { publishUpload, removeUpload } from '../../common/storage';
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

  async list(auth: AuthContext, entityType: string, entityId: string) {
    if (!entityType || !entityId) {
      throw new BadRequestException('Вкажіть тип і ідентифікатор запису');
    }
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

    const ext = file.originalname.toLowerCase();
    const kind =
      body.kind ||
      (ext.endsWith('.stl') || ext.endsWith('.obj') || ext.endsWith('.ply')
        ? 'stl'
        : file.mimetype.startsWith('image/')
          ? 'photo'
          : 'document');

    const storagePath = await publishUpload(file, 'media');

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

    let nextStoragePath = existing.storagePath;
    if (file) {
      nextStoragePath = await publishUpload(file, 'media');
      // Remove old file safely
      await removeUpload(existing.storagePath);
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

    await this.prisma.mediaAttachment.delete({ where: { id } });
    await removeUpload(existing.storagePath);

    if (existing.entityType === 'doctor') {
      await this.prisma.doctor.updateMany({
        where: { id: existing.entityId, avatarUrl: existing.storagePath },
        data: { avatarUrl: null },
      });
    }

    return { ok: true };
  }
}
