import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ALL_PERMISSIONS, PERMISSION_GROUPS, REALTIME_EVENTS } from '@dentallab/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { newId } from '../../common/crypto';
import type { AuthContext } from '../../common/auth.types';

@Injectable()
export class RbacService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async listRoles(laboratoryId: string) {
    const roles = await this.prisma.role.findMany({
      where: { laboratoryId },
      include: { _count: { select: { members: true } } },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
    return { roles, permissionGroups: PERMISSION_GROUPS, allPermissions: ALL_PERMISSIONS };
  }

  async createRole(auth: AuthContext, body: { name: string; code?: string; description?: string; permissions: string[] }) {
    if (!body.name?.trim()) throw new BadRequestException('Вкажіть назву ролі');
    const code = (body.code || body.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_')).slice(0, 32) || `CUSTOM_${Date.now()}`;
    const validPerms = (body.permissions || []).filter((p) => (ALL_PERMISSIONS as string[]).includes(p));

    const created = await this.prisma.role.create({
      data: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        code,
        name: body.name.trim(),
        description: body.description || null,
        isSystem: false,
        permissionsJson: validPerms,
      },
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'rbac',
      action: 'ROLE_CREATED',
      entityType: 'role',
      entityId: created.id,
      after: created,
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.SETTINGS_UPDATED, { section: 'roles' });
    return created;
  }

  async updateRole(auth: AuthContext, id: string, body: { name?: string; description?: string; permissions?: string[] }) {
    const role = await this.prisma.role.findFirst({ where: { id, laboratoryId: auth.laboratoryId } });
    if (!role) throw new NotFoundException('Роль не знайдено');
    if (role.code === 'OWNER' && body.permissions) {
      throw new ForbiddenException('Неможливо обмежити права системної ролі Власника');
    }

    const updated = await this.prisma.role.update({
      where: { id },
      data: {
        ...(body.name ? { name: body.name.trim() } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.permissions
          ? { permissionsJson: body.permissions.filter((p) => (ALL_PERMISSIONS as string[]).includes(p)) }
          : {}),
      },
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'rbac',
      action: 'ROLE_UPDATED',
      entityType: 'role',
      entityId: id,
      before: role,
      after: updated,
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.SETTINGS_UPDATED, { section: 'roles' });
    return updated;
  }

  async deleteRole(auth: AuthContext, id: string) {
    const role = await this.prisma.role.findFirst({
      where: { id, laboratoryId: auth.laboratoryId },
      include: { _count: { select: { members: true } } },
    });
    if (!role) throw new NotFoundException('Роль не знайдено');
    if (role.isSystem) throw new ForbiddenException('Системну роль не можна видалити');
    if (role._count.members > 0) {
      throw new BadRequestException('Спочатку переведіть співробітників з цієї ролі на іншу');
    }

    await this.prisma.role.delete({ where: { id } });
    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'rbac',
      action: 'ROLE_DELETED',
      entityType: 'role',
      entityId: id,
      before: role,
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.SETTINGS_UPDATED, { section: 'roles' });
    return { ok: true };
  }
}
