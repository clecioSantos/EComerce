// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckoutOrderInput } from "@/modules/orders/schemas";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  confirm: vi.fn(),
  cancel: vi.fn(),
  initiate: vi.fn(),
  gift: vi.fn(),
  existingOrder: vi.fn(),
  existingPayment: vi.fn(),
  env: vi.fn(),
  installment: vi.fn(),
  rawCart: vi.fn(),
  mapCart: vi.fn(),
  shipping: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ getEnv: mocks.env }));
vi.mock("@/modules/payments/installments.service", () => ({
  validateCardInstallments: mocks.installment,
}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    order: { findUnique: mocks.existingOrder },
    payment: { findFirst: mocks.existingPayment },
  },
}));
vi.mock("@/modules/orders/order.service", () => ({
  createOrder: mocks.create,
  confirmOrderPayment: mocks.confirm,
  cancelOrder: mocks.cancel,
}));
vi.mock("@/modules/payments/payment.service", () => ({
  initiatePayment: mocks.initiate,
  getLatestPaymentIntent: vi.fn(),
}));
vi.mock("@/modules/gift-cards/redemption.service", () => ({
  checkoutGiftCard: mocks.gift,
}));
vi.mock("@/modules/promotions/promotion.service", () => ({
  getActivePromotionRules: async () => [],
  toCouponRule: vi.fn(),
  validateCouponForCart: vi.fn(),
}));
vi.mock("@/modules/shipping/quote.service", () => ({
  buildResolvedShippingItems: async () => [],
  quoteShippingForItems: mocks.shipping,
}));
vi.mock("@/modules/cart/cart.service", () => ({
  getActiveCart: mocks.rawCart,
  mapCart: mocks.mapCart,
}));
const physicalRaw = {
  id: "cart",
  items: [
    {
      id: "line",
      productId: "product",
      quantity: 1,
      variant: { price: 100 },
      product: { basePrice: 100, categoryId: null },
    },
  ],
};
const physicalCart = {
  currency: "BRL",
  subtotal: 100,
  items: [
    {
      id: "line",
      productId: "product",
      variantId: "variant",
      productName: "Produto",
      sku: "SKU",
      unitPrice: 100,
      quantity: 1,
      attributes: [],
      image: null,
    },
  ],
};
import { placeOrder } from "@/modules/checkout/checkout.service";

const token = "d".repeat(64);
const input: CheckoutOrderInput = {
  customer: { name: "Maria", email: "maria@example.com" },
  shippingAddress: {
    recipient: "Maria",
    line1: "Rua A, 10",
    city: "São Paulo",
    state: "SP",
    postalCode: "01001000",
    country: "BR",
  },
  shippingOptionId: "fixed",
  paymentMethod: "PIX",
  giftCardCode: token,
  idempotencyKey: "checkout-attempt",
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.env.mockReturnValue({ PAYMENT_PROVIDER: "mock" });
  mocks.rawCart.mockResolvedValue(physicalRaw);
  mocks.mapCart.mockReturnValue(physicalCart);
  mocks.shipping.mockResolvedValue([
    { id: "fixed", provider: "fixed", label: "Entrega", price: 10 },
  ]);
  mocks.existingOrder.mockResolvedValue(null);
  mocks.cancel.mockResolvedValue({ id: "order", status: "CANCELED" });
  mocks.existingPayment.mockResolvedValue(null);
  mocks.gift.mockResolvedValue({ token, amount: 5000 });
  mocks.create.mockImplementation(async (data) => ({
    id: "order",
    number: "ORDER",
    grandTotal: data.totals.grandTotal,
  }));
  mocks.initiate.mockImplementation(async (data) => ({
    payment: { id: "payment" },
    intent: {
      providerPaymentId: "provider-payment",
      status: "PENDING",
      method: "PIX",
      amount: data.amount,
    },
  }));
});

describe("checkout gift card settlement", () => {
  it("charges digital cards through the normal checkout without address or shipping", async () => {
    const gift = {
      id: "gift-line",
      productId: "",
      variantId: "",
      productName: "Cartão de presente",
      sku: "GIFT-CARD",
      quantity: 2,
      unitPrice: 150,
      giftCardAmount: 15000,
      attributes: [],
      image: null,
    };
    mocks.rawCart.mockResolvedValue({
      id: "cart",
      items: [],
      giftCardItems: [{ id: "gift-line", amount: 15000, quantity: 2 }],
    });
    mocks.mapCart.mockReturnValue({ currency: "BRL", subtotal: 300, items: [gift] });
    await placeOrder(null, {
      ...input,
      giftCardCode: null,
      shippingAddress: null,
      shippingOptionId: "digital",
    });
    expect(mocks.shipping).not.toHaveBeenCalled();
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        totals: expect.objectContaining({ grandTotal: 300, shippingTotal: 0 }),
        lines: [
          expect.objectContaining({
            giftCardAmount: 15000,
            quantity: 2,
            cartItemId: "gift-line",
          }),
        ],
      }),
    );
    expect(mocks.initiate).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 300, method: "PIX" }),
    );
    expect(mocks.confirm).not.toHaveBeenCalled();
  });
  it("includes gifts at face value in mixed carts and does not spend an old gift on new ones", async () => {
    mocks.mapCart.mockReturnValue({
      ...physicalCart,
      subtotal: 200,
      items: [
        ...physicalCart.items,
        {
          id: "gift-line",
          productId: "",
          variantId: "",
          productName: "Cartão de presente",
          sku: "GIFT-CARD",
          giftCardAmount: 10000,
          unitPrice: 100,
          quantity: 1,
          attributes: [],
          image: null,
        },
      ],
    });
    mocks.gift.mockResolvedValue({ token, amount: 30000 });
    await placeOrder(null, input);
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        totals: expect.objectContaining({
          subtotal: 200,
          grandTotal: 100,
          shippingTotal: 10,
        }),
        giftCard: { token, discount: 110 },
      }),
    );
    expect(mocks.initiate).toHaveBeenCalledWith(expect.objectContaining({ amount: 100 }));
  });
  it("still requires an address when the cart contains physical products", async () => {
    await expect(placeOrder(null, { ...input, shippingAddress: null })).rejects.toThrow(
      "endereço",
    );
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("validates installments on the remaining amount after gift card deduction", async () => {
    mocks.env.mockReturnValue({ PAYMENT_PROVIDER: "mercadopago" });
    mocks.installment.mockResolvedValue({
      chargeAmount: 66,
      surchargeAmount: 6,
      installments: 2,
      issuerId: "issuer",
      paymentMethodId: "visa",
    });
    const credit = {
      ...input,
      paymentMethod: "CREDIT_CARD" as const,
      card: { token: "credit-token", installments: 2 },
    };
    await placeOrder(null, credit);
    expect(mocks.installment).toHaveBeenCalledWith(60, credit.card, null);
    expect(mocks.initiate).toHaveBeenCalledWith(expect.objectContaining({ amount: 66 }));
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        totals: expect.objectContaining({ grandTotal: 66, financingTotal: 6 }),
        giftCard: { token, discount: 50 },
      }),
    );
  });
  it("skips installment validation when a gift covers a credit-card checkout in full", async () => {
    mocks.env.mockReturnValue({ PAYMENT_PROVIDER: "mercadopago" });
    mocks.gift.mockResolvedValue({ token, amount: 20000 });
    await placeOrder(null, { ...input, paymentMethod: "CREDIT_CARD" });
    expect(mocks.installment).not.toHaveBeenCalled();
    expect(mocks.initiate).not.toHaveBeenCalled();
    expect(mocks.confirm).toHaveBeenCalledExactlyOnceWith("order");
  });
  it("charges only the remainder after products and shipping, and reserves the card", async () => {
    await placeOrder(null, input);
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        totals: expect.objectContaining({
          subtotal: 100,
          shippingTotal: 10,
          grandTotal: 60,
        }),
        giftCard: { token, discount: 50 },
      }),
    );
    expect(mocks.initiate).toHaveBeenCalledWith(expect.objectContaining({ amount: 60 }));
    expect(mocks.confirm).not.toHaveBeenCalled();
  });
  it("completes a fully covered order without creating a zero-value payment", async () => {
    mocks.gift.mockResolvedValue({ token, amount: 20000 });
    const result = await placeOrder(null, input);
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        totals: expect.objectContaining({ grandTotal: 0 }),
        giftCard: { token, discount: 110 },
      }),
    );
    expect(mocks.initiate).not.toHaveBeenCalled();
    expect(mocks.confirm).toHaveBeenCalledExactlyOnceWith("order");
    expect(result).toMatchObject({ paymentStatus: "PAID", payment: null });
  });
  it("rejects an invalid gift before creating any order or charging money", async () => {
    mocks.gift.mockRejectedValue(new Error("Já utilizado"));
    await expect(placeOrder(null, input)).rejects.toThrow("Já utilizado");
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.initiate).not.toHaveBeenCalled();
  });
  it("cancels the pending order and releases its reservation on payment creation failure", async () => {
    mocks.initiate.mockRejectedValue(new Error("Provider unavailable"));
    await expect(placeOrder(null, input)).rejects.toThrow("Provider unavailable");
    expect(mocks.cancel).toHaveBeenCalledExactlyOnceWith("order");
    expect(mocks.confirm).not.toHaveBeenCalled();
  });
});
