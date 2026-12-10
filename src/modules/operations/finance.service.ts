import "server-only";
import Decimal from "decimal.js";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { PUBLIC_STOREFRONT_STORE_ID as STORE } from "@/modules/settings/appearance";
import { assertOperator } from "./cash.service";
import { amount, signedMoney } from "./money";

export const expenseSchema = z
  .object({
    orderId: z.string().min(1),
    kind: z.enum(["FEE_TOTAL", "SHIPPING", "OTHER", "ADJUSTMENT"]),
    amount: signedMoney,
    note: z.string().trim().min(5).max(500),
    idempotencyKey: z.uuid(),
  })
  .refine(
    (p) => p.kind === "ADJUSTMENT" || p.amount >= 0,
    "Somente ajustes podem ter valor negativo.",
  );
export async function recordOrderExpense(actor: string, value: unknown) {
  const p = expenseSchema.parse(value);
  return prisma.$transaction(async (tx) => {
    await assertOperator(tx, actor);
    await tx.order.findFirstOrThrow({ where: { id: p.orderId, storeId: STORE } });
    const key = `expense:${actor}:${p.idempotencyKey}`,
      prior = await tx.orderExpense.findUnique({ where: { eventKey: key } });
    if (prior) {
      if (
        Number(prior.amount) !== p.amount ||
        prior.kind !== p.kind ||
        prior.orderId !== p.orderId
      )
        throw new Error("Lançamento já usado com outros valores.");
      return prior;
    }
    const entry = await tx.orderExpense.create({
      data: {
        orderId: p.orderId,
        actorUserId: actor,
        kind: p.kind,
        amount: p.amount,
        note: p.note,
        eventKey: key,
      },
    });
    await tx.auditEvent.create({
      data: {
        event: "ORDER_EXPENSE_RECORDED",
        entity: "Order",
        entityId: p.orderId,
        actorUserId: actor,
        metadata: { amount: p.amount, kind: p.kind, note: p.note },
      },
    });
    return entry;
  });
}
export async function setSoldItemCost(
  actor: string,
  itemId: string,
  cost: number,
  note: string,
) {
  if (!Number.isFinite(cost) || cost < 0 || cost > 9999999 || note.trim().length < 5)
    throw new Error("Informe custo válido e justificativa para a correção histórica.");
  return prisma.$transaction(async (tx) => {
    await assertOperator(tx, actor);
    const line = await tx.orderItem.findFirstOrThrow({
      where: { id: itemId, order: { storeId: STORE } },
    });
    await tx.orderItem.update({
      where: { id: itemId },
      data: { unitCost: new Decimal(cost).toDecimalPlaces(4).toNumber() },
    });
    await tx.auditEvent.create({
      data: {
        event: "ORDER_ITEM_COST_CORRECTED",
        entity: "OrderItem",
        entityId: itemId,
        actorUserId: actor,
        metadata: { previous: line.unitCost?.toString() ?? null, cost, note },
      },
    });
  });
}

export async function financeReport(from?: Date, to?: Date, currency = "BRL") {
  const orders = await prisma.order.findMany({
    where: {
      storeId: STORE,
      currency,
      createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) },
    },
    include: {
      items: true,
      returns: { include: { lines: true } },
      payments: true,
      cashEntries: true,
      exchangeFor: { include: { cashEntries: true } },
      expenses: { orderBy: { createdAt: "desc" } },
    },
    orderBy: { createdAt: "desc" },
    take: 2000,
  });
  const products = new Map<
    string,
    {
      name: string;
      sku: string;
      units: number;
      netSales: number;
      cost: number;
      known: boolean;
    }
  >();
  const rows = orders.map((o) => {
    const valid = o.paymentStatus === "PAID",
      revenue = valid
        ? amount(
            new Decimal(o.grandTotal.toString())
              .minus(o.returnedTotal.toString())
              .toString(),
          )
        : 0;
    const returned = new Map<string, number>();
    for (const r of o.returns)
      for (const l of r.lines)
        returned.set(l.orderItemId, (returned.get(l.orderItemId) ?? 0) + l.quantity);
    let known = true,
      cost = new Decimal(0);
    for (const line of o.items) {
      const qty = valid ? Math.max(0, line.quantity - (returned.get(line.id) ?? 0)) : 0;
      const lineKnown = line.unitCost != null || qty === 0;
      known &&= lineKnown;
      const c = new Decimal(line.unitCost?.toString() ?? 0).mul(qty);
      cost = cost.plus(c);
      const id = line.variantId ?? line.sku,
        product = products.get(id) ?? {
          name: line.productName,
          sku: line.sku,
          units: 0,
          netSales: 0,
          cost: 0,
          known: true,
        };
      product.units += qty;
      product.netSales = amount(
        new Decimal(product.netSales)
          .plus(
            new Decimal(line.total.toString())
              .minus(line.discountTotal.toString())
              .mul(qty)
              .div(line.quantity),
          )
          .toString(),
      );
      product.cost = new Decimal(product.cost).plus(c).toNumber();
      product.known &&= lineKnown;
      products.set(id, product);
    }
    const override = o.expenses.find((e) => e.kind === "FEE_TOTAL");
    let fees = 0,
      feesKnown = true;
    if (override) fees = Number(override.amount);
    else if (o.salesChannel === "IN_STORE") {
      const entries = [
        ...o.cashEntries.filter((e) => e.kind === "SALE"),
        ...(o.exchangeFor?.cashEntries.filter((e) => e.kind === "EXCHANGE") ?? []),
      ];
      fees = entries.reduce((sum, e) => sum + Number(e.fee), 0);
      feesKnown =
        entries.length > 0
          ? entries.every((e) => e.feeKnown)
          : Number(o.grandTotal) === 0 || Boolean(o.exchangeFor);
      // Exchange-generated orders receive their credit and difference through the return record, not a second full tender.
      if (
        !entries.length &&
        (o.metadata as { returnCaseId?: string } | null)?.returnCaseId
      )
        feesKnown = true;
    } else {
      const charged = o.payments.filter((p) => ["PAID", "REFUNDED"].includes(p.status));
      feesKnown = charged.length > 0 || Number(o.grandTotal) === 0;
      for (const p of charged) {
        const raw = p.metadata as { fee_details?: { amount?: number }[] } | null;
        if (Array.isArray(raw?.fee_details))
          fees += raw.fee_details.reduce(
            (sum, f) => sum + (typeof f.amount === "number" ? f.amount : 0),
            0,
          );
        else if (p.provider === "mercadopago") feesKnown = false;
      }
    }
    const expenses = o.expenses
        .filter((e) => e.kind !== "FEE_TOTAL")
        .reduce((sum, e) => sum + Number(e.amount), 0),
      profit =
        known && feesKnown
          ? amount(
              new Decimal(revenue).minus(cost).minus(fees).minus(expenses).toString(),
            )
          : null;
    return {
      id: o.id,
      number: o.number,
      createdAt: o.createdAt,
      customer: o.customerName,
      currency: o.currency,
      revenue,
      productCost: amount(cost.toString()),
      fees: amount(fees),
      expenses: amount(expenses),
      profit,
      costKnown: known,
      feesKnown,
      salesChannel: o.salesChannel,
    };
  });
  return {
    rows,
    products: [...products.values()]
      .filter((p) => p.units > 0)
      .map((p) => ({
        ...p,
        cost: amount(p.cost),
        grossMargin: p.known ? amount(p.netSales - p.cost) : null,
      })),
    truncated: orders.length === 2000,
  };
}
