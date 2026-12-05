import Decimal from "decimal.js";
import { z } from "zod";

const money = z.number().finite().min(0).max(9999999).multipleOf(0.01);
export const installmentSettingsSchema = z
  .object({
    enabled: z.boolean(),
    mode: z.enum(["GATEWAY", "STORE"]),
    maxInstallments: z.number().int().min(1).max(24),
    minInstallmentAmount: money,
    interestFreeInstallments: z.number().int().min(1).max(24),
    plans: z
      .array(
        z.object({
          installments: z.number().int().min(1).max(24),
          enabled: z.boolean(),
          surchargePercent: z.number().finite().min(0).max(100).multipleOf(0.01),
        }),
      )
      .length(24),
  })
  .superRefine((value, ctx) => {
    if (new Set(value.plans.map((p) => p.installments)).size !== 24) {
      ctx.addIssue({
        code: "custom",
        message: "Informe cada quantidade de parcelas uma única vez.",
      });
    }
    if (value.interestFreeInstallments > value.maxInstallments) {
      ctx.addIssue({
        code: "custom",
        message: "As parcelas sem juros não podem superar o limite de parcelas.",
      });
    }
    if (
      value.plans.some(
        (p) => p.installments === 1 && (!p.enabled || p.surchargePercent !== 0),
      )
    ) {
      ctx.addIssue({
        code: "custom",
        message: "O pagamento em 1x deve estar disponível sem acréscimo da loja.",
      });
    }
    if (
      value.mode === "STORE" &&
      value.plans.some(
        (p) =>
          p.installments <= value.interestFreeInstallments && p.surchargePercent !== 0,
      )
    ) {
      ctx.addIssue({
        code: "custom",
        message: "As parcelas sem juros devem ter acréscimo zero.",
      });
    }
  });
export type InstallmentSettings = z.infer<typeof installmentSettingsSchema>;
export const defaultInstallmentSettings: InstallmentSettings = {
  enabled: true,
  mode: "GATEWAY",
  maxInstallments: 6,
  minInstallmentAmount: 0,
  interestFreeInstallments: 1,
  plans: Array.from({ length: 24 }, (_, i) => ({
    installments: i + 1,
    enabled: true,
    surchargePercent: 0,
  })),
};

export interface InstallmentQuote {
  installments: number;
  baseAmount: number;
  surchargePercent: number;
  surchargeAmount: number;
  chargeAmount: number;
  totalAmount: number;
  installmentAmount: number;
  gatewayInterestAmount: number;
  paymentMethodId: string;
  issuerId?: string;
}
export interface GatewayInstallments {
  payment_method_id: string;
  payment_type_id?: string;
  issuer?: { id?: number | string };
  payer_costs: Array<{
    installments: number;
    installment_rate: number;
    installment_amount: number;
    total_amount: number;
    min_allowed_amount?: number;
    max_allowed_amount?: number;
  }>;
}
export function moneyCents(value: number): number {
  return new Decimal(value).mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}
export function installmentCharge(base: number, percent: number) {
  const surcharge = new Decimal(base)
    .mul(percent)
    .div(100)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return {
    surchargeAmount: surcharge.toNumber(),
    chargeAmount: new Decimal(base).plus(surcharge).toDecimalPlaces(2).toNumber(),
  };
}
export function eligiblePlans(settings: InstallmentSettings) {
  return settings.plans.filter(
    (p) =>
      p.enabled && p.installments <= (settings.enabled ? settings.maxInstallments : 1),
  );
}

/** Only uses plans actually returned for this card and this transaction amount. */
export function matchInstallmentQuote(
  settings: InstallmentSettings,
  baseAmount: number,
  count: number,
  response: GatewayInstallments[],
): InstallmentQuote | null {
  const plan = eligiblePlans(settings).find((p) => p.installments === count);
  if (!plan || !Number.isFinite(baseAmount) || baseAmount <= 0) return null;
  const percent =
    settings.mode === "STORE" && count > settings.interestFreeInstallments
      ? plan.surchargePercent
      : 0;
  const { surchargeAmount, chargeAmount } = installmentCharge(baseAmount, percent);
  for (const method of response) {
    if (
      !method.payment_method_id ||
      (method.payment_type_id && method.payment_type_id !== "credit_card")
    )
      continue;
    const cost = method.payer_costs?.find((p) => p.installments === count);
    if (
      !cost ||
      !Number.isFinite(cost.total_amount) ||
      !Number.isFinite(cost.installment_amount) ||
      !Number.isFinite(cost.installment_rate) ||
      cost.total_amount < chargeAmount ||
      cost.installment_amount <= 0
    )
      continue;
    if (
      (cost.min_allowed_amount != null && chargeAmount < cost.min_allowed_amount) ||
      (cost.max_allowed_amount != null &&
        cost.max_allowed_amount > 0 &&
        chargeAmount > cost.max_allowed_amount)
    )
      continue;
    // The store controls the customer's final price only when MP adds no buyer interest.
    if (
      settings.mode === "STORE" &&
      (cost.installment_rate !== 0 ||
        moneyCents(cost.total_amount) !== moneyCents(chargeAmount))
    )
      continue;
    // Minimum applies to split payments; a small purchase can still be paid in 1x.
    if (
      count > 1 &&
      moneyCents(cost.installment_amount) < moneyCents(settings.minInstallmentAmount)
    )
      continue;
    return {
      installments: count,
      baseAmount,
      surchargePercent: percent,
      surchargeAmount,
      chargeAmount,
      totalAmount: cost.total_amount,
      installmentAmount: cost.installment_amount,
      gatewayInterestAmount: new Decimal(cost.total_amount)
        .minus(chargeAmount)
        .toDecimalPlaces(2)
        .toNumber(),
      paymentMethodId: method.payment_method_id,
      issuerId: method.issuer?.id == null ? undefined : String(method.issuer.id),
    };
  }
  return null;
}

export function installmentLabel(quote: InstallmentQuote) {
  const format = (n: number) =>
    n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return `${quote.installments}x de ${format(quote.installmentAmount)} ${moneyCents(quote.totalAmount) === moneyCents(quote.baseAmount) ? "sem juros" : `· total ${format(quote.totalAmount)}`}`;
}
