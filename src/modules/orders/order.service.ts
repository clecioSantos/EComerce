import { restoreStockCost } from "@/modules/operations/stock-cost";
import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { contactForSale } from "@/modules/operations/contacts.service";
import { transferAssistedReservation } from "@/modules/operations/assisted-sales.service";
import type { OrderStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { settleConditionalOrder } from "@/modules/conditional/settlement";
import { isUniqueConstraintError } from "@/lib/db/errors";
import { logEvent } from "@/lib/logger";
import { getRequestId } from "@/lib/request-context";
import { closeCart } from "@/modules/cart/cart.service";
import {
  consumeStock,
  releaseStock,
  reserveStock,
  restockStock,
  type DbClient,
} from "@/modules/inventory/inventory.service";
import {
  createReservation,
  listActiveReservationsForOrder,
  markReservationConsumed,
  markReservationReleased,
} from "@/modules/inventory/reservation.service";
import { multiplyMoney } from "@/modules/pricing/engine";
import {
  isGiftCardOrder,
  isGiftCardItem,
  orderHasGiftCards,
} from "@/modules/gift-cards/rules";
import { issueOrderGiftCards } from "@/modules/gift-cards/issuance.service";
import {
  reserveGiftCard,
  consumeGiftCard,
  releaseGiftCard,
} from "@/modules/gift-cards/redemption.service";
import { consumeCoupon } from "@/modules/promotions/promotion.service";

import { assertOrderTransition, generateOrderNumber } from "./order";
import { assertNoReturnMovements } from "./return-guards";
import type { ShippingAddressSnapshot } from "./schemas";

export interface OrderLineInput {
  giftCardAmount?: number;
  cartItemId?: string;
  productId: string;
  variantId: string;
  productName: string;
  variantName: string | null;
  sku: string;
  unitPrice: number;
  quantity: number;
  discount: number;
  attributesSnapshot: { attributeName: string; value: string }[];
  imageUrl: string | null;
}

export interface CreateOrderInput {
  assistedSaleId?: string | null;
  userId?: string | null;
  customer: { name: string; email: string; phone?: string | null };
  shippingAddress?: ShippingAddressSnapshot | null;
  billingAddress?: ShippingAddressSnapshot | null;
  lines: OrderLineInput[];
  totals: {
    subtotal: number;
    discountTotal: number;
    shippingTotal: number;
    taxTotal?: number;
    financingTotal?: number;
    grandTotal: number;
    currency: string;
  };
  shipping: {
    provider: string;
    method: string;
    serviceId?: string | null;
    company?: string | null;
    estimatedDaysMin?: number | null;
    estimatedDaysMax?: number | null;
    /** Snapshot serializável da opção selecionada. */
    snapshot?: unknown;
  };
  coupon?: { id: string; code: string } | null;
  cartId?: string | null;
  notes?: string | null;
  idempotencyKey?: string | null;
  requestHash?: string | null;
  giftCard?: { token: string; discount: number } | null;
  paymentTerms?: Prisma.InputJsonValue;
}

const PAID_LIKE_STATUSES: OrderStatus[] = ["PAID", "PROCESSING", "SHIPPED", "DELIVERED"];

/**
 * Cria o pedido com snapshot dos produtos, reserva estoque atomicamente
 * (criando StockReservation), consome cupom e limpa o carrinho — tudo em uma
 * única transação. Qualquer falha faz rollback completo.
 *
 * IMPORTANTE: preço/estoque NUNCA vêm do cliente; `input.lines` e `input.totals`
 * são recalculados no servidor (checkout.service) antes de chamar esta função.
 */
export async function createOrder(input: CreateOrderInput) {
  const requestId = await getRequestId();
  const physicalLines = input.lines.filter((line) => line.giftCardAmount == null);
  try {
    return await prisma.$transaction(async (tx) => {
      if (input.assistedSaleId) {
        await tx.$queryRaw`SELECT id FROM assisted_sales WHERE id=${input.assistedSaleId} FOR UPDATE`;
        if (input.idempotencyKey) {
          const prior = await tx.order.findUnique({
            where: { idempotencyKey: input.idempotencyKey },
            include: { items: true },
          });
          if (prior) {
            if (prior.requestHash !== input.requestHash)
              throw new Error("Idempotency-Key reutilizada com outro pedido.");
            return prior;
          }
        }
      }
      const ids = [...new Set(physicalLines.map((l) => l.variantId))].sort();
      if (ids.length)
        await tx.$queryRaw(
          Prisma.sql`SELECT "variantId" FROM inventory WHERE "variantId" IN (${Prisma.join(ids)}) ORDER BY "variantId" FOR UPDATE`,
        );
      if (input.assistedSaleId)
        await transferAssistedReservation(
          tx,
          input.assistedSaleId,
          input.userId ?? null,
          physicalLines,
        );
      const costs = new Map(
        (
          await tx.productVariant.findMany({
            where: { id: { in: ids } },
            select: { id: true, averageCost: true },
          })
        ).map((v) => [v.id, v.averageCost]),
      );
      const contact = await contactForSale(tx, {
        ...input.customer,
        userId: input.userId,
      });
      // 1. Criar o pedido (PENDING) com os itens (snapshot).
      const order = await tx.order.create({
        data: {
          number: generateOrderNumber(),
          userId: input.userId ?? null,
          customerContactId: contact?.id,
          crmIndexedAt: new Date(),
          status: "PENDING",
          paymentStatus: "PENDING",
          customerName: input.customer.name,
          customerEmail: input.customer.email,
          customerPhone: input.customer.phone ?? null,
          subtotal: input.totals.subtotal,
          discountTotal: input.totals.discountTotal,
          shippingTotal: input.totals.shippingTotal,
          taxTotal: input.totals.taxTotal ?? 0,
          financingTotal: input.totals.financingTotal ?? 0,
          paymentTerms: input.paymentTerms,
          grandTotal: input.totals.grandTotal,
          metadata: input.lines.some((line) => line.giftCardAmount != null)
            ? { hasGiftCards: true }
            : undefined,
          giftCardDiscount: input.giftCard?.discount ?? 0,
          currency: input.totals.currency,
          couponId: input.coupon?.id ?? null,
          couponCode: input.coupon?.code ?? null,
          idempotencyKey: input.idempotencyKey ?? null,
          requestHash: input.requestHash ?? null,
          cartId: input.cartId ?? null,
          shippingAddress: (input.shippingAddress ??
            {}) as unknown as Prisma.InputJsonValue,
          billingAddress: (input.billingAddress ??
            undefined) as unknown as Prisma.InputJsonValue,
          shippingProvider: input.shipping.provider,
          shippingMethod: input.shipping.method,
          shippingServiceId: input.shipping.serviceId ?? null,
          shippingCompany: input.shipping.company ?? null,
          shippingEstimatedDaysMin: input.shipping.estimatedDaysMin ?? null,
          shippingEstimatedDaysMax: input.shipping.estimatedDaysMax ?? null,
          shippingSnapshot: (input.shipping.snapshot ??
            undefined) as unknown as Prisma.InputJsonValue,
          notes: input.notes ?? null,
          items: {
            create: input.lines.map((line) => ({
              productId: line.giftCardAmount != null ? null : line.productId,
              variantId: line.giftCardAmount != null ? null : line.variantId,
              metadata:
                line.giftCardAmount != null
                  ? { kind: "gift_card", amountCents: line.giftCardAmount }
                  : undefined,
              productName: line.productName,
              variantName: line.variantName,
              sku: line.sku,
              unitPrice: line.unitPrice,
              unitCost: costs.get(line.variantId),
              quantity: line.quantity,
              total: multiplyMoney(line.unitPrice, line.quantity),
              discountTotal: line.discount,
              attributesSnapshot:
                line.attributesSnapshot as unknown as Prisma.InputJsonValue,
              imageUrl: line.imageUrl,
            })),
          },
        },
        include: { items: true },
      });

      // 2. Reservar estoque de forma atômica e registrar a reserva explícita.
      if (input.giftCard) await reserveGiftCard(tx, input.giftCard.token, order.id);
      await issueOrderGiftCards(tx, order.id, input.userId ?? null, input.lines);
      for (const line of [...physicalLines].sort((a, b) =>
        a.variantId.localeCompare(b.variantId),
      )) {
        await reserveStock(line.variantId, line.quantity, order.id, tx);
        await createReservation(tx, {
          orderId: order.id,
          variantId: line.variantId,
          quantity: line.quantity,
        });
      }
      if (input.assistedSaleId)
        await tx.assistedSale.update({
          where: { id: input.assistedSaleId },
          data: { status: "CONVERTED", convertedOrderId: order.id },
        });

      // 3. Consumir o cupom de forma atômica (dentro desta transação).
      if (input.coupon) {
        await consumeCoupon(tx, {
          couponId: input.coupon.id,
          orderId: order.id,
          userId: input.userId ?? null,
        });
      }

      // 4. O carrinho NÃO é fechado aqui: só será esvaziado quando o pagamento
      //    for confirmado (ver `consumeOrderReservations`). Assim, uma falha de
      //    pagamento preserva os itens para o cliente tentar novamente.

      logEvent("ORDER_CREATED", {
        requestId,
        userId: input.userId ?? null,
        orderId: order.id,
        total: input.totals.grandTotal,
        lines: input.lines.length,
      });
      logEvent("STOCK_RESERVED", {
        requestId,
        orderId: order.id,
        lines: input.lines.length,
      });

      return order;
    });
  } catch (error) {
    // Concorrência: duas requisições com a mesma chave. A perdedora recebe
    // violação de unicidade e aqui devolvemos o pedido já criado.
    if (input.idempotencyKey && isUniqueConstraintError(error)) {
      const existing = await prisma.order.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { items: true },
      });
      if (existing) {
        if (
          existing.requestHash &&
          input.requestHash &&
          existing.requestHash !== input.requestHash
        ) {
          throw new Error("Idempotency-Key reutilizada com um payload diferente.");
        }
        return existing;
      }
    }
    throw error;
  }
}

/**
 * Consome as reservas ativas do pedido e marca como PAID. Deve rodar dentro de
 * uma transação (recebe `tx`). Idempotente e com transição validada.
 */
export async function consumeOrderReservations(
  tx: DbClient,
  orderId: string,
): Promise<void> {
  const requestId = await getRequestId();
  await tx.$queryRaw`SELECT id FROM orders WHERE id=${orderId} FOR UPDATE`;
  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });
  if (!order) throw new Error("Pedido não encontrado.");
  if (PAID_LIKE_STATUSES.includes(order.status)) return; // idempotente
  if (order.conditionalCaseId) {
    await settleConditionalOrder(tx, orderId, order.conditionalCaseId);
    return;
  }

  assertOrderTransition(order.status, "PAID");

  if (isGiftCardOrder(order.metadata)) {
    await tx.giftCard.updateMany({
      where: { orderId, status: "PENDING" },
      data: { status: "ACTIVE", activatedAt: new Date() },
    });
    await tx.order.update({
      where: { id: orderId },
      data: { status: "PAID", paymentStatus: "PAID" },
    });
    return;
  }

  const reservations = await listActiveReservationsForOrder(tx, orderId);
  if (Number(order.giftCardDiscount) > 0)
    await consumeGiftCard(tx, orderId, order.userId);
  if (
    order.items
      .filter((item) => !isGiftCardItem(item.metadata))
      .some(
        (i) =>
          !i.variantId ||
          reservations
            .filter((r) => r.variantId === i.variantId)
            .reduce((sum, r) => sum + r.quantity, 0) !== i.quantity,
      )
  )
    throw new Error(
      "A reserva de estoque expirou ou foi liberada. Solicite um novo pedido.",
    );
  const costIds = [...new Set(reservations.map((r) => r.variantId))].sort();
  if (costIds.length) {
    await tx.$queryRaw(
      Prisma.sql`SELECT "variantId" FROM inventory WHERE "variantId" IN (${Prisma.join(costIds)}) ORDER BY "variantId" FOR UPDATE`,
    );
    const variants = await tx.productVariant.findMany({
      where: { id: { in: costIds } },
      select: { id: true, averageCost: true },
    });
    for (const v of variants)
      await tx.orderItem.updateMany({
        where: { orderId, variantId: v.id },
        data: { unitCost: v.averageCost },
      });
  }
  for (const reservation of [...reservations].sort((a, b) =>
    a.variantId.localeCompare(b.variantId),
  )) {
    await consumeStock(reservation.variantId, reservation.quantity, order.id, tx);
    await markReservationConsumed(tx, reservation.id);
  }

  await tx.order.update({
    where: { id: orderId },
    data: { status: "PAID", paymentStatus: "PAID" },
  });
  if (orderHasGiftCards(order.metadata))
    await tx.giftCard.updateMany({
      where: { orderId, status: "PENDING" },
      data: { status: "ACTIVE", activatedAt: new Date() },
    });

  // Agora sim: pagamento confirmado → esvazia o carrinho de origem.
  if (order.cartId) {
    await closeCart(tx, order.cartId);
  }

  logEvent("STOCK_CONSUMED", {
    requestId,
    orderId,
    lines: reservations.length,
  });
}

/**
 * Pagamento aprovado: consome as reservas ativas e marca o pedido como PAID.
 */
export async function confirmOrderPayment(orderId: string) {
  return prisma.$transaction(async (tx) => {
    await consumeOrderReservations(tx, orderId);
    return tx.order.findUniqueOrThrow({ where: { id: orderId } });
  });
}

/**
 * Cancelamento:
 * - PENDING -> RELEASE das reservas ativas (volta ao disponível).
 * - PAID/PROCESSING/SHIPPED/DELIVERED -> RESTOCK do físico (reservas já consumidas).
 * Idempotente e com transição validada.
 */
export async function cancelOrder(orderId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM orders WHERE id=${orderId} FOR UPDATE`;
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order) throw new Error("Pedido não encontrado.");
    if (order.salesChannel === "IN_STORE")
      throw new Error("Cancele esta venda pelo fluxo de venda presencial.");
    if (order.status === "CANCELED") return order; // idempotente
    await assertNoReturnMovements(tx, order.id);
    if (order.conditionalCaseId)
      throw new Error(
        "Acerto de condicional não pode ser cancelado como pedido comum. Resolva as peças no módulo Condicionais.",
      );

    assertOrderTransition(order.status, "CANCELED");

    if (isGiftCardOrder(order.metadata)) {
      if (order.paymentStatus === "PAID")
        throw new Error("Use o reembolso para cancelar um cartão de presente pago.");
      await tx.giftCard.updateMany({
        where: { orderId, status: "PENDING" },
        data: { status: "VOID" },
      });
      return tx.order.update({ where: { id: orderId }, data: { status: "CANCELED" } });
    }
    if (orderHasGiftCards(order.metadata)) {
      if (order.paymentStatus === "PAID")
        throw new Error(
          "Use o reembolso para cancelar um pedido com cartões de presente pagos.",
        );
      await tx.giftCard.updateMany({
        where: { orderId, status: "PENDING" },
        data: { status: "VOID" },
      });
    }

    const requestId = await getRequestId();
    const wasPaidLike = PAID_LIKE_STATUSES.includes(order.status);
    if (Number(order.giftCardDiscount) > 0 && !wasPaidLike)
      await releaseGiftCard(tx, orderId);

    if (!wasPaidLike) {
      const reservations = await listActiveReservationsForOrder(tx, order.id);
      for (const reservation of reservations) {
        await releaseStock(reservation.variantId, reservation.quantity, order.id, tx);
        await markReservationReleased(tx, reservation.id);
      }
      logEvent("STOCK_RELEASED", {
        requestId,
        orderId,
        lines: reservations.length,
      });
    } else {
      for (const item of [...order.items].sort((a, b) =>
        (a.variantId ?? "").localeCompare(b.variantId ?? ""),
      )) {
        if (!item.variantId) {
          throw new Error(
            `Item ${item.sku} sem variante vinculada; não é possível devolver estoque automaticamente.`,
          );
        }
        await restockStock(item.variantId, item.quantity, order.id, tx);
        await restoreStockCost(tx, item.variantId, item.quantity, item.unitCost);
      }
      logEvent("STOCK_RESTOCKED", {
        requestId,
        orderId,
        lines: order.items.length,
      });
    }

    const cancelled = await tx.order.update({
      where: { id: orderId },
      data: { status: "CANCELED" },
    });
    await tx.assistedSale.updateMany({
      where: { convertedOrderId: orderId, status: "CONVERTED" },
      data: { status: "CANCELED" },
    });
    logEvent("ORDER_CANCELLED", { requestId, orderId });
    return cancelled;
  });
}

export async function updateOrderStatus(orderId: string, status: OrderStatus) {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw new Error("Pedido não encontrado.");
  if (isGiftCardOrder(order.metadata) && status !== "CANCELED" && status !== "REFUNDED") {
    throw new Error(
      "O cartão de presente é liberado automaticamente após a confirmação do pagamento.",
    );
  }
  if (order.salesChannel === "IN_STORE")
    throw new Error(
      "Vendas presenciais não passam por pagamento ou entrega online. Use o cancelamento da venda presencial.",
    );
  if (order.conditionalCaseId)
    throw new Error(
      "Atualize este acerto pelo módulo Condicionais; o pagamento é confirmado pelo provedor.",
    );
  if (status === "CANCELED") return cancelOrder(orderId);
  if (status === "PAID") return confirmOrderPayment(orderId);
  if (status === "REFUNDED") {
    throw new Error("Reembolso deve ser realizado pelo fluxo de refund (refundOrder).");
  }
  assertOrderTransition(order.status, status);
  return prisma.order.update({ where: { id: orderId }, data: { status } });
}

const orderInclude = {
  giftCards: true,
  returns: { select: { id: true } },
  exchangeFor: { select: { id: true } },
  items: true,
  payments: true,
  coupon: true,
} satisfies Prisma.OrderInclude;

export async function getOrderById(orderId: string, userId?: string) {
  return prisma.order.findFirst({
    where: { id: orderId, ...(userId ? { userId } : {}) },
    include: orderInclude,
  });
}

export async function getOrderByNumber(number: string) {
  return prisma.order.findUnique({
    where: { number },
    include: orderInclude,
  });
}

export async function listUserOrders(userId: string) {
  return prisma.order.findMany({
    where: { userId },
    include: { items: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function listAllOrders(status?: OrderStatus) {
  return prisma.order.findMany({
    where: status ? { status } : undefined,
    include: { items: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export async function getOrderCount() {
  return prisma.order.count();
}

export async function getRevenueTotal() {
  const result = await prisma.order.aggregate({
    where: { paymentStatus: "PAID" },
    _sum: { grandTotal: true, returnedTotal: true },
  });
  return Number(result._sum.grandTotal ?? 0) - Number(result._sum.returnedTotal ?? 0);
}
