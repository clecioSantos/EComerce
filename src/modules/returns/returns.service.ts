import { restoreStockCost } from "@/modules/operations/stock-cost";
import "server-only";
import { randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { isUniqueConstraintError } from "@/lib/db/errors";
import { computeRequestHash } from "@/modules/checkout/idempotency";
import { generateOrderNumber } from "@/modules/orders/order";
import { getPaymentProvider } from "@/modules/payments/registry";
import { prepareSale } from "@/modules/sales/sales.service";
import { sellInStoreStock } from "@/modules/sales/stock";
import { lockCashStore, postCash } from "@/modules/operations/cash.service";
import type { MoneyMethod } from "@/modules/operations/money";
import { refreshStockSignals } from "@/modules/operations/stock-signals";
import { PUBLIC_STOREFRONT_STORE_ID as STORE_ID } from "@/modules/settings/appearance";
import { cents, returnedLineAmount } from "./rules";
import {
  inspectReturnSchema,
  receiveReturnSchema,
  returnQuoteSchema,
  type ReturnQuoteInput,
  type ReceiveReturnInput,
} from "./schemas";

type Tx = Prisma.TransactionClient;
async function assertAdmin(tx: Tx, actorId: string) {
  if (
    !(await tx.user.findFirst({
      where: { id: actorId, role: "ADMIN" },
      select: { id: true },
    }))
  )
    throw new Error("Acesso restrito a administradores.");
}
export async function lockReturnOrder(tx: Tx, orderId: string) {
  await tx.$queryRaw`SELECT id FROM orders WHERE id=${orderId} AND "storeId"=${STORE_ID} FOR UPDATE`;
}

async function prepare(tx: Tx, input: ReturnQuoteInput) {
  const order = await tx.order.findFirst({
    where: { id: input.orderId, storeId: STORE_ID },
    include: {
      items: true,
      payments: true,
      returns: { include: { lines: true } },
      legacyConditionalPurchase: { select: { id: true } },
    },
  });
  if (!order) throw new Error("Pedido não encontrado.");
  if (
    order.type !== "NORMAL" ||
    order.conditionalCaseId ||
    order.legacyConditionalPurchase
  )
    throw new Error("Confira as peças de condicional pelo módulo Condicionais.");
  if (order.refundPending)
    throw new Error("Há um estorno integral em processamento neste pedido.");
  if (
    order.paymentStatus !== "PAID" ||
    !["PAID", "PROCESSING", "SHIPPED", "DELIVERED"].includes(order.status)
  )
    throw new Error(
      "Somente vendas pagas e não canceladas podem receber devoluções ou trocas.",
    );
  const previous = new Map<string, number>();
  for (const record of order.returns)
    for (const line of record.lines)
      previous.set(
        line.orderItemId,
        (previous.get(line.orderItemId) ?? 0) + line.quantity,
      );
  const lines = input.items.map((line) => {
    const item = order.items.find((i) => i.id === line.orderItemId);
    if (!item || !item.variantId)
      throw new Error(
        "Item inválido ou variante excluída. Confira o pedido e o estoque.",
      );
    const amount = returnedLineAmount(
      new Decimal(item.total.toString()).minus(item.discountTotal.toString()),
      item.quantity,
      previous.get(item.id) ?? 0,
      line.quantity,
    );
    return {
      ...line,
      variantId: item.variantId,
      productName: item.productName,
      sku: item.sku,
      amount,
    };
  });
  const extras = new Decimal(order.shippingTotal.toString())
    .plus(order.taxTotal.toString())
    .plus(order.financingTotal.toString());
  const usedExtras = order.returns.reduce(
    (sum, r) => sum.plus(r.extraRefundAmount.toString()),
    new Decimal(0),
  );
  if (new Decimal(input.extraRefundAmount).greaterThan(extras.minus(usedExtras)))
    throw new Error(
      "O valor de frete e encargos excede o saldo disponível para devolução.",
    );
  const creditTotal = lines
    .reduce((sum, line) => sum.plus(line.amount), new Decimal(input.extraRefundAmount))
    .toDecimalPlaces(2)
    .toNumber();
  if (
    new Decimal(order.returnedTotal.toString())
      .plus(creditTotal)
      .greaterThan(order.grandTotal.toString())
  )
    throw new Error("A devolução excede o total pago neste pedido.");
  const replacement =
    input.kind === "EXCHANGE"
      ? await prepareSale(tx, { items: input.replacements })
      : null;
  if (replacement && replacement.currency !== order.currency)
    throw new Error("A troca deve usar a mesma moeda do pedido original.");
  const replacementTotal = replacement?.pricing.grandTotal ?? 0;
  const balance = new Decimal(replacementTotal).minus(creditTotal).toNumber();
  const payment = order.payments
    .filter((p) => p.status === "PAID" && p.providerPaymentId)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  if (
    input.settlementMethod === "GATEWAY" &&
    (balance >= 0 || !payment || payment.provider !== "mercadopago")
  )
    throw new Error(
      "O estorno pelo Mercado Pago só está disponível quando há valor a devolver e pagamento aprovado nessa operadora.",
    );
  return { order, lines, creditTotal, replacementTotal, balance, replacement, payment };
}

export async function quoteReturn(actorId: string, value: unknown) {
  const input = returnQuoteSchema.parse(value);
  return prisma.$transaction(async (tx) => {
    await assertAdmin(tx, actorId);
    const quote = await prepare(tx, input);
    return {
      lines: quote.lines,
      creditTotal: quote.creditTotal,
      replacementTotal: quote.replacementTotal,
      balance: quote.balance,
      currency: quote.order.currency,
    };
  });
}
export type ReturnQuote = Awaited<ReturnType<typeof quoteReturn>>;

function verifyRetry(record: { requestHash: string }, hash: string) {
  if (record.requestHash !== hash)
    throw new Error(
      "A chave desta operação já foi usada com outros dados. Atualize a página.",
    );
}

export async function receiveReturn(actorId: string, value: ReceiveReturnInput) {
  const input = receiveReturnSchema.parse(value);
  const key = `return:${actorId}:${input.idempotencyKey}`;
  const canonical = {
    ...input,
    items: [...input.items].sort((a, b) => a.orderItemId.localeCompare(b.orderItemId)),
    replacements: [...input.replacements].sort((a, b) =>
      a.variantId.localeCompare(b.variantId),
    ),
  };
  const hash = computeRequestHash(canonical);
  try {
    return await prisma.$transaction(
      async (tx) => {
        await assertAdmin(tx, actorId);
        await lockCashStore(tx);
        await lockReturnOrder(tx, input.orderId);
        const repeated = await tx.returnCase.findUnique({
          where: { idempotencyKey: key },
        });
        if (repeated) {
          verifyRetry(repeated, hash);
          return repeated;
        }
        const originals = await tx.orderItem.findMany({
          where: {
            orderId: input.orderId,
            id: { in: input.items.map((i) => i.orderItemId) },
          },
          select: { variantId: true },
        });
        const ids = [
          ...new Set([
            ...originals
              .map((i) => i.variantId)
              .filter((id): id is string => Boolean(id)),
            ...input.replacements.map((i) => i.variantId),
          ]),
        ].sort();
        // Lock all incoming/outgoing variants in the same order used by sales and reservations.
        if (ids.length)
          await tx.$queryRaw(
            Prisma.sql`SELECT "variantId" FROM inventory WHERE "variantId" IN (${Prisma.join(ids)}) ORDER BY "variantId" FOR UPDATE`,
          );
        const quote = await prepare(tx, input);
        if (
          cents(quote.creditTotal) !== cents(input.expectedCredit) ||
          cents(quote.replacementTotal) !== cents(input.expectedReplacementTotal)
        )
          throw new Error(
            "Os valores mudaram. Confira os totais novamente antes de concluir.",
          );
        if (
          input.kind === "EXCHANGE" &&
          quote.balance > 0 &&
          (!input.settlementConfirmed || input.settlementMethod !== "MANUAL")
        )
          throw new Error(
            "Confirme o recebimento presencial da diferença antes de entregar as peças da troca.",
          );
        if (input.settlementConfirmed && input.settlementMethod === "GATEWAY")
          throw new Error(
            "O estorno da operadora deve ser confirmado pelo Mercado Pago.",
          );
        const settled =
          quote.balance === 0 ||
          (input.settlementMethod === "MANUAL" && input.settlementConfirmed);
        if (
          input.settlementConfirmed &&
          quote.balance !== 0 &&
          input.settlementNote.trim().length < 3
        )
          throw new Error("Informe como o acerto presencial foi realizado.");
        const record = await tx.returnCase.create({
          data: {
            orderId: quote.order.id,
            number: `DEV-${new Date().getUTCFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`,
            kind: input.kind,
            reason: input.reason,
            actorUserId: actorId,
            creditTotal: quote.creditTotal,
            extraRefundAmount: input.extraRefundAmount,
            balance: quote.balance,
            settlementMethod: input.settlementMethod,
            settlementStatus: settled ? "SETTLED" : "PENDING",
            settledAt: settled ? new Date() : null,
            settlementNote: input.settlementNote || null,
            paymentId: input.settlementMethod === "GATEWAY" ? quote.payment!.id : null,
            idempotencyKey: key,
            requestHash: hash,
            lines: {
              create: quote.lines.map((line) => ({
                orderItemId: line.orderItemId,
                quantity: line.quantity,
                destination: line.destination,
                amount: line.amount,
              })),
            },
          },
        });
        for (const line of [...quote.lines].sort((a, b) =>
          a.variantId.localeCompare(b.variantId),
        )) {
          const quarantined = line.destination === "QUARANTINE" ? line.quantity : 0;
          const changed =
            await tx.$executeRaw`UPDATE inventory SET "quantityOnHand"="quantityOnHand"+${line.quantity}, "quantityQuarantined"="quantityQuarantined"+${quarantined}, "updatedAt"=NOW() WHERE "variantId"=${line.variantId}`;
          if (changed !== 1)
            throw new Error("Estoque não encontrado para uma peça devolvida.");
          await restoreStockCost(
            tx,
            line.variantId,
            line.quantity,
            quote.order.items.find((i) => i.id === line.orderItemId)!.unitCost,
          );
          const inventory = await tx.inventory.findUniqueOrThrow({
            where: { variantId: line.variantId },
          });
          await tx.inventoryMovement.create({
            data: {
              inventoryId: inventory.id,
              variantId: line.variantId,
              type: "RESTOCK",
              quantity: line.quantity,
              referenceId: record.id,
              userId: actorId,
              reason:
                line.destination === "QUARANTINE"
                  ? "Devolução recebida em quarentena; indisponível para venda"
                  : "Devolução recebida e conferida",
            },
          });
        }
        await tx.order.update({
          where: { id: quote.order.id },
          data: { returnedTotal: { increment: quote.creditTotal } },
        });
        if (quote.replacement) {
          const replacement = quote.replacement;
          const refreshedCosts = new Map(
            (
              await tx.productVariant.findMany({
                where: { id: { in: replacement.lines.map((l) => l.id) } },
                select: { id: true, averageCost: true },
              })
            ).map((v) => [v.id, v.averageCost]),
          );
          for (const l of replacement.lines)
            l.unitCost =
              refreshedCosts.get(l.id) == null ? null : Number(refreshedCosts.get(l.id));
          const discounts = new Map(
            replacement.pricing.lines.map((l) => [l.id, l.discount]),
          );
          const newOrder = await tx.order.create({
            data: {
              storeId: STORE_ID,
              salesChannel: "IN_STORE",
              number: generateOrderNumber(),
              userId: quote.order.userId,
              customerName: quote.order.customerName,
              customerEmail: quote.order.customerEmail,
              customerPhone: quote.order.customerPhone,
              customerContactId: quote.order.customerContactId,
              crmIndexedAt: new Date(),
              status: "DELIVERED",
              paymentStatus: "PAID",
              subtotal: replacement.pricing.subtotal,
              discountTotal: replacement.pricing.discountTotal,
              shippingTotal: 0,
              grandTotal: replacement.pricing.grandTotal,
              currency: replacement.currency,
              idempotencyKey: `exchange:${record.id}`,
              notes: `Troca vinculada a ${quote.order.number} (${record.number}).`,
              metadata: {
                returnCaseId: record.id,
                originalOrderId: quote.order.id,
                creditApplied: Math.min(quote.creditTotal, quote.replacementTotal),
                differenceReceived: Math.max(0, quote.balance),
                soldByUserId: actorId,
              },
              items: {
                create: replacement.lines.map((l) => ({
                  productId: l.productId,
                  variantId: l.id,
                  productName: l.name,
                  variantName: l.variantName,
                  sku: l.sku,
                  unitPrice: l.unitPrice,
                  unitCost: l.unitCost,
                  quantity: l.quantity,
                  total: new Decimal(l.unitPrice).mul(l.quantity).toNumber(),
                  discountTotal: discounts.get(l.id) ?? 0,
                  attributesSnapshot: l.attributes,
                  imageUrl: l.image,
                })),
              },
            },
          });
          for (const line of replacement.lines)
            await sellInStoreStock(tx, {
              variantId: line.id,
              quantity: line.quantity,
              orderId: newOrder.id,
              actorId,
            });
          await tx.returnCase.update({
            where: { id: record.id },
            data: { replacementOrderId: newOrder.id },
          });
        }
        if (settled && quote.balance !== 0)
          await postCash(tx, {
            actor: actorId,
            kind: quote.balance > 0 ? "EXCHANGE" : "REFUND",
            method: input.manualMethod,
            amount: quote.balance,
            note: input.settlementNote,
            orderId: quote.order.id,
            returnCaseId: record.id,
            currency: quote.order.currency,
            key: `return:${record.id}`,
          });
        await refreshStockSignals(
          tx,
          quote.lines.map((l) => l.variantId),
        );
        await tx.auditEvent.create({
          data: {
            event: "RETURN_RECEIVED",
            entity: "ReturnCase",
            entityId: record.id,
            actorUserId: actorId,
            metadata: {
              kind: input.kind,
              orderId: quote.order.id,
              creditTotal: quote.creditTotal,
              balance: quote.balance,
            },
          },
        });
        return tx.returnCase.findUniqueOrThrow({ where: { id: record.id } });
      },
      { timeout: 15000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const record = await prisma.returnCase.findUnique({
        where: { idempotencyKey: key },
      });
      if (record) {
        verifyRetry(record, hash);
        return record;
      }
    }
    throw error;
  }
}

export async function settleReturnManually(
  actorId: string,
  id: string,
  note: string,
  method: MoneyMethod = "OTHER",
) {
  if (note.trim().length < 3 || note.length > 500)
    throw new Error("Informe como o valor foi devolvido presencialmente.");
  return prisma.$transaction(async (tx) => {
    await assertAdmin(tx, actorId);
    await lockCashStore(tx);
    const found = await tx.returnCase.findFirstOrThrow({
      where: { id, order: { storeId: STORE_ID } },
    });
    await lockReturnOrder(tx, found.orderId);
    const record = await tx.returnCase.findUniqueOrThrow({
      where: { id },
      include: { order: { select: { currency: true } } },
    });
    if (record.settlementStatus === "SETTLED") return record;
    if (record.settlementMethod !== "MANUAL")
      throw new Error("Este acerto deve ser confirmado pela operadora.");
    if (Number(record.balance) !== 0)
      await postCash(tx, {
        actor: actorId,
        kind: Number(record.balance) > 0 ? "EXCHANGE" : "REFUND",
        method,
        amount: Number(record.balance),
        note,
        orderId: record.orderId,
        returnCaseId: record.id,
        currency: record.order.currency,
        key: `return:${record.id}`,
      });
    const updated = await tx.returnCase.update({
      where: { id },
      data: {
        settlementStatus: "SETTLED",
        settledAt: new Date(),
        settlementNote: note.trim(),
      },
    });
    await tx.auditEvent.create({
      data: {
        event: "RETURN_SETTLED_MANUALLY",
        entity: "ReturnCase",
        entityId: id,
        actorUserId: actorId,
        metadata: { note: note.trim(), balance: Number(record.balance) },
      },
    });
    return updated;
  });
}

export async function refundReturn(actorId: string, id: string) {
  const claim = await prisma.$transaction(async (tx) => {
    await assertAdmin(tx, actorId);
    const found = await tx.returnCase.findFirstOrThrow({
      where: { id, order: { storeId: STORE_ID } },
    });
    await lockReturnOrder(tx, found.orderId);
    const record = await tx.returnCase.findUniqueOrThrow({
      where: { id },
      include: { payment: true },
    });
    if (record.settlementStatus === "SETTLED") return { record, done: true };
    if (
      record.settlementMethod !== "GATEWAY" ||
      Number(record.balance) >= 0 ||
      !record.payment?.providerPaymentId
    )
      throw new Error("Não há estorno de operadora disponível para este registro.");
    if (record.processingUntil && record.processingUntil > new Date())
      throw new Error(
        "O estorno está sendo processado. Aguarde antes de consultar novamente.",
      );
    await tx.returnCase.update({
      where: { id },
      data: {
        settlementStatus: "PROCESSING",
        processingUntil: new Date(Date.now() + 120000),
      },
    });
    return { record, done: false };
  });
  if (claim.done) return claim.record;
  const record = claim.record;
  const payment = record.payment!;
  try {
    const amount = new Decimal(record.balance.toString()).abs().toNumber();
    const result = await getPaymentProvider(payment.provider).refund({
      providerPaymentId: payment.providerPaymentId!,
      amount,
      reason: record.reason,
      idempotencyKey: `return-${record.id}`,
    });
    if (result.status !== "REFUNDED" || cents(result.amount) !== cents(amount))
      throw new Error(
        "O estorno ainda não foi confirmado com o valor esperado. Consulte novamente este mesmo registro.",
      );
    return await prisma.$transaction(async (tx) => {
      await lockReturnOrder(tx, record.orderId);
      const current = await tx.returnCase.findUniqueOrThrow({ where: { id } });
      if (current.settlementStatus === "SETTLED") return current;
      await tx.paymentTransaction.create({
        data: {
          paymentId: payment.id,
          type: "REFUND",
          status: "REFUNDED",
          amount,
          providerTransactionId: result.providerTransactionId,
          metadata: { returnCaseId: id },
        },
      });
      const sum = await tx.paymentTransaction.aggregate({
        where: { paymentId: payment.id, type: "REFUND", status: "REFUNDED" },
        _sum: { amount: true },
      });
      if (
        new Decimal(sum._sum.amount?.toString() ?? 0).greaterThanOrEqualTo(
          payment.amount.toString(),
        )
      ) {
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: "REFUNDED" },
        });
        await tx.order.update({
          where: { id: record.orderId },
          data: { paymentStatus: "REFUNDED" },
        });
      }
      const updated = await tx.returnCase.update({
        where: { id },
        data: {
          settlementStatus: "SETTLED",
          settledAt: new Date(),
          processingUntil: null,
          providerRefundId: result.providerTransactionId,
          settlementNote: "Estorno confirmado pela operadora.",
        },
      });
      await tx.auditEvent.create({
        data: {
          event: "RETURN_REFUNDED",
          entity: "ReturnCase",
          entityId: id,
          actorUserId: actorId,
          metadata: { amount, providerRefundId: result.providerTransactionId },
        },
      });
      return updated;
    });
  } catch {
    // A retry always uses the same durable key, including after an ambiguous timeout.
    await prisma.returnCase.updateMany({
      where: { id, settlementStatus: { not: "SETTLED" } },
      data: { settlementStatus: "PENDING", processingUntil: null },
    });
    throw new Error(
      "Não foi possível confirmar o estorno. Tente novamente neste mesmo registro; não faça um segundo reembolso manual enquanto a operadora não confirmar.",
    );
  }
}

export async function getReturnOrder(orderId: string) {
  return prisma.order.findFirst({
    where: { id: orderId, storeId: STORE_ID },
    include: {
      items: true,
      payments: true,
      returns: { include: { lines: true }, orderBy: { createdAt: "desc" } },
      exchangeFor: { select: { id: true, number: true, orderId: true } },
    },
  });
}

export async function listReturns(orderId?: string) {
  return prisma.returnCase.findMany({
    where: { order: { storeId: STORE_ID }, ...(orderId ? { orderId } : {}) },
    include: {
      order: { select: { id: true, number: true, customerName: true } },
      replacementOrder: { select: { id: true, number: true } },
      lines: { include: { orderItem: true } },
      actor: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    ...(orderId ? {} : { take: 100 }),
  });
}

export async function inspectReturnLine(actorId: string, value: unknown) {
  const input = inspectReturnSchema.parse(value);
  const key = `return-inspection:${actorId}:${input.idempotencyKey}`;
  const hash = computeRequestHash(input);
  return prisma.$transaction(async (tx) => {
    await assertAdmin(tx, actorId);
    const found = await tx.returnLine.findFirstOrThrow({
      where: { id: input.lineId, returnCase: { order: { storeId: STORE_ID } } },
      include: { returnCase: true },
    });
    await lockReturnOrder(tx, found.returnCase.orderId);
    const repeated = await tx.auditEvent.findUnique({ where: { id: key } });
    if (repeated) {
      if ((repeated.metadata as { hash?: string } | null)?.hash !== hash)
        throw new Error("Chave de conferência reutilizada com outros dados.");
      return;
    }
    const line = await tx.returnLine.findUniqueOrThrow({
      where: { id: input.lineId },
      include: { orderItem: true },
    });
    if (
      line.destination !== "QUARANTINE" ||
      line.approvedQuantity + line.discardedQuantity + input.quantity > line.quantity
    )
      throw new Error("Quantidade indisponível para conferência de quarentena.");
    if (!line.orderItem.variantId)
      throw new Error("Variante excluída; confira o estoque antes de continuar.");
    const variantId = line.orderItem.variantId;
    const discard = input.decision === "DISCARD" ? input.quantity : 0;
    const changed =
      await tx.$executeRaw`UPDATE inventory SET "quantityQuarantined"="quantityQuarantined"-${input.quantity}, "quantityOnHand"="quantityOnHand"-${discard}, "updatedAt"=NOW() WHERE "variantId"=${variantId} AND "quantityQuarantined">=${input.quantity} AND "quantityOnHand">=${discard}`;
    if (changed !== 1)
      throw new Error("Saldo de quarentena inconsistente; confira o estoque.");
    await tx.returnLine.update({
      where: { id: line.id },
      data:
        input.decision === "DISCARD"
          ? { discardedQuantity: { increment: input.quantity } }
          : { approvedQuantity: { increment: input.quantity } },
    });
    const inventory = await tx.inventory.findUniqueOrThrow({ where: { variantId } });
    await tx.inventoryMovement.create({
      data: {
        inventoryId: inventory.id,
        variantId,
        type: "ADJUSTMENT",
        quantity: -discard,
        referenceId: found.returnCaseId,
        userId: actorId,
        reason:
          `${input.decision === "DISCARD" ? "Baixa definitiva" : "Liberação para venda"} de ${input.quantity} peça(s) em quarentena: ${input.reason}`.slice(
            0,
            500,
          ),
      },
    });
    await refreshStockSignals(tx, [variantId]);
    await tx.auditEvent.create({
      data: {
        id: key,
        event: "RETURN_QUARANTINE_INSPECTED",
        entity: "ReturnCase",
        entityId: found.returnCaseId,
        actorUserId: actorId,
        metadata: {
          hash,
          lineId: line.id,
          decision: input.decision,
          quantity: input.quantity,
          reason: input.reason,
        },
      },
    });
  });
}
