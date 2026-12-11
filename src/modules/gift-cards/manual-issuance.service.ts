import "server-only";

import { randomBytes } from "node:crypto";
import { requireAdmin } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import { isUniqueConstraintError } from "@/lib/db/errors";
import { PUBLIC_STOREFRONT_STORE_ID as storeId } from "@/modules/settings/appearance";
import { manualGiftCardSchema } from "./rules";

export async function issueManualGiftCard(input: unknown) {
  const admin = await requireAdmin();
  const data = manualGiftCardSchema.parse(input);
  const issueKey = `admin:${data.issueKey}`;
  function assertSameAttempt(card: {
    storeId: string;
    issuedById: string | null;
    amount: number;
    paymentReference: string | null;
  }) {
    if (
      card.storeId !== storeId ||
      card.issuedById !== admin.id ||
      card.amount !== data.amount ||
      (card.paymentReference ?? "") !== data.paymentReference
    ) {
      throw new Error("Esta tentativa de emissão já foi usada com outros dados.");
    }
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.giftCard.findUnique({ where: { issueKey } });
      if (existing) {
        assertSameAttempt(existing);
        return { token: existing.token };
      }
      const card = await tx.giftCard.create({
        data: {
          storeId,
          issueKey,
          token: randomBytes(32).toString("hex"),
          amount: data.amount,
          issuedById: admin.id,
          paymentReference: data.paymentReference || null,
          status: "ACTIVE",
          activatedAt: new Date(),
        },
      });
      await tx.auditEvent.create({
        data: {
          event: "GIFT_CARD_ISSUED_IN_STORE",
          entity: "GiftCard",
          entityId: card.id,
          actorUserId: admin.id,
          metadata: { amount: card.amount, channel: "STORE" },
        },
      });
      return { token: card.token };
    });
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error;
    const existing = await prisma.giftCard.findUnique({ where: { issueKey } });
    if (!existing) throw error;
    assertSameAttempt(existing);
    return { token: existing.token };
  }
}
