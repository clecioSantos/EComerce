import { describe, it, expect } from "vitest";
import {
  defaultInstallmentSettings,
  eligiblePlans,
  installmentCharge,
  installmentSettingsSchema,
  matchInstallmentQuote,
  type GatewayInstallments,
} from "@/modules/payments/installments";

const policy = () => structuredClone(defaultInstallmentSettings);
function response(count: number, total: number, rate = 0): GatewayInstallments[] {
  return [
    {
      payment_method_id: "visa",
      payment_type_id: "credit_card",
      issuer: { id: 25 },
      payer_costs: [
        {
          installments: count,
          installment_rate: rate,
          installment_amount: Number((total / count).toFixed(2)),
          total_amount: total,
        },
      ],
    },
  ];
}
describe("política e cálculos de parcelamento", () => {
  it("arredonda acréscimos em centavos, sem juros compostos", () => {
    expect(installmentCharge(199.9, 2.5)).toEqual({
      surchargeAmount: 5,
      chargeAmount: 204.9,
    });
    expect(installmentCharge(0.1, 5)).toEqual({
      surchargeAmount: 0.01,
      chargeAmount: 0.11,
    });
    expect(installmentCharge(100, 12)).toEqual({
      surchargeAmount: 12,
      chargeAmount: 112,
    });
  });
  it("limita parcelas e permite desativar opções específicas", () => {
    const p = policy();
    p.maxInstallments = 3;
    p.plans[1].enabled = false;
    expect(eligiblePlans(p).map((p) => p.installments)).toEqual([1, 3]);
    p.enabled = false;
    expect(eligiblePlans(p).map((p) => p.installments)).toEqual([1]);
  });
  it("usa valor e juros reais da operadora sem acrescentá-los ao recebimento da loja", () => {
    expect(matchInstallmentQuote(policy(), 100, 3, response(3, 112, 12))).toMatchObject({
      chargeAmount: 100,
      totalAmount: 112,
      gatewayInterestAmount: 12,
      surchargeAmount: 0,
      installmentAmount: 37.33,
      issuerId: "25",
    });
  });
  it("aplica percentual configurado uma única vez", () => {
    const p = policy();
    p.mode = "STORE";
    p.plans[2].surchargePercent = 5;
    expect(matchInstallmentQuote(p, 100, 3, response(3, 105))).toMatchObject({
      chargeAmount: 105,
      totalAmount: 105,
      surchargeAmount: 5,
      gatewayInterestAmount: 0,
    });
  });
  it("não oferece acréscimos próprios quando a operadora também cobra juros", () => {
    const p = policy();
    p.mode = "STORE";
    p.plans[2].surchargePercent = 5;
    expect(matchInstallmentQuote(p, 100, 3, response(3, 110, 5))).toBeNull();
    expect(matchInstallmentQuote(p, 100, 3, response(3, 105.01))).toBeNull();
  });
  it("limita pelo mínimo real de cada parcela, mantendo 1x para compras pequenas", () => {
    const p = policy();
    p.minInstallmentAmount = 50;
    expect(matchInstallmentQuote(p, 100, 3, response(3, 100))).toBeNull();
    expect(matchInstallmentQuote(p, 100, 2, response(2, 100))).not.toBeNull();
    expect(matchInstallmentQuote(p, 20, 1, response(1, 20))).not.toBeNull();
  });
  it("não inventa condições ausentes ou indisponíveis", () => {
    const p = policy();
    p.maxInstallments = 3;
    expect(matchInstallmentQuote(p, 100, 4, response(4, 100))).toBeNull();
    expect(matchInstallmentQuote(p, 100, 3, response(2, 100))).toBeNull();
    const debit = response(3, 100);
    debit[0].payment_type_id = "debit_card";
    expect(matchInstallmentQuote(p, 100, 3, debit)).toBeNull();
    const invalid = response(3, 100);
    invalid[0].payer_costs[0].total_amount = NaN;
    expect(matchInstallmentQuote(p, 100, 3, invalid)).toBeNull();
  });
  it("respeita limites de valor retornados pela operadora", () => {
    const r = response(2, 100);
    r[0].payer_costs[0].min_allowed_amount = 200;
    expect(matchInstallmentQuote(policy(), 100, 2, r)).toBeNull();
  });
  it("rejeita taxas negativas, NaN, opções repetidas e juros nas parcelas anunciadas sem juros", () => {
    for (const percent of [-1, NaN, 100.01]) {
      const p = policy();
      p.plans[2].surchargePercent = percent;
      expect(installmentSettingsSchema.safeParse(p).success).toBe(false);
    }
    const duplicate = policy();
    duplicate.plans[2].installments = 1;
    expect(installmentSettingsSchema.safeParse(duplicate).success).toBe(false);
    const free = policy();
    free.mode = "STORE";
    free.interestFreeInstallments = 3;
    free.plans[2].surchargePercent = 5;
    expect(installmentSettingsSchema.safeParse(free).success).toBe(false);
    const invalidMax = policy();
    invalidMax.interestFreeInstallments = 7;
    expect(installmentSettingsSchema.safeParse(invalidMax).success).toBe(false);
  });
});
