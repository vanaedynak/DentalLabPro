import { Injectable } from '@nestjs/common';
import { PERMISSIONS } from '@dentallab/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { FinanceService } from '../finance/finance.service';
import { round2, toNum } from '../../common/decimal';
import type { AuthContext } from '../../common/auth.types';

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly finance: FinanceService,
  ) {}

  async getOverview(
    auth: AuthContext,
    query: { period?: 'week' | 'month' | 'quarter' | 'year'; from?: string; to?: string },
  ) {
    const now = new Date();
    const period = query.period || 'month';
    const daysBack = period === 'week' ? 7 : period === 'month' ? 30 : period === 'quarter' ? 90 : 365;
    const fromDate = query.from ? new Date(query.from) : new Date(now.getTime() - daysBack * 86400000);
    const toDate = query.to ? new Date(query.to) : now;

    const orderWhere: any = { laboratoryId: auth.laboratoryId, deletedAt: null };
    if (!auth.permissions.has(PERMISSIONS.ORDERS_VIEW_ALL)) {
      if (auth.roleCode === 'DOCTOR' && auth.doctorProfileId) {
        orderWhere.doctorId = auth.doctorProfileId;
      } else {
        orderWhere.technicianId = auth.memberId;
      }
    }

    const [allOrders, periodOrders, periodExpenses, financeSummary] = await Promise.all([
      this.prisma.order.findMany({
        where: orderWhere,
        include: {
          status: true,
          doctor: { select: { id: true, fullName: true, clinicName: true } },
          technician: { include: { user: { select: { fullName: true } } } },
        },
      }),
      this.prisma.order.findMany({
        where: {
          ...orderWhere,
          createdAt: { gte: fromDate, lte: toDate },
          status: { isCancelled: false },
        },
        include: {
          status: true,
          technician: { include: { user: { select: { fullName: true } } } },
          items: { select: { titleSnapshot: true, quantity: true, lineDoctorTotal: true } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.labExpense.findMany({
        where: {
          laboratoryId: auth.laboratoryId,
          expenseDate: { gte: fromDate, lte: toDate },
        },
      }),
      auth.permissions.has(PERMISSIONS.DASHBOARD_VIEW_FINANCE_KPIS)
        ? this.finance.getSummary(auth.laboratoryId, {
            from: fromDate.toISOString(),
            to: toDate.toISOString(),
          })
        : null,
    ]);

    const activeOrdersCount = allOrders.filter(
      (o) => !o.status.isFinal && !o.status.isCancelled,
    ).length;
    const newOrdersCount = allOrders.filter((o) => o.status.isInitial).length;
    const completedOrdersCount = allOrders.filter(
      (o) => (o.status.isFinal || o.status.code === 'READY') && o.createdAt >= fromDate,
    ).length;
    const overdueOrders = allOrders.filter(
      (o) => !o.status.isFinal && !o.status.isCancelled && o.dueDate < now,
    );

    // Time-series grouping (by day for week/month, by month for quarter/year)
    const groupByMonth = period === 'year' || period === 'quarter';
    const bucketKey = (d: Date) =>
      groupByMonth
        ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
        : `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;

    const seriesMap = new Map<
      string,
      { label: string; revenue: number; expenses: number; profit: number; orders: number }
    >();

    // Pre-seed buckets for smooth charts
    if (!groupByMonth) {
      const steps = Math.min(31, daysBack);
      for (let i = steps - 1; i >= 0; i--) {
        const d = new Date(toDate.getTime() - i * 86400000);
        const k = bucketKey(d);
        seriesMap.set(k, { label: k, revenue: 0, expenses: 0, profit: 0, orders: 0 });
      }
    }

    for (const o of periodOrders) {
      const k = bucketKey(o.createdAt);
      const entry = seriesMap.get(k) || { label: k, revenue: 0, expenses: 0, profit: 0, orders: 0 };
      const rev = toNum(o.totalDoctorPrice);
      const cost = toNum(o.totalTechPay) + toNum(o.totalMaterialCost);
      entry.revenue = round2(entry.revenue + rev);
      entry.expenses = round2(entry.expenses + cost);
      entry.profit = round2(entry.profit + (rev - cost));
      entry.orders += 1;
      seriesMap.set(k, entry);
    }

    for (const e of periodExpenses) {
      const k = bucketKey(e.expenseDate);
      const entry = seriesMap.get(k);
      if (entry) {
        const amt = toNum(e.amount);
        entry.expenses = round2(entry.expenses + amt);
        entry.profit = round2(entry.profit - amt);
      }
    }

    // Technician productivity
    const techMap = new Map<
      string,
      { name: string; ordersCount: number; unitsCount: number; earned: number }
    >();
    for (const o of periodOrders) {
      if (!o.technician) continue;
      const name = o.technician.user.fullName;
      const cur = techMap.get(name) || { name, ordersCount: 0, unitsCount: 0, earned: 0 };
      cur.ordersCount += 1;
      cur.unitsCount += o.items.reduce((s, i) => s + toNum(i.quantity), 0);
      cur.earned = round2(cur.earned + toNum(o.totalTechPay));
      techMap.set(name, cur);
    }

    // Top demanded works
    const worksMap = new Map<string, { name: string; count: number; revenue: number }>();
    for (const o of periodOrders) {
      for (const it of o.items) {
        const cur = worksMap.get(it.titleSnapshot) || { name: it.titleSnapshot, count: 0, revenue: 0 };
        cur.count = round2(cur.count + toNum(it.quantity));
        cur.revenue = round2(cur.revenue + toNum(it.lineDoctorTotal));
        worksMap.set(it.titleSnapshot, cur);
      }
    }

    const canSeeFin = auth.permissions.has(PERMISSIONS.DASHBOARD_VIEW_FINANCE_KPIS);

    // Urgent & overdue list
    const urgentList = allOrders
      .filter((o) => !o.status.isFinal && !o.status.isCancelled && (o.priority === 'urgent' || o.dueDate < now))
      .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())
      .slice(0, 8)
      .map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        patientName: o.patientName,
        doctorName: o.doctor.fullName,
        technicianName: o.technician?.user.fullName ?? null,
        status: o.status,
        priority: o.priority,
        dueDate: o.dueDate,
        isOverdue: o.dueDate < now,
        totalDoctorPrice: canSeeFin ? toNum(o.totalDoctorPrice) : null,
      }));

    return {
      period,
      from: fromDate,
      to: toDate,
      kpis: {
        activeOrders: activeOrdersCount,
        newOrders: newOrdersCount,
        completedOrders: completedOrdersCount,
        overdueOrders: overdueOrders.length,
        revenue: canSeeFin ? (financeSummary?.accruedRevenue ?? 0) : null,
        expenses: canSeeFin
          ? round2(
              (financeSummary?.labExpensesTotal ?? 0) +
                (financeSummary?.accruedTechCost ?? 0) +
                (financeSummary?.accruedMaterialCost ?? 0),
            )
          : null,
        netProfit: canSeeFin ? (financeSummary?.accruedNetProfit ?? 0) : null,
        doctorDebt: canSeeFin ? (financeSummary?.doctorDebtTotal ?? 0) : null,
        techPayroll: canSeeFin ? (financeSummary?.accruedTechCost ?? 0) : null,
        techPayable: canSeeFin ? (financeSummary?.technicianPayableTotal ?? 0) : null,
        cashIn: canSeeFin ? (financeSummary?.actualCashIn ?? 0) : null,
      },
      charts: {
        timeline: Array.from(seriesMap.values()).map((row) =>
          canSeeFin ? row : { label: row.label, orders: row.orders, revenue: 0, expenses: 0, profit: 0 },
        ),
        technicianProductivity: Array.from(techMap.values()).sort(
          (a, b) => b.unitsCount - a.unitsCount,
        ),
        topWorks: Array.from(worksMap.values())
          .sort((a, b) => b.count - a.count)
          .slice(0, 8),
      },
      urgentOrders: urgentList,
    };
  }
}
