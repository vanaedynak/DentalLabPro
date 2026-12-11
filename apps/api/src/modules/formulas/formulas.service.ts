import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  calculateOrderPricing,
  evaluateSafeFormula,
  REALTIME_EVENTS,
  type CalculationRuleInput,
  type OrderItemPricingInput,
} from '@dentallab/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { newId } from '../../common/crypto';
import { toNum } from '../../common/decimal';
import type { AuthContext } from '../../common/auth.types';

@Injectable()
export class FormulasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async list(laboratoryId: string) {
    const rules = await this.prisma.calculationRule.findMany({
      where: { laboratoryId },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
    });
    return rules.map((r) => ({
      ...r,
      value: toNum(r.value),
      conditions: (r.conditionsJson as any) || {},
    }));
  }

  async getActiveRules(laboratoryId: string): Promise<CalculationRuleInput[]> {
    const rules = await this.prisma.calculationRule.findMany({
      where: { laboratoryId, isActive: true },
      orderBy: { priority: 'asc' },
    });
    return rules.map((r) => ({
      id: r.id,
      name: r.name,
      scope: r.scope as any,
      priority: r.priority,
      isActive: r.isActive,
      conditions: (r.conditionsJson as any) || {},
      actionType: r.actionType as any,
      value: toNum(r.value),
      formulaExpression: r.formulaExpression,
    }));
  }

  validateExpression(expression: string) {
    try {
      const sample = evaluateSafeFormula(expression, {
        base_doctor_price: 1000,
        base_tech_pay: 350,
        doctor_price: 1000,
        tech_pay: 350,
        material_cost: 150,
        subtotal_doctor: 3000,
        subtotal_tech: 1050,
        doctor_total: 3000,
        tech_total: 1050,
        current: 1000,
        qty: 3,
        teeth_count: 3,
        is_urgent: 1,
        is_weekend: 0,
      });
      return { valid: true, sampleResult: sample };
    } catch (err: any) {
      return { valid: false, error: err?.message || 'Invalid formula' };
    }
  }

  async create(auth: AuthContext, body: any) {
    if (!body.name?.trim() || !body.scope || !body.actionType) {
      throw new BadRequestException('Вкажіть назву правила, область і тип дії');
    }
    if (body.actionType === 'EXPRESSION') {
      const check = this.validateExpression(body.formulaExpression || '');
      if (!check.valid) throw new BadRequestException(`Помилка у формулі: ${check.error}`);
    }

    const created = await this.prisma.calculationRule.create({
      data: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        name: body.name.trim(),
        description: body.description || null,
        scope: body.scope,
        priority: Number(body.priority) || 10,
        isActive: body.isActive !== false,
        conditionsJson: body.conditions || {},
        actionType: body.actionType,
        value: Number(body.value) || 0,
        formulaExpression: body.formulaExpression || null,
      },
    });
    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'formulas',
      action: 'RULE_CREATED',
      entityType: 'calculation_rule',
      entityId: created.id,
      after: created,
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.CATALOG_UPDATED, {});
    return { ...created, value: toNum(created.value), conditions: created.conditionsJson };
  }

  async update(auth: AuthContext, id: string, body: any) {
    const existing = await this.prisma.calculationRule.findFirst({
      where: { id, laboratoryId: auth.laboratoryId },
    });
    if (!existing) throw new NotFoundException('Правило розрахунку не знайдено');

    if (body.actionType === 'EXPRESSION' || (existing.actionType === 'EXPRESSION' && body.formulaExpression)) {
      const check = this.validateExpression(body.formulaExpression ?? existing.formulaExpression ?? '');
      if (!check.valid) throw new BadRequestException(`Помилка у формулі: ${check.error}`);
    }

    const updated = await this.prisma.calculationRule.update({
      where: { id },
      data: {
        ...(body.name ? { name: body.name.trim() } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.scope ? { scope: body.scope } : {}),
        ...(body.priority !== undefined ? { priority: Number(body.priority) } : {}),
        ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
        ...(body.conditions !== undefined ? { conditionsJson: body.conditions } : {}),
        ...(body.actionType ? { actionType: body.actionType } : {}),
        ...(body.value !== undefined ? { value: Number(body.value) } : {}),
        ...(body.formulaExpression !== undefined ? { formulaExpression: body.formulaExpression } : {}),
      },
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'formulas',
      action: 'RULE_UPDATED',
      entityType: 'calculation_rule',
      entityId: id,
      before: existing,
      after: updated,
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.CATALOG_UPDATED, {});
    return { ...updated, value: toNum(updated.value), conditions: updated.conditionsJson };
  }

  async remove(auth: AuthContext, id: string) {
    const existing = await this.prisma.calculationRule.findFirst({
      where: { id, laboratoryId: auth.laboratoryId },
    });
    if (!existing) throw new NotFoundException('Правило не знайдено');
    await this.prisma.calculationRule.delete({ where: { id } });
    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'formulas',
      action: 'RULE_DELETED',
      entityType: 'calculation_rule',
      entityId: id,
      before: existing,
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.CATALOG_UPDATED, {});
    return { ok: true };
  }

  async simulate(
    laboratoryId: string,
    body: {
      doctorId?: string | null;
      technicianId?: string | null;
      priority?: 'low' | 'normal' | 'high' | 'urgent';
      isWeekend?: boolean;
      discountType?: 'none' | 'percent' | 'fixed';
      discountValue?: number;
      surchargeType?: 'none' | 'percent' | 'fixed';
      surchargeValue?: number;
      manualTotalPrice?: number | null;
      items: Array<{
        workItemId: string;
        quantity: number;
        teethCount?: number;
        manualDoctorPrice?: number | null;
        manualTechPay?: number | null;
        manualMaterialCost?: number | null;
      }>;
    },
  ) {
    const workIds = body.items.map((i) => i.workItemId).filter(Boolean);
    const [works, rules, doctor, doctorOverrides, techOverrides] = await Promise.all([
      this.prisma.workItem.findMany({ where: { laboratoryId, id: { in: workIds } } }),
      this.getActiveRules(laboratoryId),
      body.doctorId
        ? this.prisma.doctor.findFirst({ where: { id: body.doctorId, laboratoryId } })
        : null,
      body.doctorId
        ? this.prisma.doctorPriceOverride.findMany({
            where: { laboratoryId, doctorId: body.doctorId, workItemId: { in: workIds } },
          })
        : [],
      body.technicianId
        ? this.prisma.technicianRateOverride.findMany({
            where: { laboratoryId, memberId: body.technicianId, workItemId: { in: workIds } },
          })
        : [],
    ]);

    const workMap = new Map<string, any>(works.map((w) => [w.id, w] as [string, any]));
    const docOverrideMap = new Map<string, any>(
      (doctorOverrides as any[]).map((o) => [o.workItemId, o] as [string, any]),
    );
    const techOverrideMap = new Map<string, any>(
      (techOverrides as any[]).map((o) => [o.workItemId, o] as [string, any]),
    );

    const pricingInputs: OrderItemPricingInput[] = body.items.map((item) => {
      const w = workMap.get(item.workItemId);
      const docOv = docOverrideMap.get(item.workItemId);
      const techOv = techOverrideMap.get(item.workItemId);
      return {
        workItemId: item.workItemId,
        categoryId: w?.categoryId ?? null,
        quantity: Number(item.quantity) || 1,
        teethCount: Number(item.teethCount ?? item.quantity) || 1,
        baseDoctorPrice: toNum(w?.doctorPrice),
        baseTechPay: toNum(w?.technicianPay),
        baseMaterialCost: toNum(w?.materialCost),
        doctorOverridePrice: docOv?.customPrice != null ? toNum(docOv.customPrice) : null,
        doctorDiscountPct: docOv?.discountPct != null ? toNum(docOv.discountPct) : null,
        techOverrideType: (techOv?.payType as any) ?? null,
        techOverrideValue: techOv ? toNum(techOv.value) : null,
        manualDoctorPrice: item.manualDoctorPrice ?? null,
        manualTechPay: item.manualTechPay ?? null,
        manualMaterialCost: item.manualMaterialCost ?? null,
      };
    });

    return calculateOrderPricing(pricingInputs, rules, {
      priority: body.priority || 'normal',
      doctorId: body.doctorId,
      technicianId: body.technicianId,
      doctorDefaultDiscountPct: doctor ? toNum(doctor.defaultDiscountPct) : 0,
      isWeekend: body.isWeekend,
      discountType: body.discountType || 'none',
      discountValue: Number(body.discountValue) || 0,
      surchargeType: body.surchargeType || 'none',
      surchargeValue: Number(body.surchargeValue) || 0,
      manualTotalPrice:
        body.manualTotalPrice !== undefined && body.manualTotalPrice !== null && body.manualTotalPrice !== ('' as any)
          ? Number(body.manualTotalPrice)
          : null,
    });
  }
}
