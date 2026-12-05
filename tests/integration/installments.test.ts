import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, it, expect, vi } from "vitest";
const gateway = vi.hoisted(() => ({
  port: 0,
  interest: 0,
  payments: [] as Record<string, unknown>[],
}));
vi.mock("@/lib/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/env")>();
  return {
    getEnv: () => ({
      ...original.getEnv(),
      PAYMENT_PROVIDER: "mercadopago",
      SHIPPING_PROVIDER: "fixed",
      MERCADOPAGO_ENVIRONMENT: "sandbox",
      MERCADOPAGO_SANDBOX_ACCESS_TOKEN: "TEST-local-only",
      MERCADOPAGO_API_URL: `http://127.0.0.1:${gateway.port}`,
    }),
  };
});
import { prisma } from "@/lib/db/prisma";
import { defaultInstallmentSettings } from "@/modules/payments/installments";
import { placeOrder } from "@/modules/checkout/checkout.service";
import { applyPaymentStatus, refundOrder } from "@/modules/payments/payment.service";
import type { CheckoutOrderInput } from "@/modules/orders/schemas";
import { Prisma } from "@/generated/prisma/client";
const prefix = `installment-test-${randomUUID()}`;
let server: Server;
let userId: string, variantId: string, productId: string, typeId: string;
let originalPolicy: Prisma.JsonValue | null;
beforeAll(async () => {
  server = createServer(async (req, res) => {
    res.setHeader("content-type", "application/json");
    const url = new URL(req.url!, "http://localhost");
    if (url.pathname === "/v1/payment_methods/installments") {
      const amount = Number(url.searchParams.get("amount"));
      const total = Number((amount * (1 + gateway.interest / 100)).toFixed(2));
      res.end(
        JSON.stringify([
          {
            payment_method_id: "visa",
            issuer: { id: 25 },
            payer_costs: [1, 2, 3, 6].map((n) => ({
              installments: n,
              installment_rate: gateway.interest,
              installment_amount: Number((total / n).toFixed(2)),
              total_amount: total,
            })),
          },
        ]),
      );
    } else if (url.pathname.startsWith("/v1/card_tokens/")) {
      res.end(JSON.stringify({ first_six_digits: "411111" }));
    } else if (url.pathname === "/v1/payments" && req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const payment = JSON.parse(body);
      gateway.payments.push(payment);
      res.end(
        JSON.stringify({
          id: `local-${gateway.payments.length}`,
          status: "pending",
          transaction_amount: payment.transaction_amount,
          currency_id: "BRL",
        }),
      );
    } else if (url.pathname.endsWith("/refunds")) {
      res.end(JSON.stringify({ id: "local-refund", status: "approved" }));
    } else {
      res.statusCode = 404;
      res.end("{}");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  gateway.port = (server.address() as { port: number }).port;
  originalPolicy = (
    await prisma.store.findUniqueOrThrow({ where: { id: "legacy-store" } })
  ).installmentSettings;
  const p = structuredClone(defaultInstallmentSettings);
  p.mode = "STORE";
  p.plans[2].surchargePercent = 5;
  await prisma.store.update({
    where: { id: "legacy-store" },
    data: { installmentSettings: p },
  });
  const user = await prisma.user.create({
    data: { email: `${prefix}@example.test`, name: "Parcelamento local" },
  });
  userId = user.id;
  const type = await prisma.productType.create({ data: { name: prefix, slug: prefix } });
  typeId = type.id;
  const product = await prisma.product.create({
    data: {
      name: prefix,
      slug: prefix,
      productTypeId: typeId,
      basePrice: 100,
      status: "ACTIVE",
    },
  });
  productId = product.id;
  const variant = await prisma.productVariant.create({
    data: {
      productId,
      sku: prefix,
      signature: prefix,
      inventory: { create: { quantityOnHand: 5 } },
    },
  });
  variantId = variant.id;
  await prisma.cart.create({
    data: { userId, items: { create: { productId, variantId, quantity: 1 } } },
  });
});
afterAll(async () => {
  const orders = await prisma.order.findMany({ where: { userId }, select: { id: true } });
  const ids = orders.map((o) => o.id);
  await prisma.payment.deleteMany({ where: { orderId: { in: ids } } });
  await prisma.stockReservation.deleteMany({ where: { orderId: { in: ids } } });
  await prisma.inventoryMovement.deleteMany({ where: { variantId } });
  await prisma.order.deleteMany({ where: { id: { in: ids } } });
  await prisma.cart.deleteMany({ where: { userId } });
  await prisma.inventory.deleteMany({ where: { variantId } });
  await prisma.product.delete({ where: { id: productId } });
  await prisma.productType.delete({ where: { id: typeId } });
  await prisma.user.delete({ where: { id: userId } });
  await prisma.store.update({
    where: { id: "legacy-store" },
    data: { installmentSettings: originalPolicy ?? Prisma.DbNull },
  });
  await prisma.$disconnect();
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
});
function input(): CheckoutOrderInput {
  return {
    customer: { name: "Local", email: "local@example.test" },
    shippingAddress: {
      recipient: "Local",
      line1: "Rua Teste 123",
      city: "São Paulo",
      state: "SP",
      postalCode: "01000000",
      country: "BR",
    },
    shippingOptionId: "fixed-standard",
    paymentMethod: "CREDIT_CARD",
    card: {
      token: "local-token",
      installments: 3,
      expectedTotal: 125.9,
      expectedChargeAmount: 125.9,
      expectedInstallmentAmount: 41.97,
    },
    idempotencyKey: randomUUID(),
  };
}
it("bloqueia adulteração e juros duplicados antes de reservar estoque ou cobrar", async () => {
  const tampered = input();
  tampered.card!.expectedTotal = 119.9;
  await expect(placeOrder(userId, tampered)).rejects.toThrow("condições");
  gateway.interest = 5;
  await expect(placeOrder(userId, input())).rejects.toThrow("condições");
  gateway.interest = 0;
  expect(gateway.payments).toHaveLength(0);
  expect(await prisma.order.count({ where: { userId } })).toBe(0);
  expect(
    await prisma.inventory.findUniqueOrThrow({ where: { variantId } }),
  ).toMatchObject({ quantityOnHand: 5, quantityReserved: 0 });
});
it("cobra acréscimo uma vez, preserva condições e mantém idempotência, estoque e estorno", async () => {
  const request = input();
  const first = await placeOrder(userId, request);
  expect((await placeOrder(userId, request)).orderId).toBe(first.orderId);
  expect(gateway.payments).toHaveLength(1);
  expect(gateway.payments[0]).toMatchObject({
    transaction_amount: 125.9,
    installments: 3,
    payment_method_id: "visa",
    issuer_id: "25",
  });
  const order = await prisma.order.findUniqueOrThrow({ where: { id: first.orderId } });
  expect(Number(order.grandTotal)).toBe(125.9);
  expect(Number(order.financingTotal)).toBe(6);
  expect(order.paymentTerms).toMatchObject({
    installments: 3,
    totalAmount: 125.9,
    surchargeAmount: 6,
  });
  const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: order.id } });
  await applyPaymentStatus({
    providerId: "mercadopago",
    providerPaymentId: payment.providerPaymentId!,
    status: "PAID",
    source: "sync",
    eventType: "local_test",
  });
  expect(
    await prisma.inventory.findUniqueOrThrow({ where: { variantId } }),
  ).toMatchObject({ quantityOnHand: 4, quantityReserved: 0 });
  await refundOrder(order.id, "Teste local");
  expect(
    await prisma.inventory.findUniqueOrThrow({ where: { variantId } }),
  ).toMatchObject({ quantityOnHand: 5, quantityReserved: 0 });
  expect(
    Number(
      (await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).amount,
    ),
  ).toBe(125.9);
});

it("registra juros da operadora sem somá-los à receita da loja", async () => {
  await prisma.store.update({ where: { id: "legacy-store" }, data: { installmentSettings: defaultInstallmentSettings } });
  gateway.interest = 10;
  await prisma.cart.create({ data: { userId, items: { create: { productId, variantId, quantity: 1 } } } });
  const request = input();
  request.card = { ...request.card!, expectedTotal: 131.89, expectedChargeAmount: 119.9, expectedInstallmentAmount: 43.96 };
  const placed = await placeOrder(userId, request);
  const order = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } });
  expect(Number(order.grandTotal)).toBe(119.9);
  expect(Number(order.financingTotal)).toBe(0);
  expect(order.paymentTerms).toMatchObject({ totalAmount: 131.89, gatewayInterestAmount: 11.99 });
  expect(gateway.payments.at(-1)).toMatchObject({ transaction_amount: 119.9, installments: 3 });
});
