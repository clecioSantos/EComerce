// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ auth: vi.fn(), find: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { user: { findUnique: m.find } } }));
import { getCurrentUser, getSession, requireAdmin } from "@/lib/auth/dal";
beforeEach(() => {
  vi.resetAllMocks();
  m.auth.mockResolvedValue({ user: { id: "owner", role: "ADMIN", sessionVersion: 0 } });
  m.find.mockResolvedValue({ id: "owner", role: "ADMIN", sessionVersion: 0 });
});
it("preserva sessões existentes de versão zero", async () => {
  expect((await getCurrentUser())?.id).toBe("owner");
  expect(await getSession()).not.toBeNull();
});
it("recuperar senha invalida leitura de sessão, dados pessoais e acesso admin antigos", async () => {
  m.find.mockResolvedValue({ id: "owner", role: "ADMIN", sessionVersion: 1 });
  expect(await getCurrentUser()).toBeNull();
  expect(await getSession()).toBeNull();
  await expect(requireAdmin()).rejects.toThrow("UNAUTHENTICATED");
});
it("autoriza privilégios atuais do banco e ignora papel antigo do JWT", async () => {
  m.find.mockResolvedValue({ id: "owner", role: "CUSTOMER", sessionVersion: 0 });
  await expect(requireAdmin()).rejects.toThrow("FORBIDDEN");
});
