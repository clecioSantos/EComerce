import "server-only";
import { prisma } from "@/lib/db/prisma";
import { getEnv } from "@/lib/env";
import { PUBLIC_STOREFRONT_STORE_ID } from "@/modules/settings/appearance";
import { getValidMercadoPagoAccessToken } from "./oauth/account.service";
import { MercadoPagoClient } from "./providers/mercadopago/client";
import {
  defaultInstallmentSettings,
  eligiblePlans,
  installmentCharge,
  installmentSettingsSchema,
  matchInstallmentQuote,
  moneyCents,
  type GatewayInstallments,
  type InstallmentQuote,
} from "./installments";

export async function getInstallmentSettings() {
  const row = await prisma.store.findUniqueOrThrow({
    where: { id: PUBLIC_STOREFRONT_STORE_ID },
    select: { installmentSettings: true },
  });
  // Defaults only for an unconfigured store; malformed saved policy must fail closed.
  return installmentSettingsSchema.parse(
    row.installmentSettings ?? defaultInstallmentSettings,
  );
}

async function createClient() {
  const env = getEnv();
  return new MercadoPagoClient({
    accessToken: await getValidMercadoPagoAccessToken(),
    apiUrl: env.MERCADOPAGO_API_URL,
    timeoutMs: env.MERCADOPAGO_TIMEOUT_MS,
  });
}

export async function getCardInstallmentQuotes(
  baseAmount: number,
  bin: string,
  count?: number,
): Promise<InstallmentQuote[]> {
  if (!/^\d{6,8}$/.test(bin))
    throw new Error("Informe os primeiros dígitos do cartão para consultar as parcelas.");
  const settings = await getInstallmentSettings();
  const client = await createClient();
  const plans = eligiblePlans(settings).filter(
    (p) => count == null || p.installments === count,
  );
  const results: InstallmentQuote[] = [];
  const amounts = new Map<number, Promise<GatewayInstallments[]>>();
  // Deduplicate equal transaction amounts and bound concurrency to four provider requests.
  async function quotePlan(plan: (typeof plans)[number]) {
    const percent =
      settings.mode === "STORE" && plan.installments > settings.interestFreeInstallments
        ? plan.surchargePercent
        : 0;
    const { chargeAmount } = installmentCharge(baseAmount, percent);
    let response = amounts.get(chargeAmount);
    if (!response) {
      response = client.getInstallments(chargeAmount, bin);
      amounts.set(chargeAmount, response);
    }
    const quote = matchInstallmentQuote(
      settings,
      baseAmount,
      plan.installments,
      await response,
    );
    if (quote) results.push(quote);
  }
  for (let index = 0; index < plans.length; index += 4) {
    await Promise.all(plans.slice(index, index + 4).map(quotePlan));
  }
  return results.sort((a, b) => a.installments - b.installments);
}

export async function validateCardInstallments(
  baseAmount: number,
  card: {
    token: string;
    installments?: number;
    expectedTotal?: number;
    expectedChargeAmount?: number;
    expectedInstallmentAmount?: number;
  },
  userId?: string | null,
) {
  if (
    card.expectedTotal == null ||
    card.expectedChargeAmount == null ||
    card.expectedInstallmentAmount == null
  ) {
    throw new Error("Consulte e selecione as parcelas antes de finalizar.");
  }
  const client = await createClient();
  const token = await client.getCardToken(card.token);
  let bin = token.first_six_digits;
  if (!bin && token.card_id && userId) {
    // Saved-card tokens may omit the BIN. Resolve only a card owned by the authenticated user.
    const saved = await prisma.savedCard.findFirst({
      where: { provider: "mercadopago", providerCardId: String(token.card_id), userId },
    });
    bin = saved?.firstSixDigits ?? undefined;
  }
  if (!bin) throw new Error("Não foi possível consultar as parcelas deste cartão.");
  const quote = (
    await getCardInstallmentQuotes(baseAmount, bin, card.installments ?? 1)
  )[0];
  if (
    !quote ||
    moneyCents(quote.totalAmount) !== moneyCents(card.expectedTotal) ||
    moneyCents(quote.chargeAmount) !== moneyCents(card.expectedChargeAmount) ||
    moneyCents(quote.installmentAmount) !== moneyCents(card.expectedInstallmentAmount)
  ) {
    throw new Error(
      "As condições de parcelamento mudaram. Atualize as parcelas e tente novamente.",
    );
  }
  return quote;
}
