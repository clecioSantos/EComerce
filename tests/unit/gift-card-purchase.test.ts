// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  card: vi.fn(),
  order: vi.fn(),
  create: vi.fn(),
  settings: vi.fn(),
  latest: vi.fn(),
  initiate: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/dal", () => ({ requireUser: mocks.user }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    giftCard: { findUnique: mocks.card },
    order: { findUniqueOrThrow: mocks.order, create: mocks.create },
  },
}));
vi.mock("@/modules/settings/appearance", () => ({
  PUBLIC_STOREFRONT_STORE_ID: "legacy-store",
}));
vi.mock("@/modules/gift-cards/gift-card.service", () => ({
  getGiftCardSettings: mocks.settings,
}));
vi.mock("@/modules/payments/payment.service", () => ({
  initiatePayment: mocks.initiate,
  getLatestPaymentIntent: mocks.latest,
}));
vi.mock("@/modules/orders/order.service", () => ({ confirmOrderPayment: mocks.confirm }));
import { purchaseGiftCard } from "@/modules/gift-cards/purchase.service";
import { defaultGiftCardSettings } from "@/modules/gift-cards/rules";

const input = { amount: 10000, issueKey: "61f5ac43-a1e4-4ac6-ad84-5294dcb213da" };
const card = {
  id: "card",
  orderId: "order",
  token: "a".repeat(64),
  amount: 10000,
  buyerId: "customer",
  storeId: "legacy-store",
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue({
    id: "customer",
    name: "Maria",
    email: "maria@example.com",
  });
  mocks.card.mockResolvedValue(null);
  mocks.settings.mockResolvedValue({ ...defaultGiftCardSettings, enabled: true });
  mocks.create.mockResolvedValue({ giftCard: card });
  mocks.order.mockResolvedValue({ id: "order", status: "PENDING" });
  mocks.latest.mockResolvedValue(null);
  mocks.initiate.mockResolvedValue({ intent: { status: "PENDING" } });
});

describe("gift card purchase and payment gating", () => {
  it("requires a signed-in buyer before creating a card or payment", async () => {
    mocks.user.mockRejectedValue(new Error("UNAUTHENTICATED"));
    await expect(purchaseGiftCard(input)).rejects.toThrow("UNAUTHENTICATED");
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.initiate).not.toHaveBeenCalled();
  });
  it("enforces allowed denominations before writing the order", async () => {
    await expect(purchaseGiftCard({ ...input, amount: 12345 })).rejects.toThrow(
      "valores",
    );
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.initiate).not.toHaveBeenCalled();
  });
  it("keeps a pending PIX inactive and charges server-calculated reais", async () => {
    await expect(purchaseGiftCard(input)).resolves.toEqual({ token: card.token });
    expect(mocks.initiate).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: "order",
        amount: 100,
        method: "PIX",
        idempotencyKey: "gift-card:card",
      }),
    );
    expect(mocks.confirm).not.toHaveBeenCalled();
    const data = mocks.create.mock.calls[0][0].data;
    expect(data.giftCard.create.token).toMatch(/^[a-f0-9]{64}$/);
    expect(data.giftCard.create.status).toBeUndefined(); // Database default is PENDING.
    expect(data.items.create.variantId).toBeUndefined();
  });
  it("activates only after the provider reports PAID", async () => {
    mocks.initiate.mockResolvedValue({ intent: { status: "PAID" } });
    await purchaseGiftCard(input);
    expect(mocks.confirm).toHaveBeenCalledExactlyOnceWith("order");
  });
  it("recovers the same attempt without creating a second order or charge", async () => {
    mocks.card.mockResolvedValue(card);
    mocks.latest.mockResolvedValue({ intent: { status: "PENDING" } });
    await purchaseGiftCard(input);
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.initiate).not.toHaveBeenCalled();
  });
  it("rejects reuse of an issue key by another buyer or with another value", async () => {
    mocks.card.mockResolvedValue({ ...card, buyerId: "someone-else" });
    await expect(purchaseGiftCard(input)).rejects.toThrow("inválida");
    mocks.card.mockResolvedValue({ ...card, amount: 5000 });
    await expect(purchaseGiftCard(input)).rejects.toThrow("inválida");
    expect(mocks.initiate).not.toHaveBeenCalled();
  });
});
