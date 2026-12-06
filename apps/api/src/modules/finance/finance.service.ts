import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { REALTIME_EVENTS } from '@dentallab/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { newId } from '../../common/crypto';
import { round2, toNum } from '../../common/decimal';
import type { AuthContext } from '../../common/auth.types';

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeGateway,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Computes all 5 strictly separated financial contours (never mixing accrual vs cash):
   * 1. Doctor Debt Total (AR): All non-cancelled orders total - all doctor payments
   * 2. Technician Payable Total (AP): All salary accruals - all salary payouts
   * 3. Accrued Net Profit (P&L): Period orders revenue - tech cost - material cost - lab expenses
   * 4. Actual Cash Inflow: Sum of doctor payments received in period
   * 5. Actual Staff Payouts & Cash Net Flow: Sum of salary payouts & expenses paid in period
   */
  async getSummary(laboratoryId: string, query: { from?: string; to?: string }) {
    const dateFilter: any = {};
    if (query.from) dateFilter.gte = new Date(query.from);
    if (query.to) dateFilter.lte = new Date(query.to);
    const hasDate = Object.keys(dateFilter).length > 0;

    const [
      allNonCancelledOrders,
      allDoctorPayments,
      allSalaryAccruals,
      allSalaryPayouts,
      periodOrders,
      periodPayments,
      periodExpenses,
      periodPayouts,
    ] = await Promise.all([
      this.prisma.order.findMany({
        where: { laboratoryId, deletedAt: null, status: { isCancelled: false } },
        select: { totalDoctorPrice: true },
      }),
      this.prisma.doctorPayment.findMany({
        where: { laboratoryId },
        select: { amount: true, kind: true },
      }),
      this.prisma.salaryAccrual.aggregate({
        where: { laboratoryId },
        _sum: { amount: true },
      }),
      this.prisma.salaryPayout.aggregate({
        where: { laboratoryId },
        _sum: { amount: true },
      }),
      this.prisma.order.findMany({
        where: {
          laboratoryId,
          deletedAt: null,
          status: { isCancelled: false },
          ...(hasDate ? { createdAt: dateFilter } : {}),
        },
        select: {
          totalDoctorPrice: true,
          totalTechPay: true,
          totalMaterialCost: true,
          labProfit: true,
        },
      }),
      this.prisma.doctorPayment.findMany({
        where: { laboratoryId, ...(hasDate ? { paidAt: dateFilter } : {}) },
        select: { amount: true, kind: true, paymentMethod: true },
      }),
      this.prisma.labExpense.findMany({
        where: { laboratoryId, ...(hasDate ? { expenseDate: dateFilter } : {}) },
        select: { amount: true, category: true, paymentMethod: true },
      }),
      this.prisma.salaryPayout.findMany({
        where: { laboratoryId, ...(hasDate ? { paidAt: dateFilter } : {}) },
        select: { amount: true, kind: true, paymentMethod: true },
      }),
    ]);

    // 1. Lifetime Doctor Receivables (Сколько врачи должны лаборатории)
    const lifetimeBilled = round2(
      allNonCancelledOrders.reduce((s, o) => s + toNum(o.totalDoctorPrice), 0),
    );
    const lifetimeDoctorPaid = round2(
      allDoctorPayments.reduce(
        (s, p) => (p.kind === 'refund' ? s - toNum(p.amount) : s + toNum(p.amount)),
        0,
      ),
    );
    const doctorDebtTotal = round2(Math.max(0, lifetimeBilled - lifetimeDoctorPaid));

    // 2. Lifetime Technician Payables (Сколько лаборатория должна техникам)
    const lifetimeSalaryAccrued = round2(toNum(allSalaryAccruals._sum.amount));
    const lifetimeSalaryPaid = round2(toNum(allSalaryPayouts._sum.amount));
    const technicianPayableTotal = round2(Math.max(0, lifetimeSalaryAccrued - lifetimeSalaryPaid));

    // 3. Accrued P&L for period (Сколько лаборатория заработала по начислению)
    const accruedRevenue = round2(
      periodOrders.reduce((s, o) => s + toNum(o.totalDoctorPrice), 0),
    );
    const accruedTechCost = round2(
      periodOrders.reduce((s, o) => s + toNum(o.totalTechPay), 0),
    );
    const accruedMaterialCost = round2(
      periodOrders.reduce((s, o) => s + toNum(o.totalMaterialCost), 0),
    );
    const labExpensesTotal = round2(
      periodExpenses.reduce((s, e) => s + toNum(e.amount), 0),
    );
    const accruedNetProfit = round2(
      accruedRevenue - accruedTechCost - accruedMaterialCost - labExpensesTotal,
    );

    // 4. Actual Cash Inflow (Сколько денег фактически поступило)
    const actualCashIn = round2(
      periodPayments.reduce(
        (s, p) => (p.kind === 'refund' ? s - toNum(p.amount) : s + toNum(p.amount)),
        0,
      ),
    );

    // 5. Actual Payroll Outflow (Сколько денег фактически выплачено сотрудникам)
    const actualPayrollOut = round2(
      periodPayouts.reduce((s, p) => s + toNum(p.amount), 0),
    );
    const actualCashNetFlow = round2(actualCashIn - labExpensesTotal - actualPayrollOut);

    // Breakdown by expense category & payment method
    const expensesByCategory: Record<string, number> = {};
    for (const e of periodExpenses) {
      expensesByCategory[e.category] = round2((expensesByCategory[e.category] || 0) + toNum(e.amount));
    }

    const cashInByMethod: Record<string, number> = {};
    for (const p of periodPayments) {
      const signed = p.kind === 'refund' ? -toNum(p.amount) : toNum(p.amount);
      cashInByMethod[p.paymentMethod] = round2((cashInByMethod[p.paymentMethod] || 0) + signed);
    }

    return {
      // 5 Core Contours
      doctorDebtTotal,
      technicianPayableTotal,
      accruedRevenue,
      accruedTechCost,
      accruedMaterialCost,
      labExpensesTotal,
      accruedNetProfit,
      actualCashIn,
      actualPayrollOut,
      actualCashNetFlow,
      // Breakdowns
      expensesByCategory,
      cashInByMethod,
      ordersCountInPeriod: periodOrders.length,
    };
  }

  async listPayments(laboratoryId: string, query: { doctorId?: string; orderId?: string }) {
    const rows = await this.prisma.doctorPayment.findMany({
      where: {
        laboratoryId,
        ...(query.doctorId ? { doctorId: query.doctorId } : {}),
        ...(query.orderId ? { orderId: query.orderId } : {}),
      },
      include: {
        doctor: { select: { id: true, fullName: true, clinicName: true } },
        order: { select: { id: true, orderNumber: true, patientName: true, totalDoctorPrice: true } },
        createdBy: { select: { id: true, fullName: true } },
      },
      orderBy: { paidAt: 'desc' },
      take: 200,
    });
    return rows.map((r) => ({
      ...r,
      amount: toNum(r.amount),
      order: r.order ? { ...r.order, totalDoctorPrice: toNum(r.order.totalDoctorPrice) } : null,
    }));
  }

  async createPayment(
    auth: AuthContext,
    body: {
      doctorId: string;
      orderId?: string | null;
      amount: number;
      currency?: string;
      paymentMethod?: string;
      kind?: string;
      paidAt?: string;
      comment?: string;
    },
  ) {
    const amount = Number(body.amount);
    if (!body.doctorId || !Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Doctor and positive amount are required');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.doctorPayment.create({
        data: {
          id: newId(),
          laboratoryId: auth.laboratoryId,
          doctorId: body.doctorId,
          orderId: body.orderId || null,
          amount,
          currency: body.currency || 'UAH',
          paymentMethod: body.paymentMethod || 'cash',
          kind: body.kind || 'payment',
          paidAt: body.paidAt ? new Date(body.paidAt) : new Date(),
          comment: body.comment || null,
          createdById: auth.userId,
        },
        include: { doctor: { select: { fullName: true } } },
      });

      if (body.orderId) {
        await this.recalculateOrderPaymentStatusTx(tx, body.orderId);
      }

      return payment;
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'finance',
      action: 'DOCTOR_PAYMENT_RECORDED',
      entityType: 'doctor_payment',
      entityId: created.id,
      after: {
        doctorName: created.doctor.fullName,
        orderId: body.orderId,
        amount,
        kind: created.kind,
        method: created.paymentMethod,
      },
    });

    await this.notifications.notifyLabRoles({
      laboratoryId: auth.laboratoryId,
      roleCodes: ['OWNER'],
      excludeUserId: auth.userId,
      eventType: 'payment_received',
      title: `Надходження оплати: ${amount} ${created.currency}`,
      body: `${created.doctor.fullName} (${created.paymentMethod})`,
      entityType: 'doctor_payment',
      entityId: created.id,
    });

    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.FINANCE_UPDATED, {});
    if (body.orderId) {
      this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.ORDER_UPDATED, { id: body.orderId });
    }
    return { ...created, amount: toNum(created.amount) };
  }

  async deletePayment(auth: AuthContext, id: string) {
    const existing = await this.prisma.doctorPayment.findFirst({
      where: { id, laboratoryId: auth.laboratoryId },
    });
    if (!existing) throw new NotFoundException('Payment not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.doctorPayment.delete({ where: { id } });
      if (existing.orderId) {
        await this.recalculateOrderPaymentStatusTx(tx, existing.orderId);
      }
    });

    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'finance',
      action: 'DOCTOR_PAYMENT_DELETED',
      entityType: 'doctor_payment',
      entityId: id,
      before: { amount: toNum(existing.amount), doctorId: existing.doctorId, orderId: existing.orderId },
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.FINANCE_UPDATED, {});
    return { ok: true };
  }

  private async recalculateOrderPaymentStatusTx(tx: any, orderId: string) {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { payments: true },
    });
    if (!order) return;
    const paid = round2(
      order.payments.reduce(
        (s: number, p: any) => (p.kind === 'refund' ? s - toNum(p.amount) : s + toNum(p.amount)),
        0,
      ),
    );
    const total = toNum(order.totalDoctorPrice);
    const paymentStatus =
      paid <= 0 ? 'unpaid' : paid > total ? 'overpaid' : paid >= total ? 'paid' : 'partial';
    await tx.order.update({
      where: { id: orderId },
      data: { paidAmount: Math.max(0, paid), paymentStatus },
    });
  }

  async listExpenses(laboratoryId: string, query: { category?: string; from?: string; to?: string }) {
    const where: any = { laboratoryId };
    if (query.category && query.category !== 'all') where.category = query.category;
    if (query.from || query.to) {
      where.expenseDate = {};
      if (query.from) where.expenseDate.gte = new Date(query.from);
      if (query.to) where.expenseDate.lte = new Date(query.to);
    }
    const rows = await this.prisma.labExpense.findMany({
      where,
      include: { createdBy: { select: { id: true, fullName: true } } },
      orderBy: { expenseDate: 'desc' },
      take: 200,
    });
    return rows.map((r) => ({ ...r, amount: toNum(r.amount) }));
  }

  async createExpense(auth: AuthContext, body: any) {
    const amount = Number(body.amount);
    if (!body.title?.trim() || !Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Expense title and positive amount are required');
    }
    const created = await this.prisma.labExpense.create({
      data: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        category: body.category || 'other',
        title: body.title.trim(),
        amount,
        currency: body.currency || 'UAH',
        paymentMethod: body.paymentMethod || 'bank_transfer',
        expenseDate: body.expenseDate ? new Date(body.expenseDate) : new Date(),
        supplier: body.supplier || null,
        comment: body.comment || null,
        createdById: auth.userId,
      },
    });
    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'finance',
      action: 'EXPENSE_CREATED',
      entityType: 'lab_expense',
      entityId: created.id,
      after: { title: created.title, category: created.category, amount },
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.FINANCE_UPDATED, {});
    return { ...created, amount: toNum(created.amount) };
  }

  async deleteExpense(auth: AuthContext, id: string) {
    const existing = await this.prisma.labExpense.findFirst({
      where: { id, laboratoryId: auth.laboratoryId },
    });
    if (!existing) throw new NotFoundException('Expense not found');
    await this.prisma.labExpense.delete({ where: { id } });
    await this.audit.log({
      laboratoryId: auth.laboratoryId,
      actorId: auth.userId,
      module: 'finance',
      action: 'EXPENSE_DELETED',
      entityType: 'lab_expense',
      entityId: id,
      before: { title: existing.title, amount: toNum(existing.amount) },
    });
    this.realtime.emitToLab(auth.laboratoryId, REALTIME_EVENTS.FINANCE_UPDATED, {});
    return { ok: true };
  }

  async listPayrollLedger(laboratoryId: string) {
    const [accruals, payouts] = await Promise.all([
      this.prisma.salaryAccrual.findMany({
        where: { laboratoryId },
        include: {
          member: { include: { user: { select: { id: true, fullName: true } } } },
          order: { select: { id: true, orderNumber: true, patientName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 150,
      }),
      this.prisma.salaryPayout.findMany({
        where: { laboratoryId },
        include: {
          member: { include: { user: { select: { id: true, fullName: true } } } },
          createdBy: { select: { id: true, fullName: true } },
        },
        orderBy: { paidAt: 'desc' },
        take: 150,
      }),
    ]);

    return {
      accruals: accruals.map((a) => ({ ...a, amount: toNum(a.amount) })),
      payouts: payouts.map((p) => ({ ...p, amount: toNum(p.amount) })),
    };
  }
}
