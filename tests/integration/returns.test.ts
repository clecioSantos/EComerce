import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, expect, it, vi } from "vitest";
const gateway = vi.hoisted(() => ({
  port: 0,
  loseNextResponse: false,
  refunds: new Map<string, { id: string; amount: number }>(),
  paymentAmounts: new Map<string, number>(),
}));
vi.mock("@/lib/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/env")>();
  return {
    getEnv: () => ({
      ...original.getEnv(),
      MERCADOPAGO_ENVIRONMENT: "sandbox",
      MERCADOPAGO_SANDBOX_ACCESS_TOKEN: "TEST-local-returns",
      MERCADOPAGO_API_URL: `http://127.0.0.1:${gateway.port}`,
    }),
  };
});
import { prisma } from "@/lib/db/prisma";
import {
  receiveReturn,
  quoteReturn,
  settleReturnManually,
  refundReturn,
  inspectReturnLine,
} from "@/modules/returns/returns.service";
import { cancelInStoreSale } from "@/modules/sales/sales.service";
import { cancelOrder, getRevenueTotal } from "@/modules/orders/order.service";
import { refundOrder } from "@/modules/payments/payment.service";
import type { ReceiveReturnInput } from "@/modules/returns/schemas";

const prefix = `returns-${randomUUID()}`;
let server: Server, actorId: string, customerId: string, typeId: string;
async function variant(price = 4, stock = 5) {
  const product = await prisma.product.create({
    data: {
      name: prefix,
      slug: `${prefix}-${randomUUID()}`,
      productTypeId: typeId,
      basePrice: price,
      status: "ACTIVE",
    },
  });
  return prisma.productVariant.create({
    data: {
      productId: product.id,
      sku: `${prefix}-${randomUUID()}`,
      signature: randomUUID(),
      inventory: { create: { quantityOnHand: stock } },
    },
  });
}
async function sold(online = false) {
  const v = await variant();
  const order = await prisma.order.create({
    data: {
      number: `${prefix}-${randomUUID()}`,
      userId: customerId,
      salesChannel: online ? "ONLINE" : "IN_STORE",
      status: "DELIVERED",
      paymentStatus: "PAID",
      customerName: "Devolução local",
      subtotal: 12,
      discountTotal: 2,
      grandTotal: online ? 13 : 10,
      shippingTotal: online ? 2 : 0,
      financingTotal: online ? 1 : 0,
      customerEmail: online ? "local@example.test" : null,
      shippingAddress: online ? { city: "São Paulo", postalCode: "01000000" } : undefined,
      items: {
        create: {
          productId: v.productId,
          variantId: v.id,
          productName: prefix,
          sku: v.sku,
          unitPrice: 4,
          quantity: 3,
          total: 12,
          discountTotal: 2,
        },
      },
    },
    include: { items: true },
  });
  if (online) {
    const id = `local-${order.id}`;
    gateway.paymentAmounts.set(id, 13);
    await prisma.payment.create({
      data: {
        orderId: order.id,
        provider: "mercadopago",
        providerPaymentId: id,
        method: "CREDIT_CARD",
        status: "PAID",
        amount: 13,
      },
    });
  }
  return { order, v, item: order.items[0] };
}
function request(
  source: Awaited<ReturnType<typeof sold>>,
  changes: Partial<ReceiveReturnInput> = {},
): ReceiveReturnInput {
  return {
    orderId: source.order.id,
    kind: "RETURN",
    reason: "Peças recebidas e conferidas",
    items: [{ orderItemId: source.item.id, quantity: 1, destination: "AVAILABLE" }],
    replacements: [],
    extraRefundAmount: 0,
    settlementMethod: "MANUAL",
    manualMethod: "OTHER",
    receivedConfirmed: true,
    settlementConfirmed: false,
    settlementNote: "",
    idempotencyKey: randomUUID(),
    expectedCredit: 3.33,
    expectedReplacementTotal: 0,
    ...changes,
  };
}
beforeAll(async () => {
  server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const key = String(req.headers["x-idempotency-key"]);
    const paymentId = req.url!.split("/")[3];
    const existing = gateway.refunds.get(key);
    const refund = existing ?? {
      id: `refund-${gateway.refunds.size + 1}`,
      amount: JSON.parse(body || "{}").amount ?? gateway.paymentAmounts.get(paymentId)!,
    };
    gateway.refunds.set(key, refund);
    if (gateway.loseNextResponse) {
      gateway.loseNextResponse = false;
      res.destroy();
      return;
    }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ...refund, status: "approved" }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  gateway.port = (server.address() as { port: number }).port;
  actorId = (
    await prisma.user.create({
      data: { email: `${prefix}-admin@example.test`, role: "ADMIN" },
    })
  ).id;
  customerId = (
    await prisma.user.create({ data: { email: `${prefix}-customer@example.test` } })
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
  const orders = await prisma.order.findMany({
    where: { userId: customerId },
    select: { id: true },
  });
  const ids = orders.map((o) => o.id);
  await prisma.cashEntry.deleteMany({ where: { orderId: { in: ids } } });
  await prisma.returnLine.deleteMany({ where: { returnCase: { orderId: { in: ids } } } });
  await prisma.returnCase.deleteMany({ where: { orderId: { in: ids } } });
  await prisma.auditEvent.deleteMany({ where: { actorUserId: actorId } });
  await prisma.payment.deleteMany({ where: { orderId: { in: ids } } });
  await prisma.order.deleteMany({ where: { id: { in: ids } } });
  const variants = await prisma.productVariant.findMany({
    where: { product: { productTypeId: typeId } },
    select: { id: true },
  });
  const vIds = variants.map((v) => v.id);
  await prisma.inventoryMovement.deleteMany({ where: { variantId: { in: vIds } } });
  await prisma.inventory.deleteMany({ where: { variantId: { in: vIds } } });
  await prisma.product.deleteMany({ where: { productTypeId: typeId } });
  await prisma.productType.delete({ where: { id: typeId } });
  await prisma.user.deleteMany({ where: { id: { in: [actorId, customerId] } } });
  await prisma.$disconnect();
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
});

it("recebe parcial uma vez, limita quantidade, preserva descontos e bloqueia cancelamento antigo", async () => {
  const source = await sold();
  const input = request(source);
  const first = await receiveReturn(actorId, input);
  expect((await receiveReturn(actorId, input)).id).toBe(first.id);
  expect(
    await prisma.inventory.findUniqueOrThrow({ where: { variantId: source.v.id } }),
  ).toMatchObject({ quantityOnHand: 6, quantityReserved: 0 });
  await expect(cancelInStoreSale(actorId, source.order.id, "cancelar")).rejects.toThrow(
    "Devoluções e trocas",
  );
  await receiveReturn(
    actorId,
    request(source, {
      items: [{ orderItemId: source.item.id, quantity: 2, destination: "AVAILABLE" }],
      expectedCredit: 6.67,
    }),
  );
  expect(
    Number(
      (await prisma.order.findUniqueOrThrow({ where: { id: source.order.id } }))
        .returnedTotal,
    ),
  ).toBe(10);
  await expect(receiveReturn(actorId, request(source))).rejects.toThrow("quantidade");
  expect(
    (await prisma.inventory.findUniqueOrThrow({ where: { variantId: source.v.id } }))
      .quantityOnHand,
  ).toBe(8);
});
it("duas solicitações concorrentes não devolvem mais que o comprado", async () => {
  const source = await sold();
  const options = () =>
    request(source, {
      items: [{ orderItemId: source.item.id, quantity: 3, destination: "AVAILABLE" }],
      expectedCredit: 10,
    });
  const result = await Promise.allSettled([
    receiveReturn(actorId, options()),
    receiveReturn(actorId, options()),
  ]);
  expect(result.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(
    (await prisma.inventory.findUniqueOrThrow({ where: { variantId: source.v.id } }))
      .quantityOnHand,
  ).toBe(8);
});
it("troca exige diferença recebida, gera venda vinculada e contabiliza o valor líquido", async () => {
  const source = await sold();
  const replacement = await variant(6);
  const before = await getRevenueTotal();
  const input = request(source, {
    kind: "EXCHANGE",
    replacements: [{ variantId: replacement.id, quantity: 1 }],
    expectedReplacementTotal: 6,
  });
  await expect(receiveReturn(actorId, input)).rejects.toThrow("recebimento presencial");
  expect(
    (await prisma.inventory.findUniqueOrThrow({ where: { variantId: source.v.id } }))
      .quantityOnHand,
  ).toBe(5);
  const record = await receiveReturn(actorId, {
    ...input,
    settlementConfirmed: true,
    settlementNote: "Pix recebido, referência local",
  });
  expect(Number(record.balance)).toBe(2.67);
  expect(record.settlementStatus).toBe("SETTLED");
  const newOrder = await prisma.order.findUniqueOrThrow({
    where: { id: record.replacementOrderId! },
  });
  expect(newOrder).toMatchObject({
    paymentStatus: "PAID",
    salesChannel: "IN_STORE",
    status: "DELIVERED",
  });
  expect(await getRevenueTotal()).toBeCloseTo(before + 2.67);
  expect(
    (await prisma.inventory.findUniqueOrThrow({ where: { variantId: replacement.id } }))
      .quantityOnHand,
  ).toBe(4);
  await expect(cancelInStoreSale(actorId, newOrder.id, "cancelar")).rejects.toThrow(
    "Devoluções e trocas",
  );
});
it("troca não usa unidades reservadas por outra compra e faz rollback integral", async () => {
  const source = await sold();
  const replacement = await variant(6, 1);
  await prisma.inventory.update({
    where: { variantId: replacement.id },
    data: { quantityReserved: 1 },
  });
  await expect(
    receiveReturn(
      actorId,
      request(source, {
        kind: "EXCHANGE",
        replacements: [{ variantId: replacement.id, quantity: 1 }],
        expectedReplacementTotal: 6,
        settlementConfirmed: true,
        settlementNote: "Dinheiro recebido",
      }),
    ),
  ).rejects.toThrow("Estoque insuficiente");
  expect(await prisma.returnCase.count({ where: { orderId: source.order.id } })).toBe(0);
  expect(
    (await prisma.inventory.findUniqueOrThrow({ where: { variantId: source.v.id } }))
      .quantityOnHand,
  ).toBe(5);
});
it("quarentena não libera venda; inspeção aprova ou baixa uma única vez", async () => {
  const source = await sold();
  const record = await receiveReturn(
    actorId,
    request(source, {
      items: [{ orderItemId: source.item.id, quantity: 2, destination: "QUARANTINE" }],
      expectedCredit: 6.67,
    }),
  );
  const line = await prisma.returnLine.findFirstOrThrow({
    where: { returnCaseId: record.id },
  });
  expect(
    await prisma.inventory.findUniqueOrThrow({ where: { variantId: source.v.id } }),
  ).toMatchObject({ quantityOnHand: 7, quantityQuarantined: 2 });
  const inspect = {
    lineId: line.id,
    quantity: 1,
    decision: "APPROVE",
    reason: "Conferido sem defeitos",
    confirmed: true,
    idempotencyKey: randomUUID(),
  };
  await inspectReturnLine(actorId, inspect);
  await inspectReturnLine(actorId, inspect);
  await inspectReturnLine(actorId, {
    ...inspect,
    decision: "DISCARD",
    reason: "Peça com defeito irreparável",
    idempotencyKey: randomUUID(),
  });
  expect(
    await prisma.inventory.findUniqueOrThrow({ where: { variantId: source.v.id } }),
  ).toMatchObject({ quantityOnHand: 6, quantityQuarantined: 0 });
  await expect(
    inspectReturnLine(actorId, { ...inspect, idempotencyKey: randomUUID() }),
  ).rejects.toThrow("Quantidade indisponível");
});
it("estornos parciais têm chaves distintas e repetem com segurança após resposta perdida", async () => {
  const source = await sold(true);
  const initialRefunds = gateway.refunds.size;
  const first = await receiveReturn(
    actorId,
    request(source, { settlementMethod: "GATEWAY" }),
  );
  await expect(refundOrder(source.order.id)).rejects.toThrow("Devoluções e trocas");
  await expect(cancelOrder(source.order.id)).rejects.toThrow("Devoluções e trocas");
  gateway.loseNextResponse = true;
  await expect(refundReturn(actorId, first.id)).rejects.toThrow(
    "Não foi possível confirmar",
  );
  expect(
    (await prisma.returnCase.findUniqueOrThrow({ where: { id: first.id } }))
      .settlementStatus,
  ).toBe("PENDING");
  await refundReturn(actorId, first.id);
  await refundReturn(actorId, first.id);
  const second = await receiveReturn(
    actorId,
    request(source, { settlementMethod: "GATEWAY", expectedCredit: 3.34 }),
  );
  await refundReturn(actorId, second.id);
  const third = await receiveReturn(
    actorId,
    request(source, {
      settlementMethod: "GATEWAY",
      extraRefundAmount: 3,
      expectedCredit: 6.33,
    }),
  );
  await refundReturn(actorId, third.id);
  expect(gateway.refunds.size - initialRefunds).toBe(3);
  const payment = await prisma.payment.findFirstOrThrow({
    where: { orderId: source.order.id },
    include: { transactions: true },
  });
  expect(payment.status).toBe("REFUNDED");
  expect(payment.transactions).toHaveLength(3);
  expect(payment.transactions.reduce((sum, t) => sum + Number(t.amount), 0)).toBe(13);
  expect(
    (await prisma.inventory.findUniqueOrThrow({ where: { variantId: source.v.id } }))
      .quantityOnHand,
  ).toBe(8);
});
it("não permite acerto de operadora como manual e confirma presencial sem tocar novamente no estoque", async () => {
  const source = await sold();
  const record = await receiveReturn(actorId, request(source));
  await settleReturnManually(actorId, record.id, "Pix devolvido");
  await settleReturnManually(actorId, record.id, "Pix devolvido");
  expect(
    (await prisma.inventory.findUniqueOrThrow({ where: { variantId: source.v.id } }))
      .quantityOnHand,
  ).toBe(6);
  const online = await sold(true);
  const gatewayRecord = await receiveReturn(
    actorId,
    request(online, { settlementMethod: "GATEWAY" }),
  );
  await expect(
    settleReturnManually(actorId, gatewayRecord.id, "Dinheiro"),
  ).rejects.toThrow("operadora");
});
it("bloqueia acesso não administrativo, preços adulterados e extras acima do pago", async () => {
  const source = await sold();
  await expect(receiveReturn(customerId, request(source))).rejects.toThrow(
    "administradores",
  );
  await expect(
    receiveReturn(actorId, request(source, { expectedCredit: 10 })),
  ).rejects.toThrow("valores mudaram");
  await expect(
    quoteReturn(actorId, request(source, { extraRefundAmount: 4 })),
  ).rejects.toThrow("saldo disponível");
  expect(await prisma.returnCase.count({ where: { orderId: source.order.id } })).toBe(0);
});

it("trocas concorrentes disputam a última unidade sem vender estoque duas vezes", async () => {
  const left = await sold();
  const right = await sold();
  const replacement = await variant(6, 1);
  const options = (source: typeof left) =>
    request(source, {
      kind: "EXCHANGE",
      replacements: [{ variantId: replacement.id, quantity: 1 }],
      expectedReplacementTotal: 6,
      settlementConfirmed: true,
      settlementNote: "Diferença recebida em dinheiro",
    });
  const results = await Promise.allSettled([
    receiveReturn(actorId, options(left)),
    receiveReturn(actorId, options(right)),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(
    (await prisma.inventory.findUniqueOrThrow({ where: { variantId: replacement.id } }))
      .quantityOnHand,
  ).toBe(0);
});

it("estorno integral pendente bloqueia devolução e recupera após confirmação por webhook", async () => {
  const source = await sold(true);
  gateway.loseNextResponse = true;
  await expect(refundOrder(source.order.id)).rejects.toThrow();
  expect(
    (await prisma.order.findUniqueOrThrow({ where: { id: source.order.id } }))
      .refundPending,
  ).toBe(true);
  await expect(receiveReturn(actorId, request(source))).rejects.toThrow(
    "estorno integral",
  );
  await expect(cancelOrder(source.order.id)).rejects.toThrow("estorno integral");
  await prisma.payment.updateMany({
    where: { orderId: source.order.id },
    data: { status: "REFUNDED" },
  });
  await refundOrder(source.order.id);
  await refundOrder(source.order.id);
  expect(
    (await prisma.order.findUniqueOrThrow({ where: { id: source.order.id } }))
      .refundPending,
  ).toBe(false);
  expect(
    (await prisma.inventory.findUniqueOrThrow({ where: { variantId: source.v.id } }))
      .quantityOnHand,
  ).toBe(8);
});
