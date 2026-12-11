"use server";

import { cookies } from "next/headers";
import { GIFT_CARD_SELECTION_COOKIE } from "./selection";

export async function clearGiftCardSelectionAction() {
  (await cookies()).delete(GIFT_CARD_SELECTION_COOKIE);
}
