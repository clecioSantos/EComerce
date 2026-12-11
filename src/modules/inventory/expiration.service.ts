import "server-only";

import { prisma } from "@/lib/db/prisma";
import { logEvent } from "@/lib/logger";
import { getRequestId } from "@/lib/request-context";
import { validateOrderTransition } from "@/modules/orders/order";
import { releaseGiftCard } from "@/modules/gift-cards/redemption.service";
import { orderHasGiftCards } from "@/modules/gift-cards/rules";

import { releaseStock } from "./inventory.service";
import {
  findExpiredActiveReservations,
  markReservationExpired,
} from "./reservation.service";

export interface ExpirationResult {
  releasedReservations: number;
  expiredOrders: number;
}

/**
 * Expira reservas ACTIVE cujo `expiresAt` já passou, liberando o estoque.
 *
 * Idempotente: a transição ACTIVE -> EXPIRED usa update condicional, então uma
 * segunda execução não libera estoque novamente.
 *
 * Se, após liberar as reservas, o pedido continuar PENDING e sem reservas
 * ativas, ele é marcado como EXPIRED (transição validada pela máquina de
 * estados). Não há agendamento aqui; o serviço está pronto para ser chamado por
 * um cron/job externo.
 */
export async function expireOverdueReservations(
  now: Date = new Date(),
): Promise<ExpirationResult> {
  const candidates = await findExpiredActiveReservations(now);
  const touchedOrders = new Set<string>();
  let releasedReservations = 0;

  for (const reservation of candidates) {
    const released = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id=${reservation.orderId} FOR UPDATE`;
      const current = await tx.order.findUniqueOrThrow({
        where: { id: reservation.orderId },
      });
      if (current.status !== "PENDING" || current.paymentStatus === "PAID") return false;
      await tx.$queryRaw`SELECT "variantId" FROM inventory WHERE "variantId"=${reservation.variantId} FOR UPDATE`;
      const claimed = await markReservationExpired(tx, reservation.id, now);
      if (!claimed) return false;

      await releaseStock(
        reservation.variantId,
        reservation.quantity,
        reservation.orderId,
        tx,
      );
      return true;
    });

    if (released) {
      releasedReservations += 1;
      touchedOrders.add(reservation.orderId);
    }
  }

  let expiredOrders = 0;
  for (const orderId of touchedOrders) {
    const expired = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id=${orderId} FOR UPDATE`;
      const order = await tx.order.findUnique({ where: { id: orderId } });
      if (!order || order.status !== "PENDING" || order.paymentStatus === "PAID")
        return false;
      if (await tx.stockReservation.count({ where: { orderId, status: "ACTIVE" } }))
        return false;
      if (!validateOrderTransition(order.status, "EXPIRED").valid) return false;
      await tx.order.update({ where: { id: orderId }, data: { status: "EXPIRED" } });
      await tx.assistedSale.updateMany({
        where: { convertedOrderId: orderId, status: "CONVERTED" },
        data: { status: "EXPIRED" },
      });
      if (Number(order.giftCardDiscount) > 0) await releaseGiftCard(tx, orderId);
      if (orderHasGiftCards(order.metadata))
        await tx.giftCard.updateMany({
          where: { orderId, status: "PENDING" },
          data: { status: "VOID" },
        });
      return true;
    });
    if (expired) {
      expiredOrders++;
      logEvent("ORDER_EXPIRED", { requestId: await getRequestId(), orderId });
    }
  }

  return { releasedReservations, expiredOrders };
}
