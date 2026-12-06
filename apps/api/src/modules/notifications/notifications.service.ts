import { Injectable } from '@nestjs/common';
import { REALTIME_EVENTS } from '@dentallab/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { newId } from '../../common/crypto';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async notifyUser(params: {
    laboratoryId: string;
    userId: string;
    eventType: string;
    title: string;
    body: string;
    entityType?: string;
    entityId?: string;
  }) {
    const item = await this.prisma.notification.create({
      data: {
        id: newId(),
        laboratoryId: params.laboratoryId,
        userId: params.userId,
        eventType: params.eventType,
        title: params.title,
        body: params.body,
        entityType: params.entityType ?? null,
        entityId: params.entityId ?? null,
      },
    });
    this.realtime.emitToUser(params.userId, REALTIME_EVENTS.NOTIFICATION_NEW, item);
    return item;
  }

  async notifyLabRoles(params: {
    laboratoryId: string;
    roleCodes: string[];
    excludeUserId?: string;
    eventType: string;
    title: string;
    body: string;
    entityType?: string;
    entityId?: string;
  }) {
    const members = await this.prisma.laboratoryMember.findMany({
      where: {
        laboratoryId: params.laboratoryId,
        status: 'active',
        deletedAt: null,
        role: { code: { in: params.roleCodes } },
      },
      select: { userId: true },
    });

    const uniqueUserIds = Array.from(new Set(members.map((m) => m.userId))).filter(
      (id) => id !== params.excludeUserId,
    );

    for (const userId of uniqueUserIds) {
      await this.notifyUser({
        laboratoryId: params.laboratoryId,
        userId,
        eventType: params.eventType,
        title: params.title,
        body: params.body,
        entityType: params.entityType,
        entityId: params.entityId,
      });
    }
  }

  async listForUser(laboratoryId: string, userId: string, onlyUnread = false) {
    const [items, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: {
          laboratoryId,
          userId,
          ...(onlyUnread ? { isRead: false } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.notification.count({
        where: { laboratoryId, userId, isRead: false },
      }),
    ]);
    return { items, unreadCount };
  }

  async markRead(userId: string, id: string) {
    await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });
    return { ok: true };
  }

  async markAllRead(laboratoryId: string, userId: string) {
    await this.prisma.notification.updateMany({
      where: { laboratoryId, userId, isRead: false },
      data: { isRead: true },
    });
    return { ok: true };
  }
}
