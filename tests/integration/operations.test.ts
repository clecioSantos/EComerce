import { randomUUID, createHmac } from "node:crypto";
import { beforeAll, afterAll, it, expect, vi } from "vitest";
// The full store-operations suite uses a fake agent connection; the actual binding,
// credential rotation and isolation are tested against PostgreSQL in agent-restock.test.ts.
vi.mock("@/modules/agent-admin/whatsapp-credentials", () => ({
  agentWhatsAppCredentials: async () => ({
    phoneId: "123456789012",
    token: "fake-token-never-send",
    appSecret: "local-app-secret",
    verifyToken: "local-verify",
    apiVersion: "v27.0",
  }),
}));
vi.mock("@/modules/operations/restock-template.service", async (original) => ({
  ...(await original<typeof import("@/modules/operations/restock-template.service")>()),
  prepareRestockTemplate: async () => true,
}));
import {
  applyInventoryMovement,
  updateInventoryValues,
} from "@/modules/inventory/inventory.service";
import { maintainOperations } from "@/modules/operations/maintenance";
import { prisma } from "@/lib/db/prisma";
import {
  openCash,
  closeCash,
  cashOverview,
  manualCash,
} from "@/modules/operations/cash.service";
import { saveSupplier, receivePurchase } from "@/modules/operations/purchases.service";
import {
  createAssistedSale,
  claimAssistedSale,
  releaseAssistedSale,
  expireAssistedSales,
} from "@/modules/operations/assisted-sales.service";
import {
  saveNotificationSettings,
  subscribeRestock,
  cancelRestock,
  cancelRestockByToken,
  processNotificationJobs,
  processNotificationStatuses,
  verifyNotificationWebhook,
} from "@/modules/operations/notifications.service";
import {
  unsubscribeToken,
  refreshStockSignals,
} from "@/modules/operations/stock-signals";
import { createInStoreSale } from "@/modules/sales/sales.service";
import {
  createOrder,
  confirmOrderPayment,
  type CreateOrderInput,
} from "@/modules/orders/order.service";
import { financeReport, recordOrderExpense } from "@/modules/operations/finance.service";
import {
  contactForUser,
  customerHistory,
  indexHistoricalCustomers,
} from "@/modules/operations/contacts.service";
const db = new URL(process.env.DATABASE_URL ?? "postgresql://invalid/invalid");
if (!["localhost", "127.0.0.1"].includes(db.hostname) || db.pathname !== "/pos_test")
  throw new Error("Use o banco local descartável pos_test.");
const prefix = `roadmap-${randomUUID()}`;
let actor: string, user: string, other: string, type: string, supplier: string;
beforeAll(async () => {
  await prisma.store.upsert({
    where: { id: "legacy-store" },
    update: {},
    create: { id: "legacy-store", name: "Teste", slug: "teste" },
  });
  actor = (
    await prisma.user.create({
      data: { email: `${prefix}-admin@example.test`, role: "ADMIN" },
    })
  ).id;
  user = (
    await prisma.user.create({
      data: { email: `${prefix}-customer@example.test`, name: "Maria" },
    })
  ).id;
  other = (await prisma.user.create({ data: { email: `${prefix}-other@example.test` } }))
    .id;
  type = (await prisma.productType.create({ data: { name: prefix, slug: prefix } })).id;
  supplier = (await saveSupplier(actor, { name: `Fornecedor ${prefix}` })).id;
  const old = await cashOverview();
  if (old.open)
    await closeCash(
      actor,
      old.open.id,
      old.totals!,
      "Encerramento da fixture anterior",
      false,
    );
  await openCash(actor, 100, randomUUID());
  await saveNotificationSettings(actor, {
    enabled: true,
    template: "estoque_teste",
    language: "pt_BR",
  });
});
afterAll(async () => {
  await prisma.notificationSettings.update({
    where: { storeId: "legacy-store" },
    data: { whatsappEnabled: false },
  });
  await prisma.$disconnect();
});
async function variant(stock = 2, cost: number | null = 10) {
  const v = await prisma.productVariant.create({
    data: {
      sku: `${prefix}-${randomUUID()}`,
      signature: randomUUID(),
      averageCost: cost,
      product: {
        create: {
          name: prefix,
          slug: randomUUID(),
          basePrice: 100,
          status: "ACTIVE",
          productTypeId: type,
        },
      },
      inventory: { create: { quantityOnHand: stock, reorderLevel: 1 } },
    },
  });
  return v;
}
const sale = (id: string) => ({
  idempotencyKey: randomUUID(),
  items: [{ variantId: id, quantity: 1 }],
  expectedTotal: 100,
  payments: [{ method: "PIX" as const, amount: 100 }],
});
const receipt = (id: string, quantity = 2, unitCost = 20) => ({
  idempotencyKey: randomUUID(),
  supplierId: supplier,
  freight: 0.01,
  items: [{ variantId: id, quantity, unitCost }],
});
function online(
  v: Awaited<ReturnType<typeof variant>>,
  assistedSaleId?: string,
): CreateOrderInput {
  return {
    userId: user,
    customer: { name: "Maria", email: `${prefix}-customer@example.test` },
    shippingAddress: {
      recipient: "Maria",
      line1: "Rua 1",
      city: "São Paulo",
      state: "SP",
      postalCode: "01001000",
      country: "BR",
    },
    lines: [
      {
        productId: v.productId,
        variantId: v.id,
        productName: prefix,
        variantName: null,
        sku: v.sku,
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
    shipping: { provider: "fixed", method: "Teste" },
    idempotencyKey: randomUUID(),
    requestHash: randomUUID(),
    assistedSaleId,
  };
}
it("abre uma única sessão e registra pagamentos divididos e tarifa uma vez", async () => {
  await expect(openCash(actor, 0, randomUUID())).rejects.toThrow("Já existe");
  const v = await variant(),
    input = {
      ...sale(v.id),
      payments: [
        { method: "CASH" as const, amount: 30 },
        { method: "CARD" as const, amount: 70, fee: 2 },
      ],
      cashTendered: 50,
    };
  const [a, b] = await Promise.all([
    createInStoreSale(actor, input),
    createInStoreSale(actor, input),
  ]);
  expect(a.id).toBe(b.id);
  const entries = await prisma.cashEntry.findMany({ where: { orderId: a.id } });
  expect(entries).toHaveLength(2);
  expect(entries.reduce((s, e) => s + Number(e.amount), 0)).toBe(100);
  expect(
    (await prisma.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
      .quantityOnHand,
  ).toBe(1);
  expect((await financeReport()).rows.find((r) => r.id === a.id)).toMatchObject({
    productCost: 10,
    fees: 2,
    profit: 88,
  });
});
it("confere divergência e impede vendas com caixa fechado sem baixar estoque", async () => {
  const state = await cashOverview(),
    wrong = { ...state.totals!, CASH: state.totals!.CASH - 1 };
  await expect(closeCash(actor, state.open!.id, wrong, "", false)).rejects.toThrow(
    "divergência",
  );
  await closeCash(actor, state.open!.id, state.totals!, "Conferido", false);
  const v = await variant();
  await expect(createInStoreSale(actor, sale(v.id))).rejects.toThrow("Abra o caixa");
  expect(
    (await prisma.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
      .quantityOnHand,
  ).toBe(2);
  const k = randomUUID();
  const [a, b] = await Promise.all([openCash(actor, 100, k), openCash(actor, 100, k)]);
  expect(a.id).toBe(b.id);
  await expect(
    manualCash(actor, {
      kind: "WITHDRAWAL",
      method: "CASH",
      amount: 101,
      note: "Retirada teste",
      key: randomUUID(),
    }),
  ).rejects.toThrow("Saldo");
});
it("recebe fornecedor idempotentemente, preserva centavos e custo desconhecido", async () => {
  const a = await variant(2, 10),
    b = await variant(2, null),
    input = {
      ...receipt(a.id),
      items: [
        { variantId: a.id, quantity: 2, unitCost: 20 },
        { variantId: b.id, quantity: 1, unitCost: 30 },
      ],
    };
  const [first, second] = await Promise.all([
    receivePurchase(actor, input),
    receivePurchase(actor, input),
  ]);
  expect(first.id).toBe(second.id);
  expect(Number(first.total)).toBe(70.01);
  const lines = await prisma.purchaseReceiptLine.findMany({
    where: { receiptId: first.id },
  });
  expect(lines.reduce((s, l) => s + Number(l.freightShare), 0)).toBe(0.01);
  expect(
    Number(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: a.id } }))
        .averageCost,
    ),
  ).toBe(15.0025);
  expect(
    (await prisma.productVariant.findUniqueOrThrow({ where: { id: b.id } })).averageCost,
  ).toBeNull();
  await expect(receivePurchase(actor, { ...input, freight: 1 })).rejects.toThrow(
    "outros dados",
  );
});
it("fixa custo no pagamento online e mantém o snapshot após nova entrada", async () => {
  const v = await variant(2, 10),
    order = await createOrder(online(v));
  await receivePurchase(actor, receipt(v.id, 2, 30));
  await confirmOrderPayment(order.id);
  const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
  expect(Number(item.unitCost)).toBe(20.0025);
  await receivePurchase(actor, receipt(v.id, 1, 100));
  await confirmOrderPayment(order.id);
  expect(
    Number(
      (await prisma.orderItem.findUniqueOrThrow({ where: { id: item.id } })).unitCost,
    ),
  ).toBe(20.0025);
});
it("reserva a última peça para o link, transfere ao pedido e bloqueia outro cliente", async () => {
  const v = await variant(1),
    input = {
      idempotencyKey: randomUUID(),
      expiresMinutes: 10,
      expectedTotal: 100,
      items: [{ variantId: v.id, quantity: 1 }],
    };
  const link = await createAssistedSale(actor, input);
  expect((await createAssistedSale(actor, input)).url).toBe(link.url);
  await expect(createInStoreSale(actor, sale(v.id))).rejects.toThrow();
  const token = link.url.split("/").at(-1)!;
  await claimAssistedSale(token, user);
  await expect(claimAssistedSale(token, other)).rejects.toThrow("outro cliente");
  const order = await createOrder(online(v, link.id));
  expect(
    (await prisma.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
      .quantityReserved,
  ).toBe(1);
  await confirmOrderPayment(order.id);
  expect(
    await prisma.inventory.findUniqueOrThrow({ where: { variantId: v.id } }),
  ).toMatchObject({ quantityOnHand: 0, quantityReserved: 0 });
  expect((await claimAssistedSale(token, user)).orderId).toBe(order.id);
});
it("expira e cancela links sem devolver reserva duas vezes", async () => {
  const v = await variant(1);
  const link = await createAssistedSale(actor, {
    idempotencyKey: randomUUID(),
    expiresMinutes: 5,
    expectedTotal: 100,
    items: [{ variantId: v.id, quantity: 1 }],
  });
  await prisma.assistedSale.update({
    where: { id: link.id },
    data: { expiresAt: new Date(0) },
  });
  await Promise.all([expireAssistedSales(), releaseAssistedSale(link.id, "EXPIRED")]);
  expect(
    (await prisma.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
      .quantityReserved,
  ).toBe(0);
  await releaseAssistedSale(link.id, "CANCELED", actor);
  expect(
    (await prisma.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
      .quantityReserved,
  ).toBe(0);
});
it("disputa estoque entre link e venda presencial sem saldo negativo", async () => {
  const v = await variant(1);
  const results = await Promise.allSettled([
    createAssistedSale(actor, {
      idempotencyKey: randomUUID(),
      expiresMinutes: 5,
      expectedTotal: 100,
      items: [{ variantId: v.id, quantity: 1 }],
    }),
    createInStoreSale(actor, sale(v.id)),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const stock = await prisma.inventory.findUniqueOrThrow({ where: { variantId: v.id } });
  expect(stock.quantityOnHand - stock.quantityReserved).toBe(0);
});
it("unifica histórico sem transferir propriedade pública de pedidos", async () => {
  const v = await variant(),
    order = await createInStoreSale(actor, {
      ...sale(v.id),
      customerName: "Maria",
      customerEmail: `${prefix}-customer@example.test`,
    });
  const contact = await contactForUser(user),
    history = await customerHistory(contact!.id);
  expect(history.orders.some((o) => o.id === order.id)).toBe(true);
  expect(history.orders.find((o) => o.id === order.id)?.userId).toBeNull();
  await indexHistoricalCustomers(200);
  await recordOrderExpense(actor, {
    orderId: order.id,
    kind: "OTHER",
    amount: 5,
    note: "Embalagem conferida",
    idempotencyKey: randomUUID(),
  });
  expect((await financeReport()).rows.find((r) => r.id === order.id)?.profit).toBe(85);
});
async function queued() {
  const v = await variant(0);
  const sub = await subscribeRestock(user, v.id, "11999999999", true);
  await receivePurchase(actor, receipt(v.id, 1, 10));
  return {
    v,
    sub,
    job: await prisma.notificationJob.findUniqueOrThrow({
      where: {
        subscriptionId_generation: { subscriptionId: sub.id, generation: sub.generation },
      },
    }),
  };
}
async function signedStatus(
  jobId: string,
  attempt: string,
  provider: string,
  status: string,
  signatureValid = true,
) {
  const body = Buffer.from(
    JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: "123456789012" },
                statuses: [
                  {
                    id: provider,
                    status,
                    recipient_id: "5511999999999",
                    biz_opaque_callback_data: `${jobId}:${attempt}`,
                  },
                ],
              },
            },
          ],
        },
      ],
    }),
  );
  return processNotificationStatuses(
    body,
    signatureValid
      ? `sha256=${createHmac("sha256", "local-app-secret").update(body).digest("hex")}`
      : "sha256=invalid",
  );
}
it("exige aceite e enfileira uma única mensagem por reposição", async () => {
  const v = await variant(0);
  await expect(subscribeRestock(user, v.id, "11999999999", false)).rejects.toThrow(
    "Confirme",
  );
  const sub = await subscribeRestock(user, v.id, "11999999999", true);
  expect((await subscribeRestock(user, v.id, "11999999999", true)).id).toBe(sub.id);
  await receivePurchase(actor, receipt(v.id, 1, 10));
  await prisma.$transaction((tx) => refreshStockSignals(tx, [v.id]));
  expect(await prisma.notificationJob.count({ where: { subscriptionId: sub.id } })).toBe(
    1,
  );
  await cancelRestock(user, sub.id);
  let calls = 0;
  await processNotificationJobs({
    limit: 50,
    fetchImpl: async () => {
      calls++;
      return Response.json({ messages: [{ id: randomUUID() }] });
    },
  });
  expect(calls).toBe(0);
});
it("envia uma vez com dois workers e preserva callback entregue antes da resposta HTTP", async () => {
  const { sub, job } = await queued();
  let calls = 0;
  const fake: typeof fetch = async (_url, init) => {
    calls++;
    const body = JSON.parse(String(init!.body));
    expect(body.template.components[0].parameters).toHaveLength(3);
    const [id, attempt] = body.biz_opaque_callback_data.split(":");
    await signedStatus(id, attempt, `${prefix}-wamid-local`, "delivered");
    return Response.json({ messages: [{ id: `${prefix}-wamid-local` }] });
  };
  await Promise.all([
    processNotificationJobs({ fetchImpl: fake }),
    processNotificationJobs({ fetchImpl: fake }),
  ]);
  expect(calls).toBe(1);
  expect(
    (await prisma.notificationJob.findUniqueOrThrow({ where: { id: job.id } })).payload,
  ).toMatchObject({ deliveryStatus: "delivered" });
  expect(
    (await prisma.restockSubscription.findUniqueOrThrow({ where: { id: sub.id } }))
      .status,
  ).toBe("NOTIFIED");
});
it("não reenvia resposta perdida e aceita confirmação assinada posterior", async () => {
  const { job } = await queued();
  let attempt = "";
  await processNotificationJobs({
    fetchImpl: async (_u, init) => {
      attempt = JSON.parse(String(init!.body)).biz_opaque_callback_data.split(":")[1];
      throw new Error("connection lost");
    },
  });
  expect(
    (await prisma.notificationJob.findUniqueOrThrow({ where: { id: job.id } })).status,
  ).toBe("UNKNOWN");
  let repeated = 0;
  await processNotificationJobs({
    fetchImpl: async () => {
      repeated++;
      return Response.json({});
    },
  });
  expect(repeated).toBe(0);
  expect(await signedStatus(job.id, attempt, `${prefix}-wamid-lost`, "read", false)).toBe(
    false,
  );
  await signedStatus(job.id, attempt, `${prefix}-wamid-lost`, "read");
  await signedStatus(job.id, attempt, `${prefix}-wamid-lost`, "sent");
  expect(
    (await prisma.notificationJob.findUniqueOrThrow({ where: { id: job.id } })).payload,
  ).toMatchObject({ deliveryStatus: "read" });
  expect(
    await verifyNotificationWebhook(
      new URL(
        "https://local.test?hub.mode=subscribe&hub.verify_token=local-verify&hub.challenge=123",
      ),
    ),
  ).toBe("123");
});
it("aguarda nova disponibilidade quando a peça foi vendida antes do envio", async () => {
  const { v, job } = await queued();
  await createInStoreSale(actor, sale(v.id));
  let sent = 0;
  await processNotificationJobs({
    fetchImpl: async () => {
      sent++;
      return Response.json({});
    },
  });
  expect(sent).toBe(0);
  expect(
    await prisma.notificationJob.findUniqueOrThrow({ where: { id: job.id } }),
  ).toMatchObject({ status: "PENDING", attempts: 0 });
});

it("um link antigo de cancelamento não alcança uma nova inscrição", async () => {
  const v = await variant(0),
    first = await subscribeRestock(user, v.id, "11999999999", true),
    oldToken = unsubscribeToken(first.id, first.generation);
  await cancelRestockByToken(oldToken);
  const second = await subscribeRestock(user, v.id, "11999999999", true);
  expect(second.generation).toBe(first.generation + 1);
  await expect(cancelRestockByToken(oldToken)).rejects.toThrow("substituído");
  expect(
    (await prisma.restockSubscription.findUniqueOrThrow({ where: { id: first.id } }))
      .status,
  ).toBe("WAITING");
  await cancelRestock(user, second.id);
});

it("recebe sem fornecedor, normaliza campo vazio e não cria cadastro obrigatório", async () => {
  const v = await variant(0),
    input = { ...receipt(v.id, 2, 20), supplierId: undefined },
    supplierCount = await prisma.supplier.count();
  const first = await receivePurchase(actor, input),
    repeated = await receivePurchase(actor, { ...input, supplierId: "" });
  expect(first.id).toBe(repeated.id);
  expect(first.supplierId).toBeNull();
  expect(await prisma.supplier.count()).toBe(supplierCount);
  expect(
    (await prisma.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
      .quantityOnHand,
  ).toBe(2);
  expect(
    await prisma.inventoryMovement.count({
      where: { referenceId: first.id, type: "IN" },
    }),
  ).toBe(1);
});
it("valida um fornecedor escolhido sem deixar de permitir entrada sem vínculo", async () => {
  const v = await variant(0),
    archived = await saveSupplier(actor, {
      name: "Fornecedor opcional arquivado",
      active: false,
    });
  await expect(
    receivePurchase(actor, { ...receipt(v.id), supplierId: archived.id }),
  ).rejects.toThrow();
  expect(
    (await prisma.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
      .quantityOnHand,
  ).toBe(0);
  expect(
    (await receivePurchase(actor, { ...receipt(v.id), supplierId: null })).supplierId,
  ).toBeNull();
});
it("avisa automaticamente após recebimento sem fornecedor, movimento de entrada ou ajuste manual", async () => {
  for (const kind of ["receipt", "movement", "manual"]) {
    const v = await variant(0),
      sub = await subscribeRestock(user, v.id, "11999999999", true);
    if (kind === "receipt")
      await receivePurchase(actor, { ...receipt(v.id, 1, 10), supplierId: null });
    else if (kind === "movement")
      await applyInventoryMovement({
        variantId: v.id,
        type: "IN",
        quantity: 1,
        userId: actor,
        reason: "Reposição simples",
      });
    else
      await updateInventoryValues({
        variantId: v.id,
        quantityOnHand: 1,
        quantityReserved: 0,
        quantityOnConditional: 0,
        quantityQuarantined: 0,
        reorderLevel: 1,
        allowBackorder: false,
      });
    const job = await prisma.notificationJob.findUniqueOrThrow({
      where: {
        subscriptionId_generation: { subscriptionId: sub.id, generation: sub.generation },
      },
    });
    expect(job.status).toBe("PENDING");
    let sent = 0;
    const fetchImpl: typeof fetch = async (_url, init) => {
      const payload = JSON.parse(String(init!.body));
      if (payload.template.components[0].parameters[0].text.includes(v.sku)) sent++;
      return Response.json({ messages: [{ id: `${prefix}-${randomUUID()}` }] });
    };
    await maintainOperations({ fetchImpl });
    expect(sent).toBe(1);
    await maintainOperations({ fetchImpl });
    expect(sent).toBe(1);
    expect(
      (await prisma.notificationJob.findUniqueOrThrow({ where: { id: job.id } })).status,
    ).toBe("SENT");
  }
});
