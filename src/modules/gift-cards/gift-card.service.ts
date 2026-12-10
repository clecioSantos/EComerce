import "server-only";

import { prisma } from "@/lib/db/prisma";
import { requireAdmin } from "@/lib/auth/dal";
import { PUBLIC_STOREFRONT_STORE_ID as storeId } from "@/modules/settings/appearance";
import {
  defaultGiftCardSettings,
  giftCardSettingsSchema,
  giftCardTokenSchema,
} from "./rules";

export async function getGiftCardSettings() {
  const settings = await prisma.giftCardSettings.findUnique({ where: { storeId } });
  return giftCardSettingsSchema.parse(settings ?? defaultGiftCardSettings);
}

export async function saveGiftCardSettings(input: unknown) {
  await requireAdmin();
  const data = giftCardSettingsSchema.parse(input);
  await prisma.giftCardSettings.upsert({
    where: { storeId },
    create: { storeId, ...data },
    update: data,
  });
}

export async function findGiftCard(token: string) {
  if (!giftCardTokenSchema.safeParse(token).success) return null;
  return prisma.giftCard.findFirst({
    where: { storeId, token },
    include: { order: { select: { paymentStatus: true, status: true } } },
  });
}

export async function listGiftCards() {
  await requireAdmin();
  return prisma.giftCard.findMany({
    where: { storeId },
    include: { order: { select: { status: true, paymentStatus: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export async function redeemGiftCard(token: string) {
  const admin = await requireAdmin();
  giftCardTokenSchema.parse(token);
  // The conditional UPDATE is atomic: concurrent requests cannot redeem twice.
  return prisma.$transaction(async (tx) => {
    const result = await tx.giftCard.updateMany({
      where: {
        storeId,
        token,
        status: "ACTIVE",
        usedAt: null,
        redemptionOrderId: null,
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
        usedById: admin.id,
        usedChannel: "STORE",
      },
    });
    if (result.count !== 1)
      throw new Error(
        "Este cartão não está válido ou já foi utilizado. Atualize a consulta.",
      );
    const card = await tx.giftCard.findUniqueOrThrow({ where: { token } });
    await tx.auditEvent.create({
      data: {
        event: "GIFT_CARD_REDEEMED",
        entity: "GiftCard",
        entityId: card.id,
        actorUserId: admin.id,
        metadata: { amount: card.amount },
      },
    });
  });
}
