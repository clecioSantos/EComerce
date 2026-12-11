"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, getCurrentUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import { PUBLIC_STOREFRONT_STORE_ID } from "@/modules/settings/appearance";
import { getCheckoutSummary } from "@/modules/checkout/checkout.service";
import { installmentSettingsSchema, type InstallmentQuote } from "./installments";
import { getCardInstallmentQuotes } from "./installments.service";
import { checkoutGiftCard } from "@/modules/gift-cards/redemption.service";
import {
  giftCardDeduction,
  giftCardCheckoutCodeSchema,
  giftCardsPurchaseTotal,
} from "@/modules/gift-cards/rules";

export async function saveInstallmentSettingsAction(value: unknown) {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: "Acesso restrito a administradores." };
  }
  const parsed = installmentSettingsSchema.safeParse(value);
  if (!parsed.success)
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Verifique as regras de parcelamento.",
    };
  try {
    await prisma.store.update({
      where: { id: PUBLIC_STOREFRONT_STORE_ID },
      data: { installmentSettings: parsed.data },
    });
    revalidatePath("/admin/pagamentos");
    revalidatePath("/checkout");
    return { ok: true };
  } catch {
    return { ok: false, error: "Não foi possível salvar as regras de parcelamento." };
  }
}

const quoteInput = z.object({
  giftCardCode: giftCardCheckoutCodeSchema.optional().nullable(),
  bin: z
    .string()
    .regex(/^\d{6,8}$/)
    .optional(),
  savedCardId: z.string().min(1).max(100).optional(),
  couponCode: z.string().max(40).nullable(),
  shippingOptionId: z.string().min(1).max(200),
  postalCode: z.union([z.literal(""), z.string().min(8).max(9)]),
});

export async function quoteInstallmentsAction(
  value: unknown,
): Promise<{ ok: boolean; quotes: InstallmentQuote[]; error?: string }> {
  const parsed = quoteInput.safeParse(value);
  if (!parsed.success)
    return {
      ok: false,
      quotes: [],
      error: "Selecione o frete e informe o cartão para consultar as parcelas.",
    };
  try {
    const user = await getCurrentUser();
    const input = parsed.data;
    let bin = input.bin;
    if (input.savedCardId) {
      if (!user) throw new Error("Entre na sua conta para usar um cartão salvo.");
      const saved = await prisma.savedCard.findFirst({
        where: { id: input.savedCardId, userId: user.id, provider: "mercadopago" },
        select: { firstSixDigits: true },
      });
      if (!saved?.firstSixDigits)
        throw new Error("Cartão salvo indisponível. Use um novo cartão.");
      bin = saved.firstSixDigits;
    }
    if (!bin) throw new Error("Informe os primeiros dígitos do cartão.");
    const summary = await getCheckoutSummary(user?.id, {
      couponCode: input.couponCode,
      shippingOptionId: input.shippingOptionId,
      destinationPostalCode: input.postalCode,
    });
    if (!summary?.selectedShipping)
      throw new Error("Selecione uma opção de frete válida.");
    const giftCard = input.giftCardCode
      ? await checkoutGiftCard(input.giftCardCode)
      : null;
    const baseAmount = giftCard
      ? giftCardDeduction(
          summary.pricing.grandTotal,
          giftCard.amount,
          giftCardsPurchaseTotal(summary.cart.items),
        ).total
      : summary.pricing.grandTotal;
    if (baseAmount <= 0) return { ok: true, quotes: [] };
    const quotes = await getCardInstallmentQuotes(baseAmount, bin);
    return {
      ok: true,
      quotes,
      error: quotes.length
        ? undefined
        : "Nenhuma condição de parcelamento disponível para este cartão. Use outro cartão ou Pix.",
    };
  } catch {
    return {
      ok: false,
      quotes: [],
      error:
        "Não foi possível consultar as parcelas. Confira o cartão e o frete e tente novamente.",
    };
  }
}
