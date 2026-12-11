// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  cart: vi.fn(),
  existing: vi.fn(),
  create: vi.fn(),
  settings: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/dal", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/modules/cart/cart.service", () => ({ getOrCreateCart: mocks.cart }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { cartGiftCard: { findUnique: mocks.existing, create: mocks.create } },
}));
vi.mock("@/modules/settings/appearance", () => ({
  PUBLIC_STOREFRONT_STORE_ID: "legacy-store",
}));
vi.mock("@/modules/gift-cards/gift-card.service", () => ({
  getGiftCardSettings: mocks.settings,
}));
import { addGiftCardToCart } from "@/modules/gift-cards/purchase.service";
import { defaultGiftCardSettings } from "@/modules/gift-cards/rules";

const input = { amount: 10000, issueKey: "61f5ac43-a1e4-4ac6-ad84-5294dcb213da" };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue({ id: "customer" });
  mocks.cart.mockResolvedValue({ id: "cart", storeId: "legacy-store", status: "ACTIVE" });
  mocks.existing.mockResolvedValue(null);
  mocks.settings.mockResolvedValue({ ...defaultGiftCardSettings, enabled: true });
});

describe("add gift cards to the normal cart", () => {
  it("creates a cart item and does not issue a card or initiate a payment", async () => {
    await addGiftCardToCart(input);
    expect(mocks.cart).toHaveBeenCalledWith("customer");
    expect(mocks.create).toHaveBeenCalledExactlyOnceWith({
      data: { cartId: "cart", amount: 10000, requestKey: input.issueKey },
    });
  });
  it("supports the guest cart like ordinary products", async () => {
    mocks.user.mockResolvedValue(null);
    await addGiftCardToCart(input);
    expect(mocks.cart).toHaveBeenCalledWith(undefined);
    expect(mocks.create).toHaveBeenCalledOnce();
  });
  it("blocks disabled sales and invalid denominations before changing the cart", async () => {
    mocks.settings.mockResolvedValue(defaultGiftCardSettings);
    await expect(addGiftCardToCart(input)).rejects.toThrow("desativada");
    expect(mocks.cart).not.toHaveBeenCalled();
    mocks.settings.mockResolvedValue({ ...defaultGiftCardSettings, enabled: true });
    await expect(addGiftCardToCart({ ...input, amount: 12345 })).rejects.toThrow(
      "valores",
    );
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("does not duplicate a repeated submission", async () => {
    mocks.existing.mockResolvedValue({ cartId: "cart", amount: 10000 });
    await addGiftCardToCart(input);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("rejects reuse of an attempt by another cart or value", async () => {
    mocks.existing.mockResolvedValue({ cartId: "other-cart", amount: 10000 });
    await expect(addGiftCardToCart(input)).rejects.toThrow("inválida");
    mocks.existing.mockResolvedValue({ cartId: "cart", amount: 5000 });
    await expect(addGiftCardToCart(input)).rejects.toThrow("inválida");
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
