import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { newId } from '../../common/crypto';

export interface AuditInput {
  laboratoryId: string;
  actorId?: string | null;
  module: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: any;
  after?: any;
  ipAddress?: string | null;
  userAgent?: string | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          id: newId(),
          laboratoryId: input.laboratoryId,
          actorId: input.actorId ?? null,
          module: input.module,
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId ?? null,
          beforeJson: input.before ?? undefined,
          afterJson: input.after ?? undefined,
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
        },
      });
    } catch (err) {
      // Never crash a business transaction because of audit serialization issues
      console.error('[AuditService] failed to write audit log:', err);
    }
  }

  async findAll(
    laboratoryId: string,
    query: { module?: string; search?: string; page?: number; limit?: number },
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 40));
    const where: any = { laboratoryId };
    if (query.module && query.module !== 'all') {
      where.module = query.module;
    }
    if (query.search) {
      where.OR = [
        { action: { contains: query.search, mode: 'insensitive' } },
        { entityType: { contains: query.search, mode: 'insensitive' } },
        { module: { contains: query.search, mode: 'insensitive' } },
        { actor: { fullName: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        include: {
          actor: { select: { id: true, fullName: true, login: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return { items, total, page, limit };
  }
}
