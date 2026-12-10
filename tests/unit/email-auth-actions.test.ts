// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  signIn: vi.fn(),
  register: vi.fn(),
  rate: vi.fn(),
  issue: vi.fn(),
  merge: vi.fn(),
  readCart: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next-auth", async () => ({
  AuthError: (await import("@auth/core/errors")).AuthError,
}));
vi.mock("@/auth", () => ({ signIn: m.signIn, signOut: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "127.0.0.1" }),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { user: { findUnique: vi.fn() } } }));
vi.mock("@/modules/cart/cart.service", () => ({
  readCartToken: m.readCart,
  mergeGuestCartIntoUserCart: m.merge,
}));
vi.mock("@/modules/customers/email-auth.service", () => ({
  EmailAuthError: class extends Error {},
  registerPendingCustomer: m.register,
  allowEmailAuthRequest: m.rate,
  issueEmailLink: m.issue,
  confirmCustomerEmail: vi.fn(),
  resetCustomerPassword: vi.fn(),
}));
import { registerAction, loginAction } from "@/modules/customers/auth.actions";
import { requestAuthEmailAction } from "@/modules/customers/email-auth.actions";
import { EmailNotVerifiedError } from "@/lib/auth/errors";
const values = {
  name: "Cliente",
  email: "cliente@example.com",
  password: "Password!123",
};
beforeEach(() => {
  vi.resetAllMocks();
  m.rate.mockResolvedValue(true);
  m.register.mockResolvedValue(undefined);
  m.issue.mockResolvedValue(undefined);
});
it("cadastro com senha solicita confirmação sem autenticar nem alterar carrinho", async () => {
  expect(await registerAction(values)).toEqual({ ok: true, needsVerification: true });
  expect(m.register).toHaveBeenCalledWith(values);
  expect(m.signIn).not.toHaveBeenCalled();
  expect(m.merge).not.toHaveBeenCalled();
});
it("login de cadastro pendente oferece reenvio de confirmação", async () => {
  m.signIn.mockRejectedValue(new EmailNotVerifiedError());
  expect(await loginAction(values)).toMatchObject({ ok: false, needsVerification: true });
});
it("cadastro respeita limite compartilhado sem criar conta", async () => {
  m.rate.mockResolvedValue(false);
  expect((await registerAction(values)).ok).toBe(false);
  expect(m.register).not.toHaveBeenCalled();
});
it("recuperação usa resposta genérica e não retorna link nem indica se a conta existe", async () => {
  const result = await requestAuthEmailAction({ email: values.email, purpose: "reset" });
  expect(result).toEqual({
    ok: true,
    message:
      "Se houver uma conta elegível, enviaremos um link por e-mail. Confira também o spam.",
  });
  expect(m.issue).toHaveBeenCalledWith(values.email, "reset");
});
it("recuperação limitada mantém resposta neutra sem novo envio", async () => {
  m.rate.mockResolvedValue(false);
  expect(
    (await requestAuthEmailAction({ email: values.email, purpose: "reset" })).ok,
  ).toBe(true);
  expect(m.issue).not.toHaveBeenCalled();
});
