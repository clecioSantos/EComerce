import { describe, expect, it } from "vitest";
import {
  defaultGiftCardSettings,
  effectiveGiftCardStatus,
  giftCardDeduction,
  giftCardSettingsSchema,
  normalizeGiftCardCode,
  parseReais,
  validateGiftCardAmount,
} from "@/modules/gift-cards/rules";

describe("gift card money and configuration", () => {
  it("accepts fixed values and enforces custom limits on the server", () => {
    const settings = { ...defaultGiftCardSettings, enabled: true };
    expect(() => validateGiftCardAmount(5000, settings)).not.toThrow();
    expect(() => validateGiftCardAmount(6000, settings)).toThrow();
    const custom = { ...settings, allowCustomAmount: true };
    expect(() => validateGiftCardAmount(6000, custom)).not.toThrow();
    for (const invalid of [999, 500001, 1000.5, NaN, Infinity])
      expect(() => validateGiftCardAmount(invalid, custom)).toThrow();
    expect(() => validateGiftCardAmount(5000, defaultGiftCardSettings)).toThrow();
  });
  it("normalizes values and rejects unusable enabled configurations", () => {
    expect(
      giftCardSettingsSchema.parse({
        ...defaultGiftCardSettings,
        amounts: [10000, 5000, 10000],
      }).amounts,
    ).toEqual([5000, 10000]);
    expect(
      giftCardSettingsSchema.safeParse({
        ...defaultGiftCardSettings,
        minAmount: 10000,
        maxAmount: 5000,
      }).success,
    ).toBe(false);
    expect(
      giftCardSettingsSchema.safeParse({
        ...defaultGiftCardSettings,
        enabled: true,
        amounts: [],
      }).success,
    ).toBe(false);
  });
  it("uses integer cents and caps a single use at the order total", () => {
    expect(giftCardDeduction(153.45, 5000)).toEqual({ discount: 50, total: 103.45 });
    expect(giftCardDeduction(42.9, 10000)).toEqual({ discount: 42.9, total: 0 });
    expect(giftCardDeduction(0.3, 10)).toEqual({ discount: 0.1, total: 0.2 });
  });
  it("parses Brazilian amounts without accepting rounding or ambiguous separators", () => {
    expect(parseReais(" 150,99 ")).toBe(15099);
    expect(parseReais("150.50")).toBe(15050);
    for (const invalid of ["1.000,50", "1,999", "-10", "1e5", ""])
      expect(parseReais(invalid)).toBeNaN();
  });
});

describe("gift card validity", () => {
  it("invalidates cards after purchase refund or cancellation", () => {
    for (const status of ["REFUNDED", "CANCELED", "EXPIRED"])
      expect(
        effectiveGiftCardStatus({
          status: "ACTIVE",
          order: { status, paymentStatus: "PAID" },
        }),
      ).toBe("VOID");
    expect(
      effectiveGiftCardStatus({
        status: "ACTIVE",
        order: { status: "PAID", paymentStatus: "REFUNDED" },
      }),
    ).toBe("VOID");
    expect(
      effectiveGiftCardStatus({
        status: "ACTIVE",
        order: { status: "PENDING", paymentStatus: "PENDING" },
      }),
    ).toBe("PENDING");
    expect(effectiveGiftCardStatus({ status: "USED" })).toBe("USED");
    expect(
      effectiveGiftCardStatus({
        status: "RESERVED",
        order: { status: "PAID", paymentStatus: "PAID" },
      }),
    ).toBe("RESERVED");
  });
  it("extracts only complete secret codes or gift card links", () => {
    const code = "a".repeat(64);
    expect(normalizeGiftCardCode(code)).toBe(code);
    expect(normalizeGiftCardCode(`https://loja.example/cartao-presente/${code}`)).toBe(
      code,
    );
    expect(normalizeGiftCardCode(`https://loja.example/admin/${code}`)).toBe("");
    expect(normalizeGiftCardCode("a".repeat(12))).toBe("");
  });
  it("accepts short codes without requiring uppercase or exact separator formatting", () => {
    expect(normalizeGiftCardCode("ABCD2345EF")).toBe("ABCD2345EF");
    expect(normalizeGiftCardCode(" abcd2-345ef ")).toBe("ABCD2345EF");
    expect(normalizeGiftCardCode("abcd2 345ef")).toBe("ABCD2345EF");
    for (const invalid of ["ABCD2345E", "ABCD2345EFG", "ABCD01IOEF"])
      expect(normalizeGiftCardCode(invalid)).toBe("");
  });
});
