import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
const mail = vi.hoisted(() => ({ send: vi.fn(), configured: vi.fn(() => true) }));
vi.mock("@/modules/customers/auth-mail", () => ({
  sendAuthMail: mail.send,
  authMailConfigured: mail.configured,
}));
import { prisma } from "@/lib/db/prisma";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  authorizeCustomer,
  allowEmailAuthRequest,
  confirmCustomerEmail,
  issueEmailLink,
  registerPendingCustomer,
  resetCustomerPassword,
} from "@/modules/customers/email-auth.service";

const prefix = `email-auth-${randomUUID()}`;
let sequence = 0;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const password = "OriginalPassword!123";
beforeEach(() => {
  mail.send.mockReset().mockResolvedValue(undefined);
  mail.configured.mockReturnValue(true);
});
async function register() {
  const email = `${prefix}-${++sequence}@example.test`;
  await registerPendingCustomer({ name: "Cliente de teste", email, password });
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  return { user, token: mail.send.mock.calls.at(-1)![2] as string };
}
async function reset(token: string) {
  return resetCustomerPassword({
    token,
    password: "NewPassword!456",
    confirmPassword: "NewPassword!456",
  });
}
afterAll(async () => {
  const users = await prisma.user.findMany({
    where: { email: { startsWith: prefix } },
    select: { id: true },
  });
  const ids = users.map((u) => u.id);
  await prisma.auditEvent.deleteMany({
    where: { entity: "User", entityId: { in: ids } },
  });
  await prisma.verificationToken.deleteMany({
    where: {
      OR: [
        ...ids.flatMap((id) => [
          { identifier: { startsWith: `verify:${id}:` } },
          { identifier: { startsWith: `reset:${id}:` } },
        ]),
        { identifier: `auth-rate:${digest(prefix)}` },
      ],
    },
  });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});
it("cadastro fica pendente, não inicia login e guarda somente o hash do link", async () => {
  const { user, token } = await register();
  expect(user.emailVerified).toBeNull();
  expect(user.role).toBe("CUSTOMER");
  expect(verifyPassword(password, user.passwordHash!)).toBe(true);
  await expect(authorizeCustomer({ email: user.email, password })).rejects.toMatchObject({
    code: "email_not_verified",
  });
  const stored = await prisma.verificationToken.findUniqueOrThrow({
    where: { token: digest(token) },
  });
  expect(stored.token).not.toBe(token);
  expect(stored.expires.getTime() - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1000);
  await confirmCustomerEmail(token);
  expect((await authorizeCustomer({ email: user.email, password }))?.id).toBe(user.id);
  await expect(confirmCustomerEmail(token)).rejects.toThrow(/utilizado|inválido/);
});
it("repetir cadastro não substitui senha nem envia e-mails em sequência", async () => {
  const { user } = await register();
  await registerPendingCustomer({
    name: "Outro nome",
    email: user.email,
    password: "AttackerPassword!123",
  });
  const current = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  expect(verifyPassword(password, current.passwordHash!)).toBe(true);
  expect(mail.send).toHaveBeenCalledTimes(1);
});
it("confirmação simultânea consome o link uma única vez", async () => {
  const { user, token } = await register();
  const results = await Promise.allSettled([
    confirmCustomerEmail(token),
    confirmCustomerEmail(token),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(
    await prisma.auditEvent.count({
      where: { entityId: user.id, event: "USER_EMAIL_VERIFIED" },
    }),
  ).toBe(1);
});
it("link expirado ou de confirmação não permite redefinir senha", async () => {
  const { token } = await register();
  await expect(reset(token)).rejects.toThrow(/inválido/);
  await prisma.verificationToken.update({
    where: { token: digest(token) },
    data: { expires: new Date(Date.now() - 1000) },
  });
  await expect(confirmCustomerEmail(token)).rejects.toThrow(/expirou/);
});
it("recuperação altera a senha, confirma a propriedade do e-mail e invalida sessões antigas", async () => {
  const { user } = await register();
  await issueEmailLink(user.email, "reset");
  const token = mail.send.mock.calls.at(-1)![2];
  const stored = await prisma.verificationToken.findUniqueOrThrow({
    where: { token: digest(token) },
  });
  expect(stored.expires.getTime() - Date.now()).toBeLessThanOrEqual(30 * 60 * 1000);
  await reset(token);
  const current = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  expect(verifyPassword("NewPassword!456", current.passwordHash!)).toBe(true);
  expect(current.emailVerified).not.toBeNull();
  expect(current.sessionVersion).toBe(user.sessionVersion + 1);
  expect(await authorizeCustomer({ email: user.email, password })).toBeNull();
  await expect(reset(token)).rejects.toThrow(/utilizado|inválido/);
});
it("duas redefinições com o mesmo link só podem alterar a senha uma vez", async () => {
  const { user } = await register();
  await issueEmailLink(user.email, "reset");
  const token = mail.send.mock.calls.at(-1)![2];
  const results = await Promise.allSettled([reset(token), reset(token)]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).sessionVersion,
  ).toBe(1);
});
it.each(["email", "password"])(
  "alterar %s do cadastro invalida links anteriores",
  async (field) => {
    const { user } = await register();
    await issueEmailLink(user.email, "reset");
    const token = mail.send.mock.calls.at(-1)![2];
    await prisma.user.update({
      where: { id: user.id },
      data:
        field === "email"
          ? { email: `${prefix}-${++sequence}@example.test` }
          : { passwordHash: hashPassword("ChangedPassword!789") },
    });
    await expect(reset(token)).rejects.toThrow(/não é mais válido/);
  },
);
it("e-mail desconhecido não gera link nem revela existência de conta", async () => {
  await expect(
    issueEmailLink(`${prefix}-missing@example.test`, "reset"),
  ).resolves.toBeUndefined();
  expect(mail.send).not.toHaveBeenCalled();
});
it("falha SMTP mantém conta pendente e permite reenviar sem usar token não entregue", async () => {
  mail.send.mockRejectedValueOnce(new Error("SMTP offline"));
  const email = `${prefix}-${++sequence}@example.test`;
  await expect(
    registerPendingCustomer({ name: "Teste", email, password }),
  ).rejects.toThrow(/enviar o e-mail/);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  expect(user.emailVerified).toBeNull();
  expect(
    await prisma.verificationToken.count({
      where: { identifier: { startsWith: `verify:${user.id}:` } },
    }),
  ).toBe(0);
  await expect(issueEmailLink(email, "verify")).resolves.toBeUndefined();
});
it("sem remetente configurado não cria um cadastro impossível de confirmar", async () => {
  mail.configured.mockReturnValue(false);
  const email = `${prefix}-${++sequence}@example.test`;
  await expect(
    registerPendingCustomer({ name: "Teste", email, password }),
  ).rejects.toThrow(/indisponível/);
  expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
});
it("limite compartilhado entre solicitações paralelas evita rajadas de e-mails", async () => {
  const results = await Promise.all(
    Array.from({ length: 8 }, () => allowEmailAuthRequest(prefix)),
  );
  expect(results.filter(Boolean)).toHaveLength(5);
});
