// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import type { NextAuthConfig } from "next-auth";
const m = vi.hoisted(() => ({
  config: null as unknown,
  auth: vi.fn(),
  find: vi.fn(),
  update: vi.fn(),
  cart: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next-auth", async () => {
  const original = await import("@auth/core/errors");
  return {
    ...original,
    default: (config: unknown) => {
      m.config = config;
      return { auth: m.auth, signIn: vi.fn(), signOut: vi.fn(), handlers: {} };
    },
  };
});
vi.mock("@/lib/db/prisma", () => ({
  prisma: { user: { findUnique: m.find, update: m.update } },
}));
vi.mock("@auth/prisma-adapter", () => ({ PrismaAdapter: () => ({}) }));
vi.mock("@/lib/auth/options", () => ({ googleConfigured: () => true }));
vi.mock("@/modules/cart/cart.service", () => ({
  readCartToken: m.cart,
  mergeGuestCartIntoUserCart: vi.fn(),
}));
import "@/auth";
const config = () => m.config as NextAuthConfig;
const signIn = () => config().callbacks!.signIn!;
const args = (verified: boolean | null | undefined) => ({
  user: { id: "owner", email: "owner@example.com" },
  account: { provider: "google", type: "oidc" as const, providerAccountId: "google-sub" },
  profile: { email: "owner@example.com", email_verified: verified },
});
beforeEach(() => {
  vi.resetAllMocks();
  m.auth.mockResolvedValue(null);
  m.cart.mockResolvedValue(null);
});
it.each([false, undefined, null])(
  "recusa perfil Google cujo e-mail não está verificado (%s)",
  async (verified) => {
    expect(await signIn()(args(verified))).toBe(false);
  },
);
it("aceita somente o perfil Google verificado e mantém a proteção padrão contra vinculação automática", async () => {
  expect(await signIn()(args(true))).toBe(true);
  expect(config().providers).toHaveLength(2);
  // No allowDangerousEmailAccountLinking override is configured.
  expect(JSON.stringify(config().providers)).not.toContain(
    "allowDangerousEmailAccountLinking",
  );
});
it("não conecta uma conta Google de outro e-mail à sessão existente", async () => {
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  m.find.mockResolvedValue({ email: "another@example.com" });
  expect(await signIn()(args(true))).toBe("/conta?google=wrong-email");
});
it("conecta Google ao mesmo e-mail quando o titular já está autenticado", async () => {
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  m.find.mockResolvedValue({ email: "owner@example.com" });
  expect(await signIn()(args(true))).toBe(true);
});
it("marca o e-mail como confirmado após o login Google autorizado", async () => {
  await config().events!.signIn!({
    user: { id: "owner", email: "owner@example.com" },
    account: { provider: "google", type: "oidc", providerAccountId: "sub" },
  });
  expect(m.update).toHaveBeenCalledWith({
    where: { id: "owner" },
    data: { emailVerified: expect.any(Date) },
  });
});
