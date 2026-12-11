// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/modules/gift-cards/redemption.service", () => ({
  checkoutGiftCard: mocks.lookup,
}));
vi.mock("@/modules/gift-cards/gift-card.service", () => ({
  redeemGiftCard: vi.fn(),
  saveGiftCardSettings: vi.fn(),
}));
vi.mock("@/modules/gift-cards/purchase.service", () => ({ addGiftCardToCart: vi.fn() }));
vi.mock("@/modules/gift-cards/manual-issuance.service", () => ({
  issueManualGiftCard: vi.fn(),
}));
import { validateCheckoutGiftCardAction } from "@/modules/gift-cards/gift-card.actions";
import { GiftCardLookupLimitError } from "@/modules/gift-cards/lookup-limit";

beforeEach(() => vi.resetAllMocks());
it("resolves the typed code to the internal token used for checkout reservation", async () => {
  const token = "a".repeat(64);
  mocks.lookup.mockResolvedValue({ token, code: "ABCD2345EF", amount: 10000 });
  expect(await validateCheckoutGiftCardAction("abcd2-345ef")).toEqual({
    ok: true,
    token,
    code: "ABCD2345EF",
    amount: 10000,
  });
  expect(mocks.lookup).toHaveBeenCalledExactlyOnceWith("ABCD2345EF");
});
it("reports the lookup limit without exposing any card details", async () => {
  mocks.lookup.mockRejectedValue(new GiftCardLookupLimitError());
  const result = await validateCheckoutGiftCardAction("ABCD2345EF");
  expect(result).toEqual({
    ok: false,
    error: expect.stringContaining("Aguarde um minuto"),
  });
});
