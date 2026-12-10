// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $queryRaw: m.query } }));
import { getPublicStoreContact } from "@/modules/settings/public-contact";
beforeEach(() => vi.resetAllMocks());
it("publica somente o contato do WhatsApp, sem expor dados administrativos", async () => {
  m.query.mockResolvedValue([
    {
      whatsappNumber: "+55 (51) 99999-1234",
      token: "private-token",
      preferences: "private-instructions",
    },
  ]);
  expect(await getPublicStoreContact()).toEqual({
    href: "https://wa.me/5551999991234",
    label: "+55 (51) 99999-1234",
  });
  const [sql, storeId] = m.query.mock.calls[0];
  expect(sql.join("")).not.toMatch(/token|secret|select\s+\*/i);
  expect(storeId).toBe("legacy-store");
});
it("não inventa um contato quando não há agente associado", async () => {
  m.query.mockResolvedValue([]);
  expect(await getPublicStoreContact()).toBeNull();
});
it.each(["", "javascript:alert(123)", "123", "0000000000"])(
  "não produz link com número inválido (%s)",
  async (number) => {
    m.query.mockResolvedValue([{ whatsappNumber: number }]);
    expect(await getPublicStoreContact()).toBeNull();
  },
);
