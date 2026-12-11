"use server";

import { revalidatePath } from "next/cache";
import { redeemGiftCard, saveGiftCardSettings } from "./gift-card.service";
import { addGiftCardToCart } from "./purchase.service";
import { checkoutGiftCard } from "./redemption.service";
import { normalizeGiftCardCode } from "./rules";
import { issueManualGiftCard } from "./manual-issuance.service";
import { GiftCardLookupLimitError } from "./lookup-limit";

export async function issueManualGiftCardAction(input: unknown) {
  try {
    const result = await issueManualGiftCard(input);
    revalidatePath("/admin/cartoes-presente");
    return { ok: true, token: result.token };
  } catch (error) {
    if (
      error instanceof Error &&
      ["UNAUTHENTICATED", "FORBIDDEN"].includes(error.message)
    ) {
      return { ok: false, error: "Acesso restrito a administradores." };
    }
    return {
      ok: false,
      error:
        "Não foi possível criar o cartão. Confira o valor informado e tente novamente.",
    };
  }
}

export async function validateCheckoutGiftCardAction(value: string) {
  try {
    const code = normalizeGiftCardCode(value);
    const card = await checkoutGiftCard(code);
    return { ok: true, token: card.token, code: card.code, amount: card.amount };
  } catch (error) {
    if (error instanceof GiftCardLookupLimitError)
      return { ok: false, error: error.message };
    return {
      ok: false,
      error: "Cartão inválido, já utilizado ou reservado em outra compra.",
    };
  }
}

export async function purchaseGiftCardAction(input: unknown) {
  try {
    await addGiftCardToCart(input);
    revalidatePath("/carrinho");
    revalidatePath("/checkout");
    revalidatePath("/", "layout");
    return { ok: true };
  } catch {
    return {
      ok: false,
      error:
        "Não foi possível adicionar o cartão. Confira se a venda está habilitada e se o valor é permitido.",
    };
  }
}

export async function saveGiftCardSettingsAction(input: unknown) {
  try {
    await saveGiftCardSettings(input);
    revalidatePath("/admin/cartoes-presente");
    revalidatePath("/cartoes-presente");
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error &&
        !["UNAUTHENTICATED", "FORBIDDEN"].includes(error.message)
          ? "Confira os valores e limites informados."
          : "Acesso restrito a administradores.",
    };
  }
}

export async function redeemGiftCardAction(token: string) {
  try {
    await redeemGiftCard(token);
    revalidatePath(`/cartao-presente/${token}`);
    revalidatePath("/admin/cartoes-presente");
    return { ok: true };
  } catch {
    return {
      ok: false,
      error:
        "Não foi possível resgatar. Verifique seu acesso e se o cartão continua válido e sem uso.",
    };
  }
}
