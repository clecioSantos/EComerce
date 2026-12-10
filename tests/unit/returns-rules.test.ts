import { describe, expect, it } from "vitest";
import { returnedLineAmount } from "@/modules/returns/rules";
import { receiveReturnSchema, returnQuoteSchema } from "@/modules/returns/schemas";

describe("devoluções parciais com desconto", () => {
  it("distribui os centavos sem devolver a mais em solicitações separadas", () => {
    expect([0, 1, 2].map((previous) => returnedLineAmount(10, 3, previous, 1))).toEqual([
      3.33, 3.34, 3.33,
    ]);
    expect(returnedLineAmount(10, 3, 1, 2)).toBe(6.67);
    expect(returnedLineAmount(0, 3, 0, 3)).toBe(0);
  });
  it("rejeita quantidades inválidas e devolução acima do comprado", () => {
    for (const q of [0, -1, 1.5, NaN, 4])
      expect(() => returnedLineAmount(10, 3, 0, q)).toThrow();
    expect(() => returnedLineAmount(10, 3, 2, 2)).toThrow();
    expect(() => returnedLineAmount(-10, 3, 0, 1)).toThrow();
  });
});
const input = {
  orderId: "order",
  kind: "RETURN",
  reason: "Tamanho não serviu",
  items: [{ orderItemId: "item", quantity: 1, destination: "AVAILABLE" }],
  replacements: [],
  settlementMethod: "MANUAL",
};
it("exige peças e variantes únicas e distingue devolução de troca", () => {
  expect(returnQuoteSchema.safeParse(input).success).toBe(true);
  expect(
    returnQuoteSchema.safeParse({ ...input, items: [input.items[0], input.items[0]] })
      .success,
  ).toBe(false);
  expect(returnQuoteSchema.safeParse({ ...input, kind: "EXCHANGE" }).success).toBe(false);
  expect(
    returnQuoteSchema.safeParse({
      ...input,
      replacements: [{ variantId: "other", quantity: 1 }],
    }).success,
  ).toBe(false);
});
it("exige confirmação de recebimento e impede valores negativos ou não finitos", () => {
  const value = {
    ...input,
    idempotencyKey: "3ef2da82-c296-4a37-bf34-cc4fce6131e5",
    expectedCredit: 10,
    expectedReplacementTotal: 0,
  };
  expect(receiveReturnSchema.safeParse(value).success).toBe(false);
  expect(
    receiveReturnSchema.safeParse({ ...value, receivedConfirmed: true }).success,
  ).toBe(true);
  for (const extraRefundAmount of [-1, NaN, Infinity, 0.001])
    expect(returnQuoteSchema.safeParse({ ...input, extraRefundAmount }).success).toBe(
      false,
    );
});
