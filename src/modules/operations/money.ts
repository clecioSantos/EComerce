import Decimal from "decimal.js";
import { z } from "zod";

export const money = z.number().finite().min(0).max(99999999.99).multipleOf(0.01);
export const signedMoney = z
  .number()
  .finite()
  .min(-99999999.99)
  .max(99999999.99)
  .multipleOf(0.01);
export const methods = ["CASH", "PIX", "CARD", "OTHER"] as const;
export type MoneyMethod = (typeof methods)[number];
export const methodLabels: Record<MoneyMethod, string> = {
  CASH: "Dinheiro",
  PIX: "Pix",
  CARD: "Cartão",
  OTHER: "Outro / não informado",
};
export function cents(value: Decimal.Value) {
  return new Decimal(value).mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}
export function amount(value: Decimal.Value) {
  return new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}
export function paymentBreakdown(
  total: number,
  lines: { method: MoneyMethod; amount: number; fee?: number }[],
  tendered?: number,
) {
  if (new Set(lines.map((l) => l.method)).size !== lines.length || lines.length === 0)
    throw new Error("Informe cada forma de pagamento uma única vez.");
  if (
    lines.some(
      (l) =>
        cents(l.amount) <= 0 ||
        cents(l.fee ?? 0) < 0 ||
        cents(l.fee ?? 0) > cents(l.amount),
    )
  )
    throw new Error("Pagamento ou tarifa inválida.");
  if (lines.reduce((sum, l) => sum + cents(l.amount), 0) !== cents(total))
    throw new Error("A soma dos pagamentos deve ser igual ao total da venda.");
  const cash = lines.find((l) => l.method === "CASH")?.amount ?? 0;
  if (cash > 0 && (tendered == null || cents(tendered) < cents(cash)))
    throw new Error("Informe o dinheiro recebido para calcular o troco.");
  return { change: cash > 0 ? (cents(tendered!) - cents(cash)) / 100 : 0 };
}

/** Allocation by weight preserves every cent of receipt freight. */
export function allocateCents(total: number, weights: number[]) {
  const sum = weights.reduce((a, b) => new Decimal(a).plus(b).toNumber(), 0);
  if (!weights.length || sum <= 0)
    throw new Error("Informe quantidades positivas para distribuir o frete.");
  let used = 0,
    cumulative = new Decimal(0);
  return weights.map((w) => {
    cumulative = cumulative.plus(w);
    const next = new Decimal(cents(total))
      .mul(cumulative)
      .div(sum)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      .toNumber();
    const share = next - used;
    used = next;
    return share / 100;
  });
}
export function weightedCost(
  oldCost: number | null,
  onHand: number,
  received: number,
  totalCost: number,
) {
  if (!Number.isSafeInteger(received) || received <= 0)
    throw new Error("Quantidade recebida inválida.");
  const existing = Math.max(0, onHand);
  // Unknown legacy units must stay distinguishable from known zero-cost stock.
  if (existing > 0 && oldCost == null) return null;
  return new Decimal(oldCost ?? 0)
    .mul(existing)
    .plus(totalCost)
    .div(existing + received)
    .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
    .toNumber();
}
