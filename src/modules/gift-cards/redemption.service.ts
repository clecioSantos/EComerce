import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { PUBLIC_STOREFRONT_STORE_ID as storeId } from "@/modules/settings/appearance";
import { assertGiftCardCodeLookupAllowed } from "./lookup-limit";
import {
  effectiveGiftCardStatus,
  giftCardCheckoutCodeSchema,
  giftCardTokenSchema,
} from "./rules";

export async function checkoutGiftCard(value: string, idempotencyKey?: string | null) {
  const code = giftCardCheckoutCodeSchema.parse(value);
  const isToken = giftCardTokenSchema.safeParse(code).success;
  if (!isToken) await assertGiftCardCodeLookupAllowed();
  const card = await prisma.giftCard.findFirst({
    where: { storeId, ...(isToken ? { token: code } : { code }) },
    include: {
      order: { select: { status: true, paymentStatus: true } },
      redemptionOrder: { select: { idempotencyKey: true } },
    },
  });
  if (!card) throw new Error("Cartão de presente não encontrado.");
  const status = effectiveGiftCardStatus(card);
  if (
    status !== "ACTIVE" &&
    !(
      (status === "RESERVED" || status === "USED") &&
      idempotencyKey &&
      card.redemptionOrder?.idempotencyKey === idempotencyKey
    )
  )
    throw new Error("Cartão inválido, já utilizado ou reservado em outra compra.");
  return card;
}

export async function reserveGiftCard(
  tx: Prisma.TransactionClient,
  token: string,
  orderId: string,
) {
  const result = await tx.giftCard.updateMany({
    where: {
      storeId,
      token,
      status: "ACTIVE",
      redemptionOrderId: null,
      usedAt: null,
      OR: [
        { orderId: null },
        {
          order: {
            paymentStatus: "PAID",
            status: { in: ["PAID", "PROCESSING", "SHIPPED", "DELIVERED"] },
          },
        },
      ],
    },
    data: { status: "RESERVED", redemptionOrderId: orderId },
  });
  if (result.count !== 1)
    throw new Error(
      "O cartão de presente não está mais disponível. Confira antes de tentar novamente.",
    );
}

export async function consumeGiftCard(
  tx: Prisma.TransactionClient,
  orderId: string,
  userId: string | null,
) {
  const result = await tx.giftCard.updateMany({
    where: {
      storeId,
      redemptionOrderId: orderId,
      status: "RESERVED",
      usedAt: null,
      OR: [
        { orderId: null },
        {
          order: {
            paymentStatus: "PAID",
            status: { in: ["PAID", "PROCESSING", "SHIPPED", "DELIVERED"] },
          },
        },
      ],
    },
    data: {
      status: "USED",
      usedAt: new Date(),
      usedById: userId ?? `guest:${orderId}`,
      usedChannel: "ONLINE",
    },
  });
  if (result.count !== 1)
    throw new Error(
      "O cartão reservado não está válido. O pagamento precisa ser revisado pela loja.",
    );
  await tx.auditEvent.create({
    data: {
      event: "GIFT_CARD_REDEEMED_ONLINE",
      entity: "Order",
      entityId: orderId,
      actorUserId: userId,
    },
  });
}

export async function releaseGiftCard(tx: Prisma.TransactionClient, orderId: string) {
  await tx.giftCard.updateMany({
    where: { storeId, redemptionOrderId: orderId, status: "RESERVED", usedAt: null },
    data: { status: "ACTIVE", redemptionOrderId: null },
  });
}
