import "server-only";

import { randomBytes } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { PUBLIC_STOREFRONT_STORE_ID as storeId } from "@/modules/settings/appearance";
import {
  defaultGiftCardSettings,
  giftCardSettingsSchema,
  validateGiftCardAmount,
} from "./rules";

export interface GiftCardOrderLine {
  giftCardAmount?: number;
  cartItemId?: string;
  unitPrice: number;
  quantity: number;
}

export async function issueOrderGiftCards(
  tx: Prisma.TransactionClient,
  orderId: string,
  buyerId: string | null,
  lines: GiftCardOrderLine[],
) {
  const gifts = lines.filter((line) => line.giftCardAmount != null);
  if (!gifts.length) return;
  const settings = giftCardSettingsSchema.parse(
    (await tx.giftCardSettings.findUnique({ where: { storeId } })) ??
      defaultGiftCardSettings,
  );
  const data = [];
  for (const line of gifts) {
    validateGiftCardAmount(line.giftCardAmount!, settings);
    if (
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > 99 ||
      Math.round(line.unitPrice * 100) !== line.giftCardAmount ||
      !line.cartItemId
    )
      throw new Error("Cartão de presente inválido no carrinho.");
    for (let index = 0; index < line.quantity; index++) {
      data.push({
        storeId,
        orderId,
        buyerId,
        token: randomBytes(32).toString("hex"),
        issueKey: `${orderId}:${line.cartItemId}:${index}`,
        amount: line.giftCardAmount!,
        status: "PENDING" as const,
      });
    }
  }
  if (data.length > 99) throw new Error("Compre até 99 cartões de presente por pedido.");
  await tx.giftCard.createMany({ data });
}

export async function blockOrderGiftCardsForRefund(
  tx: Prisma.TransactionClient,
  orderId: string,
) {
  const cards = await tx.giftCard.findMany({
    where: { orderId },
    select: { status: true },
  });
  if (cards.some((card) => card.status === "USED" || card.status === "RESERVED"))
    throw new Error(
      "Um cartão deste pedido já foi utilizado ou está reservado. Revise antes de reembolsar.",
    );
  const eligible = cards.filter(
    (card) => card.status === "ACTIVE" || card.status === "PENDING",
  ).length;
  const result = await tx.giftCard.updateMany({
    where: { orderId, status: { in: ["PENDING", "ACTIVE"] }, usedAt: null },
    data: { status: "VOID" },
  });
  if (result.count !== eligible)
    throw new Error(
      "A situação de um cartão mudou. Consulte novamente antes de reembolsar.",
    );
}
