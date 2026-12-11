import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'node:crypto';
import {
  DEFAULT_LAB_SETTINGS,
  DEFAULT_ROLE_PERMISSIONS,
  DEFAULT_USER_PREFERENCES,
  resolvePermissions,
} from '@dentallab/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { hashPassword, hashToken, newId, verifyPassword } from '../../common/crypto';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../../common/auth.types';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly audit: AuditService,
  ) {}

  private signAccessToken(userId: string, labId: string): string {
    return this.jwtService.sign(
      { sub: userId, labId },
      {
        secret: process.env.JWT_ACCESS_SECRET || 'dlpro_access_super_secret_key_change_me_2026_x9k2',
        expiresIn: (process.env.JWT_ACCESS_TTL || '15m') as any,
      },
    );
  }

  private async createRefreshToken(userId: string, deviceName?: string, platform = 'web') {
    const raw = randomBytes(48).toString('hex');
    const expiresAt = new Date(Date.now() + 30 * 86400000);
    await this.prisma.refreshToken.create({
      data: {
        id: newId(),
        userId,
        tokenHash: hashToken(raw),
        deviceName: deviceName || 'Browser',
        platform,
        expiresAt,
      },
    });
    return raw;
  }

  async buildSessionResponse(userId: string, requestedLabId?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        memberships: {
          where: { deletedAt: null, status: 'active' },
          include: {
            role: true,
            laboratory: true,
          },
        },
      },
    });

    if (!user || !user.isActive || user.memberships.length === 0) {
      throw new UnauthorizedException('Користувач не має доступу до жодної активної лабораторії');
    }

    const activeMembership =
      user.memberships.find((m) => m.laboratoryId === requestedLabId) || user.memberships[0];

    const rolePerms = Array.isArray(activeMembership.role.permissionsJson)
      ? (activeMembership.role.permissionsJson as string[])
      : [];
    const effectivePermissions = Array.from(
      resolvePermissions(rolePerms, activeMembership.customPermissionsJson as any),
    );

    const prefRow = await this.prisma.userPreference.findUnique({
      where: {
        userId_laboratoryId: {
          userId: user.id,
          laboratoryId: activeMembership.laboratoryId,
        },
      },
    });

    const labSettings = {
      ...DEFAULT_LAB_SETTINGS,
      ...((activeMembership.laboratory.settingsJson as any) || {}),
    };

    return {
      user: {
        id: user.id,
        login: user.login,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        avatarUrl: user.avatarUrl,
        language: user.language,
      },
      activeLaboratory: {
        id: activeMembership.laboratory.id,
        name: activeMembership.laboratory.name,
        slug: activeMembership.laboratory.slug,
        logoUrl: activeMembership.laboratory.logoUrl,
        defaultCurrency: activeMembership.laboratory.defaultCurrency,
        timezone: activeMembership.laboratory.timezone,
        settings: labSettings,
      },
      activeMembership: {
        id: activeMembership.id,
        position: activeMembership.position,
        roleId: activeMembership.role.id,
        roleCode: activeMembership.role.code,
        roleName: activeMembership.role.name,
      },
      laboratories: user.memberships.map((m) => ({
        id: m.laboratory.id,
        name: m.laboratory.name,
        roleName: m.role.name,
        roleCode: m.role.code,
      })),
      permissions: effectivePermissions,
      preferences: {
        ...DEFAULT_USER_PREFERENCES,
        ...((prefRow?.preferencesJson as any) || {}),
      },
    };
  }

  async login(body: { identifier: string; password: string; deviceName?: string; platform?: string }) {
    const idf = (body.identifier || '').trim().toLowerCase();
    if (!idf || !body.password) {
      throw new BadRequestException('Вкажіть логін і пароль');
    }

    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { login: { equals: idf, mode: 'insensitive' } },
          { email: { equals: idf, mode: 'insensitive' } },
        ],
      },
    });

    if (!user || !user.isActive || !verifyPassword(body.password, user.passwordHash)) {
      throw new UnauthorizedException('Невірний логін або пароль');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const session = await this.buildSessionResponse(user.id);
    const accessToken = this.signAccessToken(user.id, session.activeLaboratory.id);
    const refreshToken = await this.createRefreshToken(user.id, body.deviceName, body.platform);

    await this.audit.log({
      laboratoryId: session.activeLaboratory.id,
      actorId: user.id,
      module: 'auth',
      action: 'LOGIN',
      entityType: 'user',
      entityId: user.id,
      after: { platform: body.platform || 'web' },
    });

    return { accessToken, refreshToken, ...session };
  }

  async registerLaboratory(body: {
    labName: string;
    fullName: string;
    login: string;
    email: string;
    password: string;
    phone?: string;
    currency?: string;
  }) {
    if (!body.labName || !body.fullName || !body.login || !body.email || !body.password) {
      throw new BadRequestException('Заповніть усі обов’язкові поля');
    }
    if (body.password.length < 6) {
      throw new BadRequestException('Пароль має містити щонайменше 6 символів');
    }

    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [
          { login: { equals: body.login.trim(), mode: 'insensitive' } },
          { email: { equals: body.email.trim(), mode: 'insensitive' } },
        ],
      },
    });
    if (existing) {
      throw new ConflictException('Користувач з таким логіном або email вже існує');
    }

    const labId = newId();
    const userId = newId();
    const ownerRoleId = newId();
    const slug = `${body.labName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'lab'}-${Date.now().toString(36)}`;

    await this.prisma.$transaction(async (tx) => {
      await tx.laboratory.create({
        data: {
          id: labId,
          name: body.labName.trim(),
          slug,
          defaultCurrency: body.currency || 'UAH',
          settingsJson: DEFAULT_LAB_SETTINGS as any,
        },
      });

      await tx.role.createMany({
        data: [
          {
            id: ownerRoleId,
            laboratoryId: labId,
            code: 'OWNER',
            name: 'Власник',
            isSystem: true,
            permissionsJson: DEFAULT_ROLE_PERMISSIONS.OWNER,
          },
          {
            id: newId(),
            laboratoryId: labId,
            code: 'ADMIN',
            name: 'Адміністратор',
            isSystem: true,
            permissionsJson: DEFAULT_ROLE_PERMISSIONS.ADMIN,
          },
          {
            id: newId(),
            laboratoryId: labId,
            code: 'TECHNICIAN',
            name: 'Зубний технік',
            isSystem: true,
            permissionsJson: DEFAULT_ROLE_PERMISSIONS.TECHNICIAN,
          },
          {
            id: newId(),
            laboratoryId: labId,
            code: 'DOCTOR',
            name: 'Лікар',
            isSystem: true,
            permissionsJson: DEFAULT_ROLE_PERMISSIONS.DOCTOR,
          },
        ],
      });

      await tx.orderStatus.createMany({
        data: [
          { id: newId(), laboratoryId: labId, code: 'NEW', name: 'Новий', color: '#6366F1', sortOrder: 0, isInitial: true },
          { id: newId(), laboratoryId: labId, code: 'ACCEPTED', name: 'Прийнятий', color: '#3B82F6', sortOrder: 1 },
          { id: newId(), laboratoryId: labId, code: 'IN_PROGRESS', name: 'В роботі', color: '#0D9488', sortOrder: 2 },
          { id: newId(), laboratoryId: labId, code: 'TRY_IN', name: 'На примірці', color: '#F59E0B', sortOrder: 3 },
          { id: newId(), laboratoryId: labId, code: 'REWORK', name: 'На доопрацюванні', color: '#EF4444', sortOrder: 4 },
          { id: newId(), laboratoryId: labId, code: 'READY', name: 'Готовий', color: '#10B981', sortOrder: 5, triggersPayrollAccrual: true },
          { id: newId(), laboratoryId: labId, code: 'DELIVERED', name: 'Виданий', color: '#059669', sortOrder: 6, isFinal: true, triggersPayrollAccrual: true },
          { id: newId(), laboratoryId: labId, code: 'CANCELLED', name: 'Скасований', color: '#64748B', sortOrder: 7, isCancelled: true },
        ],
      });

      await tx.user.create({
        data: {
          id: userId,
          login: body.login.trim().toLowerCase(),
          email: body.email.trim().toLowerCase(),
          passwordHash: hashPassword(body.password),
          fullName: body.fullName.trim(),
          phone: body.phone || null,
          language: 'uk',
        },
      });

      await tx.laboratoryMember.create({
        data: {
          id: newId(),
          laboratoryId: labId,
          userId,
          roleId: ownerRoleId,
          position: 'Власник лабораторії',
        },
      });

      await tx.userPreference.create({
        data: {
          id: newId(),
          userId,
          laboratoryId: labId,
          preferencesJson: DEFAULT_USER_PREFERENCES as any,
        },
      });
    });

    const session = await this.buildSessionResponse(userId, labId);
    const accessToken = this.signAccessToken(userId, labId);
    const refreshToken = await this.createRefreshToken(userId, 'Registration', 'web');
    return { accessToken, refreshToken, ...session };
  }

  async refresh(refreshToken: string, requestedLabId?: string) {
    if (!refreshToken) throw new UnauthorizedException('Сеанс завершився. Увійдіть знову');
    const hashed = hashToken(refreshToken);
    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashed },
    });

    if (!record || record.revokedAt || record.expiresAt < new Date()) {
      throw new UnauthorizedException('Сеанс завершився. Увійдіть знову');
    }

    await this.prisma.refreshToken.update({
      where: { id: record.id },
      data: { revokedAt: new Date() },
    });

    const session = await this.buildSessionResponse(record.userId, requestedLabId);
    const newAccess = this.signAccessToken(record.userId, session.activeLaboratory.id);
    const newRefresh = await this.createRefreshToken(
      record.userId,
      record.deviceName ?? undefined,
      record.platform,
    );

    return { accessToken: newAccess, refreshToken: newRefresh, ...session };
  }

  async logout(refreshToken?: string) {
    if (refreshToken) {
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash: hashToken(refreshToken) },
        data: { revokedAt: new Date() },
      });
    }
    return { ok: true };
  }

  async switchLab(auth: AuthContext, targetLabId: string) {
    const membership = await this.prisma.laboratoryMember.findFirst({
      where: {
        userId: auth.userId,
        laboratoryId: targetLabId,
        deletedAt: null,
        status: 'active',
      },
    });
    if (!membership) {
      throw new UnauthorizedException('Ви не маєте доступу до цієї лабораторії');
    }
    const session = await this.buildSessionResponse(auth.userId, targetLabId);
    const accessToken = this.signAccessToken(auth.userId, targetLabId);
    return { accessToken, ...session };
  }

  async updateProfile(
    auth: AuthContext,
    body: { fullName?: string; phone?: string; language?: string; currentPassword?: string; newPassword?: string },
  ) {
    const data: any = {};
    if (body.fullName) data.fullName = body.fullName.trim();
    if (body.phone !== undefined) data.phone = body.phone;
    if (body.language && ['uk', 'ru', 'en'].includes(body.language)) {
      data.language = body.language;
    }

    if (body.newPassword) {
      if (body.newPassword.length < 6) {
        throw new BadRequestException('Новий пароль має містити щонайменше 6 символів');
      }
      const user = await this.prisma.user.findUnique({ where: { id: auth.userId } });
      if (!user || !body.currentPassword || !verifyPassword(body.currentPassword, user.passwordHash)) {
        throw new BadRequestException('Поточний пароль вказано невірно');
      }
      data.passwordHash = hashPassword(body.newPassword);
    }

    await this.prisma.user.update({
      where: { id: auth.userId },
      data,
    });

    return this.buildSessionResponse(auth.userId, auth.laboratoryId);
  }
}
