import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  DEFAULT_LAB_SETTINGS,
  DEFAULT_ROLE_PERMISSIONS,
  DEFAULT_USER_PREFERENCES,
  REALTIME_EVENTS,
} from '@dentallab/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { newId } from '../../common/crypto';
import { removeUpload } from '../../common/storage';
import type { AuthContext } from '../../common/auth.types';

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async getAllSettings(auth: AuthContext) {
    const [lab, pref, statuses, roles, templates] = await Promise.all([
      this.prisma.laboratory.findUnique({ where: { id: auth.laboratoryId } }),
      this.prisma.userPreference.findUnique({
        where: {
          userId_laboratoryId: { userId: auth.userId, laboratoryId: auth.laboratoryId },
        },
      }),
      this.prisma.orderStatus.findMany({
        where: { laboratoryId: auth.laboratoryId },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.role.findMany({
        where: { laboratoryId: auth.laboratoryId },
        include: { _count: { select: { members: true } } },
        orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      }),
      this.prisma.orderTemplate.findMany({
        where: { laboratoryId: auth.laboratoryId },
        orderBy: { name: 'asc' },
      }),
    ]);

    if (!lab) throw new NotFoundException('Лабораторію не знайдено');

    return {
      laboratory: {
        id: lab.id,
        name: lab.name,
        slug: lab.slug,
        logoUrl: lab.logoUrl,
        address: lab.address,
        phone: lab.phone,
        email: lab.email,
        requisites: (lab.requisitesJson as any) || {},
        defaultCurrency: lab.defaultCurrency,
        timezone: lab.timezone,
      },
      config: {
        ...DEFAULT_LAB_SETTINGS,
        ...((lab.settingsJson as any) || {}),
      },
      preferences: {
        ...DEFAULT_USER_PREFERENCES,
        ...((pref?.preferencesJson as any) || {}),
      },
      statuses,
      roles,
      orderTemplates: templates,
    };
  }

  async updateLaboratory(
    auth: AuthContext,
    body: {
      name?: string;
      address?: string;
      phone?: string;
      email?: string;
      defaultCurrency?: string;
      timezone?: string;
      requisites?: Record<string, any>;
    },
  ) {
    const before = await this.prisma.laboratory.findUnique({ where: { id: auth.laboratoryId } });
    if (!before) throw new NotFoundException('Лабораторію не знайдено');

    const updated = await this.prisma.laboratory.update({
      where: { id: auth.laboratoryId },
      data: {
        ...(body.name ? { name: body.name.trim() } : {}),
        ...(body.address !== undefined ? { address: body.address } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        ...(body.email !== undefined ? { email: body.email } : {}),
        ...(body.defaultCurrency ? { defaultCurrency: body.defaultCurrency } : {}),
        ...(body.timezone ? { timezone: body.timezone } : {}),
        ...(body.requisites ? { requisitesJson: body.requisites } : {}),
      },
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'settings',
      action: 'LAB_UPDATED',
      entityType: 'laboratory',
      entityId: auth.laboratoryId,
      before,
      after: updated,
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.SETTINGS_UPDATED, { section: 'lab' });
    return updated;
  }

  async updateLogo(auth: AuthContext, logoUrl: string) {
    const before = await this.prisma.laboratory.findUnique({ where: { id: auth.laboratoryId } });
    const updated = await this.prisma.laboratory.update({
      where: { id: auth.laboratoryId },
      data: { logoUrl },
    });
    if (before?.logoUrl && before.logoUrl !== logoUrl) {
      await removeUpload(before.logoUrl);
    }
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.SETTINGS_UPDATED, { section: 'lab' });
    return { logoUrl: updated.logoUrl };
  }

  async removeLogo(auth: AuthContext) {
    const before = await this.prisma.laboratory.findUnique({ where: { id: auth.laboratoryId } });
    await this.prisma.laboratory.update({
      where: { id: auth.laboratoryId },
      data: { logoUrl: null },
    });
    if (before?.logoUrl) {
      await removeUpload(before.logoUrl);
    }
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.SETTINGS_UPDATED, { section: 'lab' });
    return { logoUrl: null };
  }

  async updateCustomShades(auth: AuthContext, raw: unknown) {
    if (!Array.isArray(raw)) throw new BadRequestException('Очікується список відтінків');
    const seen = new Set<string>();
    const shades = raw.slice(0, 100).map((s: any) => {
      const name = String(s?.name || '').trim().slice(0, 24);
      const color = String(s?.color || '').trim().toUpperCase();
      if (!name) throw new BadRequestException('Вкажіть назву відтінку');
      if (!/^#[0-9A-F]{6}$/.test(color)) throw new BadRequestException(`Невірний колір для «${name}»`);
      if (seen.has(name.toLowerCase())) throw new BadRequestException(`Відтінок «${name}» вже є`);
      seen.add(name.toLowerCase());
      return { id: String(s?.id || newId()).slice(0, 64), name, color };
    });
    const lab = await this.prisma.laboratory.findUnique({ where: { id: auth.laboratoryId } });
    if (!lab) throw new NotFoundException('Лабораторію не знайдено');
    await this.prisma.laboratory.update({
      where: { id: auth.laboratoryId },
      data: { settingsJson: { ...((lab.settingsJson as any) || {}), customShades: shades } as any },
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.SETTINGS_UPDATED, { section: 'config' });
    return { customShades: shades };
  }

  async updateConfig(auth: AuthContext, partialConfig: Record<string, any>) {
    const lab = await this.prisma.laboratory.findUnique({ where: { id: auth.laboratoryId } });
    if (!lab) throw new NotFoundException('Лабораторію не знайдено');

    const current = { ...DEFAULT_LAB_SETTINGS, ...((lab.settingsJson as any) || {}) };
    const merged = {
      ...current,
      ...partialConfig,
      notifications: {
        ...current.notifications,
        ...(partialConfig.notifications || {}),
      },
      backups: {
        ...current.backups,
        ...(partialConfig.backups || {}),
      },
    };

    await this.prisma.laboratory.update({
      where: { id: auth.laboratoryId },
      data: { settingsJson: merged as any },
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'settings',
      action: 'CONFIG_UPDATED',
      entityType: 'laboratory_settings',
      entityId: auth.laboratoryId,
      before: current,
      after: merged,
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.SETTINGS_UPDATED, { section: 'config' });
    return merged;
  }

  async getPreferences(auth: AuthContext) {
    const pref = await this.prisma.userPreference.findUnique({
      where: {
        userId_laboratoryId: { userId: auth.userId, laboratoryId: auth.laboratoryId },
      },
    });
    return {
      ...DEFAULT_USER_PREFERENCES,
      ...((pref?.preferencesJson as any) || {}),
    };
  }

  async updatePreferences(auth: AuthContext, partial: Record<string, any>) {
    const current = await this.getPreferences(auth);
    const merged = { ...current, ...partial };
    await this.prisma.userPreference.upsert({
      where: {
        userId_laboratoryId: { userId: auth.userId, laboratoryId: auth.laboratoryId },
      },
      create: {
        id: newId(),
        userId: auth.userId,
        laboratoryId: auth.laboratoryId,
        preferencesJson: merged as any,
      },
      update: {
        preferencesJson: merged as any,
      },
    });
    this.realtime.emitToUser(auth.userId, REALTIME_EVENTS.SETTINGS_UPDATED, { section: 'preferences', preferences: merged });
    return merged;
  }

  async listUserLaboratories(auth: AuthContext) {
    const memberships = await this.prisma.laboratoryMember.findMany({
      where: { userId: auth.userId, deletedAt: null, status: 'active' },
      include: { laboratory: true, role: true },
    });
    return memberships.map((m) => ({
      id: m.laboratory.id,
      name: m.laboratory.name,
      slug: m.laboratory.slug,
      defaultCurrency: m.laboratory.defaultCurrency,
      roleCode: m.role.code,
      roleName: m.role.name,
    }));
  }

  async createLaboratory(auth: AuthContext, body: { name: string; defaultCurrency?: string; address?: string; phone?: string }) {
    if (!body.name?.trim()) throw new BadRequestException('Вкажіть назву лабораторії');
    const labId = newId();
    const ownerRoleId = newId();
    const slug = `${body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20) || 'lab'}-${Date.now().toString(36)}`;

    await this.prisma.$transaction(async (tx) => {
      await tx.laboratory.create({
        data: {
          id: labId,
          name: body.name.trim(),
          slug,
          address: body.address || null,
          phone: body.phone || null,
          defaultCurrency: body.defaultCurrency || 'UAH',
          settingsJson: DEFAULT_LAB_SETTINGS as any,
        },
      });
      await tx.role.createMany({
        data: [
          { id: ownerRoleId, laboratoryId: labId, code: 'OWNER', name: 'Власник', isSystem: true, permissionsJson: DEFAULT_ROLE_PERMISSIONS.OWNER },
          { id: newId(), laboratoryId: labId, code: 'ADMIN', name: 'Адміністратор', isSystem: true, permissionsJson: DEFAULT_ROLE_PERMISSIONS.ADMIN },
          { id: newId(), laboratoryId: labId, code: 'TECHNICIAN', name: 'Зубний технік', isSystem: true, permissionsJson: DEFAULT_ROLE_PERMISSIONS.TECHNICIAN },
          { id: newId(), laboratoryId: labId, code: 'DOCTOR', name: 'Лікар', isSystem: true, permissionsJson: DEFAULT_ROLE_PERMISSIONS.DOCTOR },
        ],
      });
      await tx.orderStatus.createMany({
        data: [
          { id: newId(), laboratoryId: labId, code: 'IN_PROGRESS', name: 'В роботі', color: '#0D9488', sortOrder: 0, isInitial: true },
          { id: newId(), laboratoryId: labId, code: 'READY', name: 'Робота готова', color: '#10B981', sortOrder: 1, isFinal: true, triggersPayrollAccrual: true },
        ],
      });
      await tx.laboratoryMember.create({
        data: {
          id: newId(),
          laboratoryId: labId,
          userId: auth.userId,
          roleId: ownerRoleId,
          position: 'Власник',
        },
      });
      await tx.userPreference.create({
        data: {
          id: newId(),
          userId: auth.userId,
          laboratoryId: labId,
          preferencesJson: DEFAULT_USER_PREFERENCES as any,
        },
      });
    });

    return { id: labId, name: body.name.trim() };
  }
}
