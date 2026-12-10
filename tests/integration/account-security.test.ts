import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { changeOwnPassword, promoteCustomer } from "@/modules/customers/security.service";

const prefix = `account-security-${randomUUID()}`;
const ids: string[] = [];
let adminId: string, customerId: string;
beforeAll(async () => {
  const admin = await prisma.user.create({
    data: {
      email: `${prefix}-admin@example.test`,
      role: "ADMIN",
      passwordHash: hashPassword("original-password"),
    },
  });
  ids.push(admin.id);
  adminId = admin.id;
  const customer = await prisma.user.create({
    data: {
      email: `${prefix}-customer@example.test`,
      passwordHash: hashPassword("customer-password"),
    },
  });
  ids.push(customer.id);
  customerId = customer.id;
});
afterAll(async () => {
  await prisma.auditEvent.deleteMany({
    where: { entity: "User", entityId: { in: ids } },
  });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});
it("senha atual errada não modifica o banco nem gera auditoria", async () => {
  await expect(
    changeOwnPassword(adminId, {
      currentPassword: "wrong-password",
      newPassword: "new-password-123",
      confirmPassword: "new-password-123",
    }),
  ).rejects.toThrow("senha atual está incorreta");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: adminId } });
  expect(verifyPassword("original-password", user.passwordHash!)).toBe(true);
  expect(await prisma.auditEvent.count({ where: { entityId: adminId } })).toBe(0);
});
it("persiste hash novo apenas na conta autenticada e audita sem senhas", async () => {
  await changeOwnPassword(adminId, {
    currentPassword: "original-password",
    newPassword: "new-password-123",
    confirmPassword: "new-password-123",
    userId: customerId,
  });
  const user = await prisma.user.findUniqueOrThrow({ where: { id: adminId } });
  expect(verifyPassword("original-password", user.passwordHash!)).toBe(false);
  expect(verifyPassword("new-password-123", user.passwordHash!)).toBe(true);
  const customer = await prisma.user.findUniqueOrThrow({ where: { id: customerId } });
  expect(verifyPassword("customer-password", customer.passwordHash!)).toBe(true);
  const event = await prisma.auditEvent.findFirstOrThrow({
    where: { entityId: adminId },
  });
  expect(event.event).toBe("USER_PASSWORD_CHANGED");
  expect(event.metadata).toBeNull();
});
it("cliente não pode conceder privilégios para si mesmo", async () => {
  await expect(promoteCustomer(customerId, { userId: customerId })).rejects.toThrow(
    "Somente administradores",
  );
  expect((await prisma.user.findUniqueOrThrow({ where: { id: customerId } })).role).toBe(
    "CUSTOMER",
  );
});
it("promoções simultâneas alteram a conta uma vez e preservam os dados de login", async () => {
  await Promise.all([
    promoteCustomer(adminId, { userId: customerId }),
    promoteCustomer(adminId, { userId: customerId }),
  ]);
  const customer = await prisma.user.findUniqueOrThrow({ where: { id: customerId } });
  expect(customer.role).toBe("ADMIN");
  expect(verifyPassword("customer-password", customer.passwordHash!)).toBe(true);
  const events = await prisma.auditEvent.findMany({
    where: { entityId: customerId, event: "USER_PROMOTED_TO_ADMIN" },
  });
  expect(events).toHaveLength(1);
  expect(events[0].actorUserId).toBe(adminId);
});
