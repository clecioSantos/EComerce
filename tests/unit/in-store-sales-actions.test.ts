// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const calls = vi.hoisted(() => ({
  admin: vi.fn(),
  search: vi.fn(),
  quote: vi.fn(),
  create: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ requireAdmin: calls.admin }));
vi.mock("@/modules/sales/sales.service", () => ({
  searchSaleVariants: calls.search,
  quoteInStoreSale: calls.quote,
  createInStoreSale: calls.create,
  cancelInStoreSale: calls.cancel,
}));
import {
  searchSaleVariantsAction,
  quoteInStoreSaleAction,
  createInStoreSaleAction,
  cancelInStoreSaleAction,
} from "@/modules/sales/sales.actions";
beforeEach(() => {
  vi.resetAllMocks();
  calls.admin.mockResolvedValue({ id: "actual-admin" });
});
describe("permissões das vendas presenciais", () => {
  it("bloqueia busca, cotação, venda e cancelamento para não administradores", async () => {
    calls.admin.mockRejectedValue(new Error("FORBIDDEN"));
    for (const result of await Promise.all([
      searchSaleVariantsAction("x"),
      quoteInStoreSaleAction({}),
      createInStoreSaleAction({}),
      cancelInStoreSaleAction({}),
    ]))
      expect(result).toMatchObject({
        ok: false,
        error: "Acesso restrito a administradores.",
      });
    for (const service of [calls.search, calls.quote, calls.create, calls.cancel])
      expect(service).not.toHaveBeenCalled();
  });
  it("valida a venda antes de gravar e usa o operador autenticado", async () => {
    expect((await createInStoreSaleAction({ items: [] })).ok).toBe(false);
    expect(calls.create).not.toHaveBeenCalled();
    calls.create.mockResolvedValue({ id: "order", number: "ORD", status: "DELIVERED" });
    const input = {
      actorId: "forged-admin",
      idempotencyKey: "a16aa752-b6a9-4ec9-8b56-dae3e032c7bb",
      expectedTotal: 10,
      items: [{ variantId: "blue-m", quantity: 1 }],
    };
    expect((await createInStoreSaleAction(input)).ok).toBe(true);
    expect(calls.create).toHaveBeenCalledWith(
      "actual-admin",
      expect.not.objectContaining({ actorId: "forged-admin" }),
    );
  });
});
