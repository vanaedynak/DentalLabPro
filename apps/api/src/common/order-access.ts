import { PERMISSIONS } from '@dentallab/shared';
import type { AuthContext } from './auth.types';

export interface OrderAccessShape {
  doctorId: string | null;
  technicianId: string | null;
  items?: { assignedTechnicianId: string | null }[];
}

/** Whether the user may see / work with this order (lab scoping is done by the caller). */
export function canAccessOrder(auth: AuthContext, order: OrderAccessShape): boolean {
  if (auth.permissions.has(PERMISSIONS.ORDERS_VIEW_ALL)) return true;
  if (auth.roleCode === 'DOCTOR') {
    return Boolean(auth.doctorProfileId) && order.doctorId === auth.doctorProfileId;
  }
  return (
    order.technicianId === auth.memberId ||
    (order.items || []).some((it) => it.assignedTechnicianId === auth.memberId)
  );
}

/** Prisma `where` fragment limiting orders to what the user may see. Null = no limit. */
export function orderScopeWhere(auth: AuthContext): Record<string, unknown> | null {
  if (auth.permissions.has(PERMISSIONS.ORDERS_VIEW_ALL)) return null;
  if (auth.roleCode === 'DOCTOR') {
    // A doctor without a linked profile sees nothing.
    return { doctorId: auth.doctorProfileId ?? '__none__' };
  }
  return {
    OR: [
      { technicianId: auth.memberId },
      { items: { some: { assignedTechnicianId: auth.memberId } } },
    ],
  };
}
