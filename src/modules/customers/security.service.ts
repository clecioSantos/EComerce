import "server-only";

import { prisma } from "@/lib/db/prisma";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { changePasswordSchema, promoteCustomerSchema } from "./security.schemas";

export class AccountSecurityError extends Error {}

export async function changeOwnPassword(actorId: string, input: unknown) {
  const values = changePasswordSchema.parse(input);
  const user = await prisma.user.findUnique({
    where: { id: actorId },
    select: { passwordHash: true },
  });
  if (!user?.passwordHash || !verifyPassword(values.currentPassword, user.passwordHash)) {
    throw new AccountSecurityError("A senha atual está incorreta.");
  }
  const passwordHash = hashPassword(values.newPassword);
  await prisma.$transaction(async (tx) => {
    // Compare-and-swap prevents simultaneous requests from overwriting a newer password.
    const result = await tx.user.updateMany({
      where: { id: actorId, passwordHash: user.passwordHash },
      data: { passwordHash },
    });
    if (result.count !== 1) {
      throw new AccountSecurityError(
        "A senha foi alterada em outra solicitação. Tente novamente com a senha atual.",
      );
    }
    await tx.auditEvent.create({
      data: {
        event: "USER_PASSWORD_CHANGED",
        entity: "User",
        entityId: actorId,
        actorUserId: actorId,
      },
    });
  });
}

export async function promoteCustomer(actorId: string, input: unknown) {
  const { userId } = promoteCustomerSchema.parse(input);
  await prisma.$transaction(async (tx) => {
    const actor = await tx.user.findUnique({
      where: { id: actorId },
      select: { role: true },
    });
    if (actor?.role !== "ADMIN") {
      throw new AccountSecurityError(
        "Somente administradores podem conceder acesso administrativo.",
      );
    }
    const target = await tx.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (!target) throw new AccountSecurityError("Conta não encontrada.");
    if (target.role === "ADMIN") return;
    const updated = await tx.user.updateMany({
      where: { id: userId, role: "CUSTOMER" },
      data: { role: "ADMIN" },
    });
    if (updated.count === 1) {
      await tx.auditEvent.create({
        data: {
          event: "USER_PROMOTED_TO_ADMIN",
          entity: "User",
          entityId: userId,
          actorUserId: actorId,
          metadata: { previousRole: "CUSTOMER", role: "ADMIN" },
        },
      });
    }
  });
}
