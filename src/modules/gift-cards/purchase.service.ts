import "server-only";

import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/auth/dal";
import { getOrCreateCart } from "@/modules/cart/cart.service";
import { PUBLIC_STOREFRONT_STORE_ID as storeId } from "@/modules/settings/appearance";
import { isUniqueConstraintError } from "@/lib/db/errors";
import { getGiftCardSettings } from "./gift-card.service";
import { purchaseGiftCardSchema, validateGiftCardAmount } from "./rules";

export async function addGiftCardToCart(input: unknown) {
  const data = purchaseGiftCardSchema.parse(input);
  validateGiftCardAmount(data.amount, await getGiftCardSettings());
  const user = await getCurrentUser();
  const cart = await getOrCreateCart(user?.id);
  if (cart.storeId !== storeId || cart.status !== "ACTIVE")
    throw new Error("Carrinho indisponível.");
  const existing = await prisma.cartGiftCard.findUnique({
    where: { requestKey: data.issueKey },
  });
  if (existing) {
    if (existing.cartId !== cart.id || existing.amount !== data.amount)
      throw new Error("Tentativa inválida.");
    return;
  }
  try {
    await prisma.cartGiftCard.create({
      data: { cartId: cart.id, amount: data.amount, requestKey: data.issueKey },
    });
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error;
    const raced = await prisma.cartGiftCard.findUnique({
      where: { requestKey: data.issueKey },
    });
    if (!raced || raced.cartId !== cart.id || raced.amount !== data.amount) throw error;
  }
}
