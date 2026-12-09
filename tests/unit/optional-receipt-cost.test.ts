// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({
  $transaction: vi.fn(),
  $queryRaw: vi.fn(),
  purchaseReceipt: { findUnique: vi.fn(), create: vi.fn() },
  productVariant: { findMany: vi.fn(), update: vi.fn() },
  inventory: { update: vi.fn() },
  inventoryMovement: { create: vi.fn() },
  auditEvent: { create: vi.fn() },
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: db }));
vi.mock("@/modules/operations/cash.service", () => ({ assertOperator: vi.fn() }));
vi.mock("@/modules/operations/stock-signals", () => ({ refreshStockSignals: vi.fn() }));
import { receiptSchema, receivePurchase } from "@/modules/operations/purchases.service";
const input = {
  idempotencyKey: "c0bd6d76-4cc2-4057-b489-b4c3540cffbd",
  items: [{ variantId: "pants", quantity: 2 }],
};
beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation((callback) => callback(db));
  db.purchaseReceipt.findUnique.mockResolvedValue(null);
  db.purchaseReceipt.create.mockResolvedValue({ id: "receipt" });
  db.productVariant.findMany.mockResolvedValue([
    {
      id: "pants",
      averageCost: 10,
      inventory: { quantityOnHand: 5 },
      product: { currency: "BRL" },
    },
  ]);
  db.inventory.update.mockResolvedValue({ id: "inventory" });
});
it("aceita somente produto e quantidade e ignora linhas com quantidade zero", () => {
  expect(
    receiptSchema.parse({
      ...input,
      items: [...input.items, { variantId: "ignored", quantity: 0 }],
    }),
  ).toMatchObject({
    freight: 0,
    invoice: "",
    notes: "",
    supplierId: null,
    items: [{ variantId: "pants", quantity: 2, unitCost: null }],
  });
  for (const items of [
    [],
    [{ variantId: "pants", quantity: 0 }],
    [{ variantId: "pants", quantity: -1 }],
  ])
    expect(receiptSchema.safeParse({ ...input, items }).success).toBe(false);
});
it("registra custo desconhecido como nulo e incrementa estoque sem fabricar custo zero", async () => {
  await receivePurchase("admin", input);
  expect(db.purchaseReceipt.create).toHaveBeenCalledWith({
    data: expect.objectContaining({
      freight: 0,
      lines: {
        create: [
          expect.objectContaining({ quantity: 2, unitCost: null, averageCost: null }),
        ],
      },
    }),
  });
  expect(db.inventory.update).toHaveBeenCalledWith({
    where: { variantId: "pants" },
    data: { quantityOnHand: { increment: 2 } },
  });
  expect(db.productVariant.update).toHaveBeenCalledWith({
    where: { id: "pants" },
    data: { averageCost: null },
  });
});
it("mantém custo zero explícito e calcula custo médio quando o custo foi informado", async () => {
  await receivePurchase("admin", {
    ...input,
    items: [{ ...input.items[0], unitCost: 0 }],
  });
  expect(db.productVariant.update).toHaveBeenCalledWith({
    where: { id: "pants" },
    data: { averageCost: 7.1429 },
  });
  expect(db.purchaseReceipt.create).toHaveBeenCalledWith({
    data: expect.objectContaining({
      lines: { create: [expect.objectContaining({ unitCost: 0 })] },
    }),
  });
});
