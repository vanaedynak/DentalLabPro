import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { resolvePermissions } from '@dentallab/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { IS_PUBLIC_KEY, REQUIRED_PERMISSIONS_KEY } from '../decorators';
import type { AuthContext, JwtAccessPayload } from '../auth.types';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest();
    const header = req.headers['authorization'] as string | undefined;
    let token: string | undefined;
    if (header?.startsWith('Bearer ')) {
      token = header.slice(7);
    } else if (typeof req.query?.token === 'string' && req.query.token.length > 10) {
      // Allow token via query for direct PDF/Excel downloads
      token = req.query.token;
    }

    if (!token) {
      throw new UnauthorizedException('Missing authentication token');
    }

    let payload: JwtAccessPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, {
        secret: process.env.JWT_ACCESS_SECRET || 'dlpro_access_super_secret_key_change_me_2026_x9k2',
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }

    const requestedLabId = (req.headers['x-laboratory-id'] as string | undefined) || payload.labId;

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        memberships: {
          where: { deletedAt: null },
          include: { role: true },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('User account is inactive');
    }

    const membership =
      user.memberships.find((m) => m.laboratoryId === requestedLabId) || user.memberships[0];

    if (!membership || membership.status !== 'active') {
      throw new ForbiddenException('No active membership for this laboratory');
    }

    const rolePerms = Array.isArray(membership.role.permissionsJson)
      ? (membership.role.permissionsJson as string[])
      : [];
    const customOverrides = (membership.customPermissionsJson as any) || {};
    const effectivePerms = resolvePermissions(rolePerms, customOverrides);

    let doctorProfileId: string | null = null;
    if (membership.role.code === 'DOCTOR') {
      const doc = await this.prisma.doctor.findFirst({
        where: { laboratoryId: membership.laboratoryId, userId: user.id, deletedAt: null },
        select: { id: true },
      });
      doctorProfileId = doc?.id ?? null;
    }

    const auth: AuthContext = {
      userId: user.id,
      login: user.login,
      fullName: user.fullName,
      email: user.email,
      language: user.language,
      laboratoryId: membership.laboratoryId,
      memberId: membership.id,
      roleId: membership.roleId,
      roleCode: membership.role.code,
      roleName: membership.role.name,
      permissions: effectivePerms,
      doctorProfileId,
    };

    req.auth = auth;

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (requiredPermissions && requiredPermissions.length > 0) {
      const hasAll = requiredPermissions.every((p) => effectivePerms.has(p));
      if (!hasAll) {
        throw new ForbiddenException(
          `Insufficient permissions: requires ${requiredPermissions.join(', ')}`,
        );
      }
    }

    return true;
  }
}
