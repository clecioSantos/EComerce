import { describe, it, expect } from "vitest";
import {
  allocateCents,
  paymentBreakdown,
  weightedCost,
  money,
} from "@/modules/operations/money";
describe("valores de caixa e custo", () => {
  it("distribui todos os centavos sem criar frete", () => {
    for (const total of [0.01, 0.02, 1, 999.99]) {
      const shares = allocateCents(total, [1, 1, 1, 7]);
      expect(Math.round(shares.reduce((s, n) => s + n, 0) * 100)).toBe(
        Math.round(total * 100),
      );
    }
    expect(allocateCents(0.02, [1, 1, 1])).toEqual([0.01, 0, 0.01]);
  });
  it("mantém custo desconhecido e inclui estoque reservado no custo físico", () => {
    expect(weightedCost(null, 3, 2, 20)).toBeNull();
    expect(weightedCost(null, 0, 3, 10)).toBe(3.3333);
    expect(weightedCost(10, 3, 2, 40)).toBe(14);
  });
  it("calcula troco só da parte recebida em dinheiro", () => {
    expect(
      paymentBreakdown(
        100,
        [
          { method: "CASH", amount: 30 },
          { method: "CARD", amount: 70, fee: 2 },
        ],
        50,
      ),
    ).toEqual({ change: 20 });
    expect(() => paymentBreakdown(100, [{ method: "PIX", amount: 99.99 }])).toThrow(
      "soma",
    );
    expect(() => paymentBreakdown(100, [{ method: "CASH", amount: 100 }], 99)).toThrow(
      "dinheiro",
    );
    expect(() =>
      paymentBreakdown(100, [{ method: "CARD", amount: 100, fee: 101 }]),
    ).toThrow("tarifa");
  });
  it("valida centavos e rejeita valores não finitos", () => {
    expect(money.safeParse(12.34).success).toBe(true);
    expect(money.safeParse(12.345).success).toBe(false);
    expect(money.safeParse(Infinity).success).toBe(false);
  });
});
