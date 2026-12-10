"use server";

import { revalidatePath } from "next/cache";
import { redeemGiftCard, saveGiftCardSettings } from "./gift-card.service";
import { purchaseGiftCard } from "./purchase.service";
import { checkoutGiftCard } from "./redemption.service";
import { normalizeGiftCardCode } from "./rules";

export async function validateCheckoutGiftCardAction(value: string) {
  try {
    const token = normalizeGiftCardCode(value);
    const card = await checkoutGiftCard(token);
    return { ok: true, token, amount: card.amount };
  } catch {
    return {
      ok: false,
      error: "Cartão inválido, já utilizado ou reservado em outra compra.",
    };
  }
}

export async function purchaseGiftCardAction(input: unknown) {
  try {
    const result = await purchaseGiftCard(input);
    revalidatePath("/conta/pedidos");
    return { ok: true, token: result.token };
  } catch {
    return {
      ok: false,
      error:
        "Não foi possível iniciar o pagamento. Confira o valor e tente novamente; a mesma tentativa será recuperada sem duplicar a cobrança.",
    };
  }
}

export async function saveGiftCardSettingsAction(input: unknown) {
  try {
    await saveGiftCardSettings(input);
    revalidatePath("/admin/cartoes-presente");
    revalidatePath("/cartoes-presente");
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
