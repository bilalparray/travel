import type { PrismaClient } from '../../generated/prisma/client.js';

const publicAdmin = { id: true, displayName: true, email: true, role: true } as const;

export function createAuthRepository(prisma: PrismaClient) {
  function activeSession(id: string, adminId: string, now: Date) {
    return { id, adminId, revokedAt: null, expiresAt: { gt: now }, admin: { disabledAt: null } };
  }

  function audit(actorAdminId: string, entityId: string, action: 'CREATE' | 'REVOKE_SESSION') {
    return { actorAdminId, entityId, action, entityType: 'ADMIN_SESSION' };
  }

  return {
    findAccount(email: string) {
      return prisma.adminAccount.findUnique({
        where: { email },
        select: { ...publicAdmin, disabledAt: true, passwordHash: true },
      });
    },
    async createSession(
      id: string,
      adminId: string,
      expiresAt: Date,
      digest: Uint8Array<ArrayBuffer>,
    ) {
      await prisma.$transaction([
        prisma.adminSession.create({ data: { id, adminId, expiresAt, refreshTokenHash: digest } }),
        prisma.auditLog.create({ data: audit(adminId, id, 'CREATE') }),
      ]);
    },
    async findActiveSession(id: string, adminId: string) {
      return prisma.adminSession.findFirst({
        where: activeSession(id, adminId, new Date()),
        select: { expiresAt: true, admin: { select: publicAdmin } },
      });
    },
    async rotateSession(
      id: string,
      adminId: string,
      currentDigest: Uint8Array<ArrayBuffer>,
      nextDigest: Uint8Array<ArrayBuffer>,
    ) {
      return prisma.$transaction(async (tx) => {
        const where = activeSession(id, adminId, new Date());
        const rotated = await tx.adminSession.updateMany({
          where: { ...where, refreshTokenHash: currentDigest },
          data: { refreshTokenHash: nextDigest, lastUsedAt: new Date() },
        });
        if (rotated.count === 1) return true;

        // A correctly signed refresh token for this active session lost the digest check.
        // Commit the revocation before returning an authentication error to the caller.
        const revoked = await tx.adminSession.updateMany({
          where: { ...where, refreshTokenHash: { not: currentDigest } },
          data: { revokedAt: new Date() },
        });
        if (revoked.count === 1) {
          await tx.auditLog.create({ data: audit(adminId, id, 'REVOKE_SESSION') });
        }
        return false;
      });
    },
    async revokeSession(id: string, adminId: string) {
      await prisma.$transaction(async (tx) => {
        const revoked = await tx.adminSession.updateMany({
          where: { id, adminId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        if (revoked.count === 1) {
          await tx.auditLog.create({ data: audit(adminId, id, 'REVOKE_SESSION') });
        }
      });
    },
  };
}

export type AuthRepository = ReturnType<typeof createAuthRepository>;
