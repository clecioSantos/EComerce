// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  current: vi.fn(),
  read: vi.fn(),
  txRead: vi.fn(),
  update: vi.fn(),
  audit: vi.fn(),
  transaction: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ getCurrentUser: m.current }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    user: { findUnique: m.read },
    $transaction: m.transaction,
  },
}));
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  changePasswordAction,
  promoteCustomerAction,
} from "@/modules/customers/security.actions";
const oldHash = hashPassword("original-password");
const valid = {
  currentPassword: "original-password",
  newPassword: "new-password-123",
  confirmPassword: "new-password-123",
};
beforeEach(() => {
  vi.resetAllMocks();
  m.current.mockResolvedValue({ id: "actor", role: "CUSTOMER" });
  m.read.mockResolvedValue({ passwordHash: oldHash });
  m.txRead.mockImplementation(async ({ where }: { where: { id: string } }) => ({
    role: where.id === "actor" ? "ADMIN" : "CUSTOMER",
  }));
  m.update.mockResolvedValue({ count: 1 });
  m.transaction.mockImplementation(async (callback) =>
    callback({
      user: { findUnique: m.txRead, updateMany: m.update },
      auditEvent: { create: m.audit },
    }),
  );
});
it("altera somente a senha do usuário autenticado com hash real e sem gravar segredos na auditoria", async () => {
  expect(await changePasswordAction({ ...valid, userId: "someone-else" })).toEqual({
    ok: true,
  });
  expect(m.read).toHaveBeenCalledWith({
    where: { id: "actor" },
    select: { passwordHash: true },
  });
  const update = m.update.mock.calls[0][0];
  expect(update.where).toEqual({ id: "actor", passwordHash: oldHash });
  expect(verifyPassword(valid.newPassword, update.data.passwordHash)).toBe(true);
  expect(verifyPassword(valid.currentPassword, update.data.passwordHash)).toBe(false);
  expect(JSON.stringify(m.audit.mock.calls)).not.toContain("password-123");
  expect(m.audit.mock.calls[0][0].data).toMatchObject({
    event: "USER_PASSWORD_CHANGED",
    actorUserId: "actor",
    entityId: "actor",
  });
});
it("recusa senha atual incorreta sem alterar a conta", async () => {
  const result = await changePasswordAction({
    ...valid,
    currentPassword: "wrong-password",
  });
  expect(result).toMatchObject({ ok: false, error: "A senha atual está incorreta." });
  expect(m.update).not.toHaveBeenCalled();
});
it.each([
  { ...valid, newPassword: "short", confirmPassword: "short" },
  { ...valid, confirmPassword: "different" },
  {
    ...valid,
    newPassword: valid.currentPassword,
    confirmPassword: valid.currentPassword,
  },
  { ...valid, newPassword: "á".repeat(37), confirmPassword: "á".repeat(37) },
])(
  "valida comprimento, confirmação, reutilização e limite UTF-8 do bcrypt",
  async (input) => {
    expect((await changePasswordAction(input)).ok).toBe(false);
    expect(m.update).not.toHaveBeenCalled();
  },
);
it("exige login para trocar senha", async () => {
  m.current.mockResolvedValue(null);
  expect((await changePasswordAction(valid)).ok).toBe(false);
  expect(m.read).not.toHaveBeenCalled();
});
it("evita sobrescrever uma senha alterada por outra solicitação", async () => {
  m.update.mockResolvedValue({ count: 0 });
  expect((await changePasswordAction(valid)).ok).toBe(false);
  expect(m.audit).not.toHaveBeenCalled();
});
it.each([null, { id: "actor", role: "CUSTOMER" }])(
  "impede visitante e cliente de promover contas, mesmo enviando papel de admin",
  async (user) => {
    m.current.mockResolvedValue(user);
    expect(
      (await promoteCustomerAction({ userId: "target", role: "ADMIN", actorId: "admin" }))
        .ok,
    ).toBe(false);
    expect(m.transaction).not.toHaveBeenCalled();
  },
);
it("confere novamente no banco a permissão administrativa", async () => {
  m.current.mockResolvedValue({ id: "actor", role: "ADMIN" });
  m.txRead.mockResolvedValue({ role: "CUSTOMER" });
  expect((await promoteCustomerAction({ userId: "target" })).ok).toBe(false);
  expect(m.update).not.toHaveBeenCalled();
});
it("promove cliente e registra quem concedeu o acesso", async () => {
  m.current.mockResolvedValue({ id: "actor", role: "ADMIN" });
  expect(await promoteCustomerAction({ userId: "target", role: "CUSTOMER" })).toEqual({
    ok: true,
  });
  expect(m.update).toHaveBeenCalledWith({
    where: { id: "target", role: "CUSTOMER" },
    data: { role: "ADMIN" },
  });
  expect(m.audit.mock.calls[0][0].data).toMatchObject({
    event: "USER_PROMOTED_TO_ADMIN",
    entityId: "target",
    actorUserId: "actor",
  });
});
it("não repete a promoção nem a auditoria de uma conta já administrativa", async () => {
  m.current.mockResolvedValue({ id: "actor", role: "ADMIN" });
  m.txRead.mockResolvedValue({ role: "ADMIN" });
  expect((await promoteCustomerAction({ userId: "target" })).ok).toBe(true);
  expect(m.update).not.toHaveBeenCalled();
  expect(m.audit).not.toHaveBeenCalled();
});
it("trata conta removida sem alterar outras contas", async () => {
  m.current.mockResolvedValue({ id: "actor", role: "ADMIN" });
  m.txRead.mockResolvedValueOnce({ role: "ADMIN" }).mockResolvedValueOnce(null);
  expect(await promoteCustomerAction({ userId: "missing" })).toMatchObject({
    ok: false,
    error: "Conta não encontrada.",
  });
  expect(m.update).not.toHaveBeenCalled();
});
