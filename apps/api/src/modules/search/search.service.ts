import { BadRequestException, Injectable } from '@nestjs/common';
import { PERMISSIONS } from '@dentallab/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { newId } from '../../common/crypto';
import { toNum } from '../../common/decimal';
import type { AuthContext } from '../../common/auth.types';

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async globalSearch(auth: AuthContext, q: string) {
    const query = (q || '').trim();
    if (!query) {
      return { orders: [], doctors: [], works: [], employees: [] };
    }

    const orderScope: any = { laboratoryId: auth.laboratoryId, deletedAt: null };
    if (!auth.permissions.has(PERMISSIONS.ORDERS_VIEW_ALL)) {
      if (auth.roleCode === 'DOCTOR' && auth.doctorProfileId) {
        orderScope.doctorId = auth.doctorProfileId;
      } else {
        orderScope.AND = [
          {
            OR: [
              { technicianId: auth.memberId },
              { technicianIds: { has: auth.memberId } },
              { items: { some: { assignedTechnicianId: auth.memberId } } },
            ],
          },
        ];
      }
    }

    const [orders, doctors, works, employees] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          ...orderScope,
          OR: [
            { orderNumber: { contains: query, mode: 'insensitive' } },
            { patientName: { contains: query, mode: 'insensitive' } },
            { comment: { contains: query, mode: 'insensitive' } },
            { doctor: { fullName: { contains: query, mode: 'insensitive' } } },
            ...(auth.roleCode === 'DOCTOR'
              ? []
              : [{ technician: { user: { fullName: { contains: query, mode: 'insensitive' } } } }]),
            { status: { name: { contains: query, mode: 'insensitive' } } },
            { items: { some: { titleSnapshot: { contains: query, mode: 'insensitive' } } } },
            { teeth: { some: { toothCode: { contains: query } } } },
          ],
        },
        include: {
          doctor: { select: { fullName: true } },
          status: { select: { name: true, color: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.prisma.doctor.findMany({
        where: {
          laboratoryId: auth.laboratoryId,
          deletedAt: null,
          ...(auth.roleCode === 'DOCTOR' && auth.doctorProfileId
            ? { id: auth.doctorProfileId }
            : {}),
          OR: [
            { fullName: { contains: query, mode: 'insensitive' } },
            { clinicName: { contains: query, mode: 'insensitive' } },
            { phone: { contains: query, mode: 'insensitive' } },
          ],
        },
        take: 6,
      }),
      this.prisma.workItem.findMany({
        where: {
          laboratoryId: auth.laboratoryId,
          deletedAt: null,
          OR: [
            { name: { contains: query, mode: 'insensitive' } },
            { code: { contains: query, mode: 'insensitive' } },
          ],
        },
        include: { category: { select: { name: true } } },
        take: 8,
      }),
      auth.roleCode === 'DOCTOR'
        ? Promise.resolve([])
        : this.prisma.laboratoryMember.findMany({
            where: {
              laboratoryId: auth.laboratoryId,
              deletedAt: null,
              user: {
                OR: [
                  { fullName: { contains: query, mode: 'insensitive' } },
                  { phone: { contains: query, mode: 'insensitive' } },
                ],
              },
            },
            include: { user: { select: { fullName: true, phone: true } }, role: { select: { name: true } } },
            take: 6,
          }),
    ]);

    return {
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        patientName: o.patientName,
        doctorName: o.doctor.fullName,
        status: o.approvalStatus === 'pending' ? { name: 'Очікує підтвердження', color: '#F59E0B' } : o.status,
        dueDate: o.dueDate,
      })),
      doctors: doctors.map((d) => ({
        id: d.id,
        fullName: d.fullName,
        clinicName: d.clinicName,
        phone: d.phone,
      })),
      works: works.map((w) => ({
        id: w.id,
        code: w.code,
        name: w.name,
        categoryName: w.category.name,
        doctorPrice: toNum(w.doctorPrice),
      })),
      employees: employees.map((e) => ({
        id: e.id,
        fullName: e.user.fullName,
        roleName: e.role.name,
        position: e.position,
      })),
    };
  }

  async listSavedFilters(auth: AuthContext, module?: string) {
    return this.prisma.savedFilter.findMany({
      where: {
        laboratoryId: auth.laboratoryId,
        ...(module ? { module } : {}),
        OR: [{ userId: auth.userId }, { isShared: true }],
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createSavedFilter(
    auth: AuthContext,
    body: { module: string; name: string; filter: Record<string, any>; isShared?: boolean },
  ) {
    if (!body.name?.trim() || !body.module) {
      throw new BadRequestException('Вкажіть назву та розділ');
    }
    return this.prisma.savedFilter.create({
      data: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        userId: auth.userId,
        module: body.module,
        name: body.name.trim(),
        filterJson: body.filter || {},
        isShared: Boolean(body.isShared),
      },
    });
  }

  async deleteSavedFilter(auth: AuthContext, id: string) {
    await this.prisma.savedFilter.deleteMany({
      where: { id, laboratoryId: auth.laboratoryId, userId: auth.userId },
    });
    return { ok: true };
  }
}
