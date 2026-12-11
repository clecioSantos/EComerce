import "server-only";

import { cookies } from "next/headers";
import { checkoutGiftCard } from "./redemption.service";

export const GIFT_CARD_SELECTION_COOKIE = "selected-gift-card";

export async function getSelectedGiftCard(code?: string) {
  const value = code ?? (await cookies()).get(GIFT_CARD_SELECTION_COOKIE)?.value;
  if (!value) return null;
  try {
    const card = await checkoutGiftCard(value);
    return { token: card.token, code: card.code, amount: card.amount };
  } catch {
    // The saved selection never bypasses current availability checks.
    return null;
  }
}
