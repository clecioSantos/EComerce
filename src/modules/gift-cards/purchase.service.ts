import "server-only";

import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { requireUser } from "@/lib/auth/dal";
import { PUBLIC_STOREFRONT_STORE_ID as storeId } from "@/modules/settings/appearance";
import { generateOrderNumber } from "@/modules/orders/order";
import { confirmOrderPayment } from "@/modules/orders/order.service";
import {
  initiatePayment,
  getLatestPaymentIntent,
} from "@/modules/payments/payment.service";
import { isUniqueConstraintError } from "@/lib/db/errors";
import { getGiftCardSettings } from "./gift-card.service";
import { purchaseGiftCardSchema, validateGiftCardAmount } from "./rules";

export async function purchaseGiftCard(input: unknown) {
  const user = await requireUser();
  const data = purchaseGiftCardSchema.parse(input);
  let card = await prisma.giftCard.findUnique({ where: { issueKey: data.issueKey } });
  if (
    card &&
    (card.buyerId !== user.id || card.amount !== data.amount || card.storeId !== storeId)
  )
    throw new Error("Tentativa de compra inválida.");
  if (!card) {
    validateGiftCardAmount(data.amount, await getGiftCardSettings());
    try {
      const order = await prisma.order.create({
        data: {
          storeId,
          number: generateOrderNumber(),
          userId: user.id,
          customerName: user.name || user.email,
          customerEmail: user.email,
          subtotal: data.amount / 100,
          grandTotal: data.amount / 100,
          shippingAddress: {},
          metadata: { kind: "gift_card" },
          items: {
            create: {
              productName: "Cartão de presente",
              sku: "GIFT-CARD",
              unitPrice: data.amount / 100,
              quantity: 1,
              total: data.amount / 100,
            },
          },
          giftCard: {
            create: {
              storeId,
              token: randomBytes(32).toString("hex"),
              issueKey: data.issueKey,
              amount: data.amount,
              buyerId: user.id,
            },
          },
        },
        include: { giftCard: true },
      });
      card = order.giftCard;
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error;
      card = await prisma.giftCard.findUnique({ where: { issueKey: data.issueKey } });
    }
  }
  if (
    !card?.orderId ||
    card.buyerId !== user.id ||
    card.amount !== data.amount ||
    card.storeId !== storeId
  )
    throw new Error("Não foi possível recuperar esta compra.");
  const order = await prisma.order.findUniqueOrThrow({ where: { id: card.orderId } });
  if (order.status !== "PENDING") return { token: card.token };
  const existing = await getLatestPaymentIntent(order.id);
  if (existing) {
    if (existing.intent.status === "PAID") await confirmOrderPayment(order.id);
    return { token: card.token };
  }
  const { intent } = await initiatePayment({
    orderId: order.id,
    amount: card.amount / 100,
    currency: "BRL",
    method: "PIX",
    customer: { name: user.name || user.email, email: user.email },
    idempotencyKey: `gift-card:${card.id}`,
  });
  if (intent.status === "PAID") await confirmOrderPayment(order.id);
  return { token: card.token };
}
