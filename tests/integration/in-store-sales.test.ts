import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@/generated/prisma/client";

const gate = vi.hoisted(() => ({
  variantId: "",
  before: false,
  reached: null as (() => void) | null,
  resume: null as Promise<void> | null,
}));
vi.mock("@/modules/sales/stock", async (original) => {
  const actual = await original<typeof import("@/modules/sales/stock")>();
  return {
    sellInStoreStock: async (
      tx: Prisma.TransactionClient,
      input: Parameters<typeof actual.sellInStoreStock>[1],
    ) => {
      if (gate.variantId === input.variantId && gate.before) {
        gate.reached?.();
        await gate.resume;
      }
      await actual.sellInStoreStock(tx, input);
      if (gate.variantId === input.variantId && !gate.before) {
        gate.reached?.();
        await gate.resume;
      }
    },
  };
});
import { prisma } from "@/lib/db/prisma";
import {
  createOrder,
  type CreateOrderInput,
  getRevenueTotal,
} from "@/modules/orders/order.service";
import {
  createInStoreSale,
  cancelInStoreSale,
  quoteInStoreSale,
  searchSaleVariants,
} from "@/modules/sales/sales.service";
import { sellInStoreStock } from "@/modules/sales/stock";

// This suite is deliberately restricted to the disposable local test database.
const database = new URL(process.env.DATABASE_URL ?? "postgresql://invalid/invalid");
if (
  !["localhost", "127.0.0.1"].includes(database.hostname) ||
  database.pathname !== "/pos_test"
) {
  throw new Error(
    "Os testes de venda presencial exigem o PostgreSQL local isolado pos_test.",
  );
}
let typeId: string;
let actorId: string;
const prefix = `pos_itest_${randomUUID()}`;

beforeAll(async () => {
  await prisma.store.upsert({
    where: { id: "legacy-store" },
    update: {},
    create: { id: "legacy-store", name: "POS Test", slug: "pos-test" },
  });
  actorId = (
    await prisma.user.create({
      data: { email: `${prefix}@example.test`, role: "ADMIN", name: "Operador de teste" },
    })
  ).id;
  if (
    !(await prisma.cashSession.findFirst({
      where: { storeId: "legacy-store", closedAt: null },
    }))
  )
    await prisma.cashSession.create({
      data: { storeId: "legacy-store", openedBy: actorId, openingAmount: 10000 },
    });
  typeId = (await prisma.productType.create({ data: { name: prefix, slug: prefix } })).id;
});
afterAll(async () => {
  await prisma.$disconnect();
});

async function variant(stock = 1, reserved = 0, quarantined = 0, backorder = false) {
  const key = randomUUID();
  return prisma.productVariant.create({
    data: {
      sku: `${prefix}-${key}`,
      signature: key,
      price: 100,
      product: {
        create: {
          name: `${prefix}-${key}`,
          slug: key,
          productTypeId: typeId,
          status: "ACTIVE",
          basePrice: 100,
        },
      },
      inventory: {
        create: {
          quantityOnHand: stock,
          quantityReserved: reserved,
          quantityQuarantined: quarantined,
          allowBackorder: backorder,
        },
      },
    },
  });
}
function saleInput(id: string, quantity = 1, key = randomUUID()) {
  return {
    idempotencyKey: key,
    expectedTotal: quantity * 100,
    items: [{ variantId: id, quantity }],
  };
}
function onlineInput(item: Awaited<ReturnType<typeof variant>>): CreateOrderInput {
  return {
    customer: { name: "Cliente online de teste", email: `${randomUUID()}@example.test` },
    shippingAddress: {
      recipient: "Cliente",
      line1: "Rua Teste 1",
      city: "São Paulo",
      state: "SP",
      postalCode: "01001000",
      country: "BR",
    },
    lines: [
      {
        productId: item.productId,
        variantId: item.id,
        productName: "Produto",
        variantName: null,
        sku: item.sku,
        unitPrice: 100,
        quantity: 1,
        discount: 0,
        attributesSnapshot: [],
        imageUrl: null,
      },
    ],
    totals: {
      subtotal: 100,
      discountTotal: 0,
      shippingTotal: 0,
      grandTotal: 100,
      currency: "BRL",
    },
    shipping: { provider: "test", method: "Entrega teste" },
    idempotencyKey: randomUUID(),
  };
}

describe("vendas presenciais: transações e concorrência real", () => {
  it("buscar um SKU retorna todas as opções ativas do produto, sem truncar em 40 variantes", async () => {
    const item = await variant(3);
    const sku = `exact-sku-${randomUUID()}`;
    const inactiveSku = `inactive-only-${randomUUID()}`;
    await prisma.productVariant.update({ where: { id: item.id }, data: { sku } });
    await prisma.productVariant.createMany({
      data: [
        ...Array.from({ length: 44 }, (_, index) => ({
          productId: item.productId,
          sku: `${randomUUID()}-${index}`,
          signature: `option-${index}`,
          position: index + 1,
        })),
        {
          productId: item.productId,
          sku: inactiveSku,
          signature: "inactive",
          position: 50,
          isActive: false,
        },
      ],
    });
    const results = await searchSaleVariants(sku);
    expect(results).toHaveLength(45);
    expect(new Set(results.map((option) => option.productId))).toEqual(
      new Set([item.productId]),
    );
    expect(results.some((option) => option.id === item.id)).toBe(true);
    expect(await searchSaleVariants(inactiveSku)).toEqual([]);
  });
  it("disputa a última unidade com um checkout online: somente um canal vence", async () => {
    for (let attempt = 0; attempt < 8; attempt++) {
      const item = await variant();
      const calls =
        attempt % 2
          ? [
              createInStoreSale(actorId, saleInput(item.id)),
              createOrder(onlineInput(item)),
            ]
          : [
              createOrder(onlineInput(item)),
              createInStoreSale(actorId, saleInput(item.id)),
            ];
      const results = await Promise.allSettled(calls);
      expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      const inventory = await prisma.inventory.findUniqueOrThrow({
        where: { variantId: item.id },
      });
      expect(inventory.quantityOnHand - inventory.quantityReserved).toBe(0);
      expect(inventory.quantityOnHand).toBeGreaterThanOrEqual(0);
      expect(await prisma.orderItem.count({ where: { variantId: item.id } })).toBe(1);
    }
  });
  it("respeita reservas e quarentena, mesmo quando a variante permite encomendas", async () => {
    const item = await variant(3, 2, 1, true);
    await expect(createInStoreSale(actorId, saleInput(item.id))).rejects.toThrow(
      "Estoque insuficiente",
    );
    const inventory = await prisma.inventory.findUniqueOrThrow({
      where: { variantId: item.id },
    });
    expect([
      inventory.quantityOnHand,
      inventory.quantityReserved,
      inventory.quantityQuarantined,
    ]).toEqual([3, 2, 1]);
    expect(await prisma.orderItem.count({ where: { variantId: item.id } })).toBe(0);
  });
  it("quando a venda presencial bloqueia a última unidade primeiro, o checkout online perde", async () => {
    const item = await variant();
    let release!: () => void;
    const reached = new Promise<void>((resolve) => {
      gate.reached = resolve;
    });
    gate.variantId = item.id;
    gate.before = false;
    gate.resume = new Promise<void>((resolve) => {
      release = resolve;
    });
    const local = createInStoreSale(actorId, saleInput(item.id));
    await reached;
    const online = createOrder(onlineInput(item));
    release();
    const results = await Promise.allSettled([local, online]);
    gate.variantId = "";
    gate.reached = null;
    gate.resume = null;
    expect(results[0].status).toBe("fulfilled");
    expect(results[1].status).toBe("rejected");
    expect(
      (await prisma.inventory.findUniqueOrThrow({ where: { variantId: item.id } }))
        .quantityOnHand,
    ).toBe(0);
    expect(await prisma.orderItem.count({ where: { variantId: item.id } })).toBe(1);
  });
  it("duas vendas presenciais não conseguem consumir a mesma última unidade", async () => {
    const item = await variant();
    const results = await Promise.allSettled([
      createInStoreSale(actorId, saleInput(item.id)),
      createInStoreSale(actorId, saleInput(item.id)),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(
      (await prisma.inventory.findUniqueOrThrow({ where: { variantId: item.id } }))
        .quantityOnHand,
    ).toBe(0);
  });
  it("clique duplo/reenvio concorrente gera um pedido, uma baixa e uma auditoria", async () => {
    const item = await variant(5);
    const input = saleInput(item.id);
    const [first, second] = await Promise.all([
      createInStoreSale(actorId, input),
      createInStoreSale(actorId, input),
    ]);
    expect(first.id).toBe(second.id);
    expect(first).toMatchObject({
      salesChannel: "IN_STORE",
      status: "DELIVERED",
      paymentStatus: "PAID",
      customerEmail: null,
      shippingAddress: null,
      shippingProvider: null,
    });
    expect(Number(first.shippingTotal)).toBe(0);
    expect(await prisma.payment.count({ where: { orderId: first.id } })).toBe(0);
    expect(await prisma.stockReservation.count({ where: { orderId: first.id } })).toBe(0);
    expect(
      (await prisma.inventory.findUniqueOrThrow({ where: { variantId: item.id } }))
        .quantityOnHand,
    ).toBe(4);
    expect(
      await prisma.inventoryMovement.count({
        where: { referenceId: first.id, type: "OUT" },
      }),
    ).toBe(1);
    expect(
      await prisma.auditEvent.count({
        where: { entityId: first.id, event: "IN_STORE_SALE_COMPLETED" },
      }),
    ).toBe(1);
    await expect(
      createInStoreSale(actorId, {
        ...input,
        expectedTotal: 200,
        items: [{ variantId: item.id, quantity: 2 }],
      }),
    ).rejects.toThrow("outros itens");
  });
  it("faz rollback de todas as baixas se um item perder o estoque antes da gravação", async () => {
    const first = await variant(2);
    const second = await variant(0);
    await expect(
      prisma.$transaction(async (tx) => {
        await sellInStoreStock(tx, {
          variantId: first.id,
          quantity: 1,
          orderId: "rollback-test",
          actorId,
        });
        await sellInStoreStock(tx, {
          variantId: second.id,
          quantity: 1,
          orderId: "rollback-test",
          actorId,
        });
      }),
    ).rejects.toThrow("Estoque disponível insuficiente");
    expect(
      (await prisma.inventory.findUniqueOrThrow({ where: { variantId: first.id } }))
        .quantityOnHand,
    ).toBe(2);
    expect(
      await prisma.inventoryMovement.count({ where: { referenceId: "rollback-test" } }),
    ).toBe(0);
  });
  it("bloqueia todos os itens da venda antes de uma reserva online concorrente", async () => {
    const [first, second] = [await variant(), await variant()].sort((a, b) =>
      a.id.localeCompare(b.id),
    );
    let release!: () => void;
    const reached = new Promise<void>((resolve) => {
      gate.reached = resolve;
    });
    gate.variantId = second.id;
    gate.before = true;
    gate.resume = new Promise<void>((resolve) => {
      release = resolve;
    });
    const local = createInStoreSale(actorId, {
      ...saleInput(first.id),
      expectedTotal: 200,
      items: [
        { variantId: first.id, quantity: 1 },
        { variantId: second.id, quantity: 1 },
      ],
    });
    await reached;
    const online = createOrder(onlineInput(second)).then(
      () => "unexpected-success",
      () => "insufficient",
    );
    release();
    await local;
    expect(await online).toBe("insufficient");
    gate.variantId = "";
    gate.reached = null;
    gate.resume = null;
    for (const v of [first, second])
      expect(
        (await prisma.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
          .quantityOnHand,
      ).toBe(0);
    expect(await prisma.orderItem.count({ where: { variantId: first.id } })).toBe(1);
  });
  it("recalcula os preços no servidor e rejeita um total desatualizado", async () => {
    const item = await variant(2);
    expect(
      (await quoteInStoreSale({ items: [{ variantId: item.id, quantity: 1 }] })).pricing
        .grandTotal,
    ).toBe(100);
    await prisma.productVariant.update({ where: { id: item.id }, data: { price: 120 } });
    await expect(createInStoreSale(actorId, saleInput(item.id))).rejects.toThrow(
      "preço ou uma promoção mudou",
    );
    expect(await prisma.orderItem.count({ where: { variantId: item.id } })).toBe(0);
  });
  it("entra na receita e o cancelamento concorrente devolve estoque/receita apenas uma vez", async () => {
    const item = await variant(5);
    const before = await getRevenueTotal();
    const order = await createInStoreSale(actorId, saleInput(item.id, 2));
    expect(await getRevenueTotal()).toBe(before + 200);
    await Promise.all([
      cancelInStoreSale(actorId, order.id, "Venda desfeita"),
      cancelInStoreSale(actorId, order.id, "Reenvio do cancelamento"),
    ]);
    expect(
      (await prisma.inventory.findUniqueOrThrow({ where: { variantId: item.id } }))
        .quantityOnHand,
    ).toBe(5);
    expect(await getRevenueTotal()).toBe(before);
    expect(
      await prisma.auditEvent.count({
        where: { entityId: order.id, event: "IN_STORE_SALE_CANCELED" },
      }),
    ).toBe(1);
  });
  it("aplica as mesmas promoções da loja e registra o valor líquido", async () => {
    const item = await variant(2);
    await prisma.promotion.create({
      data: {
        name: `${prefix}-promo`,
        type: "PERCENTAGE",
        scope: "PRODUCT",
        productId: item.productId,
        value: 10,
        isActive: true,
        stackable: false,
        priority: 1,
      },
    });
    const quote = await quoteInStoreSale({
      items: [{ variantId: item.id, quantity: 1 }],
    });
    expect(quote.pricing.grandTotal).toBe(90);
    const sale = await createInStoreSale(actorId, {
      ...saleInput(item.id),
      expectedTotal: 90,
    });
    expect(Number(sale.discountTotal)).toBe(10);
    expect(Number(sale.grandTotal)).toBe(90);
    expect(
      Number(
        (await prisma.orderItem.findFirstOrThrow({ where: { orderId: sale.id } }))
          .discountTotal,
      ),
    ).toBe(10);
  });
  it("nega usuário sem permissão administrativa sem criar pedido ou baixar estoque", async () => {
    const item = await variant(2);
    await expect(createInStoreSale("not-an-admin", saleInput(item.id))).rejects.toThrow(
      "Acesso restrito",
    );
    expect(
      (await prisma.inventory.findUniqueOrThrow({ where: { variantId: item.id } }))
        .quantityOnHand,
    ).toBe(2);
  });
});
