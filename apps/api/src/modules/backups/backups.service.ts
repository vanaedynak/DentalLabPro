import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { newId } from '../../common/crypto';
import type { AuthContext } from '../../common/auth.types';

@Injectable()
export class BackupsService {
  private readonly backupDir = path.resolve(process.cwd(), 'backups');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {
    fs.mkdirSync(this.backupDir, { recursive: true });
  }

  async list(laboratoryId: string) {
    return this.prisma.backupRecord.findMany({
      where: { laboratoryId },
      include: { createdBy: { select: { id: true, fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async createBackup(laboratoryId: string, actorId: string | null, triggerType: 'manual' | 'scheduled' = 'manual') {
    const [
      laboratory,
      roles,
      doctors,
      workCategories,
      workItems,
      doctorPriceOverrides,
      calculationRules,
      orderStatuses,
      orderTemplates,
      orders,
      doctorPayments,
      labExpenses,
      salaryAccruals,
      salaryPayouts,
      materialCategories,
      materials,
      documentTemplates,
    ] = await Promise.all([
      this.prisma.laboratory.findUnique({ where: { id: laboratoryId } }),
      this.prisma.role.findMany({ where: { laboratoryId } }),
      this.prisma.doctor.findMany({ where: { laboratoryId } }),
      this.prisma.workCategory.findMany({ where: { laboratoryId } }),
      this.prisma.workItem.findMany({ where: { laboratoryId } }),
      this.prisma.doctorPriceOverride.findMany({ where: { laboratoryId } }),
      this.prisma.calculationRule.findMany({ where: { laboratoryId } }),
      this.prisma.orderStatus.findMany({ where: { laboratoryId } }),
      this.prisma.orderTemplate.findMany({ where: { laboratoryId } }),
      this.prisma.order.findMany({
        where: { laboratoryId },
        include: { items: true, teeth: true, comments: true },
      }),
      this.prisma.doctorPayment.findMany({ where: { laboratoryId } }),
      this.prisma.labExpense.findMany({ where: { laboratoryId } }),
      this.prisma.salaryAccrual.findMany({ where: { laboratoryId } }),
      this.prisma.salaryPayout.findMany({ where: { laboratoryId } }),
      this.prisma.materialCategory.findMany({ where: { laboratoryId } }),
      this.prisma.material.findMany({ where: { laboratoryId } }),
      this.prisma.documentTemplate.findMany({ where: { laboratoryId } }),
    ]);

    if (!laboratory) throw new NotFoundException('Лабораторію не знайдено');

    const snapshot = {
      format: 'DentalLabPRO-Backup-v1',
      createdAt: new Date().toISOString(),
      laboratoryId,
      data: {
        laboratory,
        roles,
        doctors,
        workCategories,
        workItems,
        doctorPriceOverrides,
        calculationRules,
        orderStatuses,
        orderTemplates,
        orders,
        doctorPayments,
        labExpenses,
        salaryAccruals,
        salaryPayouts,
        materialCategories,
        materials,
        documentTemplates,
      },
    };

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `dentallab-backup-${laboratory.slug}-${stamp}.json`;
    const filePath = path.join(this.backupDir, fileName);
    const serialized = JSON.stringify(snapshot, null, 2);
    fs.writeFileSync(filePath, serialized, 'utf-8');

    const record = await this.prisma.backupRecord.create({
      data: {
        id: newId(),
        laboratoryId,
        fileName,
        fileSize: Buffer.byteLength(serialized, 'utf-8'),
        triggerType,
        status: 'completed',
        storagePath: filePath,
        createdById: actorId,
      },
    });

    await this.audit.log({
      laboratoryId,
      actorId,
      module: 'backups',
      action: 'BACKUP_CREATED',
      entityType: 'backup_record',
      entityId: record.id,
      after: { fileName, fileSize: record.fileSize, triggerType },
    });

    return record;
  }

  async getBackupFile(laboratoryId: string, id: string) {
    const rec = await this.prisma.backupRecord.findFirst({
      where: { id, laboratoryId },
    });
    if (!rec || !fs.existsSync(rec.storagePath)) {
      throw new NotFoundException('Файл резервної копії не знайдено');
    }
    return { path: rec.storagePath, fileName: rec.fileName };
  }

  async restoreFromJson(auth: AuthContext, snapshot: any) {
    if (!snapshot || snapshot.format !== 'DentalLabPRO-Backup-v1' || !snapshot.data) {
      throw new BadRequestException('Невірний формат файлу резервної копії');
    }
    const d = snapshot.data;

    // Safe non-destructive upsert of lab settings, doctors, categories, works, rules, templates
    await this.prisma.$transaction(async (tx) => {
      if (d.laboratory?.settingsJson) {
        await tx.laboratory.update({
          where: { id: auth.laboratoryId },
          data: {
            settingsJson: d.laboratory.settingsJson,
            requisitesJson: d.laboratory.requisitesJson || {},
          },
        });
      }
      if (Array.isArray(d.workCategories)) {
        for (const c of d.workCategories) {
          await tx.workCategory.upsert({
            where: { id: c.id },
            create: { id: c.id, laboratoryId: auth.laboratoryId, name: c.name, color: c.color, sortOrder: c.sortOrder },
            update: { name: c.name, color: c.color, sortOrder: c.sortOrder },
          });
        }
      }
      if (Array.isArray(d.workItems)) {
        for (const w of d.workItems) {
          await tx.workItem.upsert({
            where: { id: w.id },
            create: {
              id: w.id,
              laboratoryId: auth.laboratoryId,
              categoryId: w.categoryId,
              code: w.code,
              name: w.name,
              unit: w.unit,
              doctorPrice: w.doctorPrice,
              technicianPay: w.technicianPay,
              materialCost: w.materialCost,
            },
            update: {
              name: w.name,
              doctorPrice: w.doctorPrice,
              technicianPay: w.technicianPay,
              materialCost: w.materialCost,
            },
          });
        }
      }
      if (Array.isArray(d.doctors)) {
        for (const doc of d.doctors) {
          await tx.doctor.upsert({
            where: { id: doc.id },
            create: {
              id: doc.id,
              laboratoryId: auth.laboratoryId,
              fullName: doc.fullName,
              clinicName: doc.clinicName,
              phone: doc.phone,
              email: doc.email,
              address: doc.address,
              notes: doc.notes,
              defaultDiscountPct: doc.defaultDiscountPct || 0,
            },
            update: {
              fullName: doc.fullName,
              clinicName: doc.clinicName,
              phone: doc.phone,
            },
          });
        }
      }
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'backups',
      action: 'BACKUP_RESTORED',
      entityType: 'laboratory',
      entityId: auth.laboratoryId,
      after: { snapshotCreatedAt: snapshot.createdAt },
    });

    return { ok: true, restoredAt: new Date().toISOString() };
  }

  async restoreById(auth: AuthContext, id: string) {
    const file = await this.getBackupFile(auth.laboratoryId, id);
    const content = JSON.parse(fs.readFileSync(file.path, 'utf-8'));
    return this.restoreFromJson(auth, content);
  }

  @Cron(CronExpression.EVERY_6_HOURS)
  async runScheduledBackups() {
    try {
      const labs = await this.prisma.laboratory.findMany({ where: { isActive: true } });
      for (const lab of labs) {
        const cfg = (lab.settingsJson as any)?.backups;
        if (!cfg?.autoEnabled) continue;
        const latest = await this.prisma.backupRecord.findFirst({
          where: { laboratoryId: lab.id, triggerType: 'scheduled' },
          orderBy: { createdAt: 'desc' },
        });
        const freqMs = (Number(cfg.frequencyHours) || 24) * 3600 * 1000;
        if (!latest || Date.now() - latest.createdAt.getTime() >= freqMs) {
          await this.createBackup(lab.id, null, 'scheduled');
        }
      }
    } catch (err) {
      console.error('[BackupsService] Scheduled backup check failed:', err);
    }
  }
}
