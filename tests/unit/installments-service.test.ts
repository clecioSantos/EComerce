// @vitest-environment node
import { beforeEach, describe, it, expect, vi } from "vitest";
const calls = vi.hoisted(() => ({
  store: vi.fn(),
  savedCard: vi.fn(),
  installments: vi.fn(),
  token: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    store: { findUniqueOrThrow: calls.store },
    savedCard: { findFirst: calls.savedCard },
  },
}));
vi.mock("@/lib/env", () => ({ getEnv: () => ({}) }));
vi.mock("@/modules/settings/appearance", () => ({
  PUBLIC_STOREFRONT_STORE_ID: "legacy-store",
}));
vi.mock("@/modules/payments/oauth/account.service", () => ({
  getValidMercadoPagoAccessToken: async () => "test",
}));
vi.mock("@/modules/payments/providers/mercadopago/client", () => ({
  MercadoPagoClient: class {
    getInstallments = calls.installments;
    getCardToken = calls.token;
  },
}));
import {
  getCardInstallmentQuotes,
  validateCardInstallments,
} from "@/modules/payments/installments.service";
import { defaultInstallmentSettings } from "@/modules/payments/installments";
beforeEach(() => {
  vi.resetAllMocks();
  calls.store.mockResolvedValue({ installmentSettings: null });
  calls.token.mockResolvedValue({ first_six_digits: "411111" });
  calls.installments.mockImplementation(async (amount: number) => [
    {
      payment_method_id: "visa",
      issuer: { id: 25 },
      payer_costs: [1, 2, 3, 6, 12].map((n) => ({
        installments: n,
        installment_rate: 0,
        installment_amount: Number((amount / n).toFixed(2)),
        total_amount: amount,
      })),
    },
  ]);
});
describe("validação das condições com o Mercado Pago", () => {
  it("consulta somente uma vez quando vários planos usam o mesmo valor", async () => {
    expect(
      (await getCardInstallmentQuotes(100, "411111")).map((q) => q.installments),
    ).toEqual([1, 2, 3, 6]);
    expect(calls.installments).toHaveBeenCalledTimes(1);
  });
  it("consulta o valor com acréscimo e revalida pelo BIN real do token", async () => {
    const p = structuredClone(defaultInstallmentSettings);
    p.mode = "STORE";
    p.plans[2].surchargePercent = 5;
    calls.store.mockResolvedValue({ installmentSettings: p });
    const quote = await validateCardInstallments(100, {
      token: "valid",
      installments: 3,
      expectedTotal: 105,
      expectedChargeAmount: 105,
      expectedInstallmentAmount: 35,
    });
    expect(quote.surchargeAmount).toBe(5);
    expect(calls.installments).toHaveBeenCalledWith(105, "411111");
  });
  it("rejeita tentativa de adulterar valores ou usar regras antigas", async () => {
    await expect(
      validateCardInstallments(100, {
        token: "x",
        installments: 3,
        expectedTotal: 90,
        expectedChargeAmount: 90,
        expectedInstallmentAmount: 30,
      }),
    ).rejects.toThrow("condições");
    expect(calls.installments).toHaveBeenCalledWith(100, "411111");
  });
  it("rejeita submissão sem ter consultado as parcelas", async () => {
    await expect(validateCardInstallments(100, { token: "x" })).rejects.toThrow(
      "Consulte",
    );
    expect(calls.token).not.toHaveBeenCalled();
  });
  it("rejeita parcelamento desativado", async () => {
    calls.store.mockResolvedValue({
      installmentSettings: { ...defaultInstallmentSettings, enabled: false },
    });
    await expect(
      validateCardInstallments(100, {
        token: "x",
        installments: 3,
        expectedTotal: 100,
        expectedChargeAmount: 100,
        expectedInstallmentAmount: 33.33,
      }),
    ).rejects.toThrow("condições");
    expect(calls.installments).not.toHaveBeenCalled();
  });
  it("busca BIN de cartão salvo somente para o usuário autenticado", async () => {
    calls.token.mockResolvedValue({ card_id: "provider-card" });
    calls.savedCard.mockResolvedValue({ firstSixDigits: "411111" });
    await validateCardInstallments(
      100,
      {
        token: "x",
        installments: 1,
        expectedTotal: 100,
        expectedChargeAmount: 100,
        expectedInstallmentAmount: 100,
      },
      "owner",
    );
    expect(calls.savedCard).toHaveBeenCalledWith({
      where: {
        provider: "mercadopago",
        providerCardId: "provider-card",
        userId: "owner",
      },
    });
  });
  it("falha fechada em erro da operadora ou política inválida", async () => {
    calls.installments.mockRejectedValue(new Error("provider offline"));
    await expect(getCardInstallmentQuotes(100, "411111")).rejects.toThrow("offline");
    calls.store.mockResolvedValue({ installmentSettings: { maxInstallments: 0 } });
    await expect(getCardInstallmentQuotes(100, "411111")).rejects.toThrow();
  });
});
