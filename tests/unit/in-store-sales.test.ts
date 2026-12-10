import { describe, expect, it } from "vitest";
import { inStoreCartSchema, inStoreSaleSchema } from "@/modules/sales/schemas";

describe("validação de vendas presenciais", () => {
  it("aceita venda sem cliente, pagamento online ou endereço", () => {
    expect(
      inStoreSaleSchema.safeParse({
        idempotencyKey: "a16aa752-b6a9-4ec9-8b56-dae3e032c7bb",
        expectedTotal: 10,
        items: [{ variantId: "blue-m", quantity: 1 }],
      }).success,
    ).toBe(true);
  });
  it("rejeita quantidades inválidas e linhas duplicadas", () => {
    for (const quantity of [0, -1, 1.5, 1000])
      expect(
        inStoreCartSchema.safeParse({ items: [{ variantId: "blue-m", quantity }] })
          .success,
      ).toBe(false);
    expect(
      inStoreCartSchema.safeParse({
        items: [
          { variantId: "blue-m", quantity: 1 },
          { variantId: "blue-m", quantity: 2 },
        ],
      }).success,
    ).toBe(false);
  });
  it("exige chave idempotente e valor confirmado", () => {
    expect(
      inStoreSaleSchema.safeParse({ items: [{ variantId: "blue-m", quantity: 1 }] })
        .success,
    ).toBe(false);
  });
});
