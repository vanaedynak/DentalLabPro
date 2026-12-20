import type { PrismaService } from '../prisma/prisma.service';

/**
 * After a member is removed from a laboratory, frees the user's login and email
 * (both unique) when they belong to no other laboratory, so the same login can be
 * created again later. Orders, history and payroll keep pointing at the user row.
 */
export async function releaseUserIfOrphaned(prisma: PrismaService, userId: string | null | undefined) {
  if (!userId) return;
  const stillMember = await prisma.laboratoryMember.count({ where: { userId, deletedAt: null } });
  if (stillMember > 0) return;
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.isActive) return;
  const tag = `deleted-${Date.now().toString(36)}`;
  await prisma.user.update({
    where: { id: userId },
    data: { isActive: false, login: `${user.login}~${tag}`, email: `${tag}~${user.email}` },
  });
}
