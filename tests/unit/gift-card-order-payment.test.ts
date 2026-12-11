// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
const mocks = vi.hoisted(() => ({
  close: vi.fn(),
  consume: vi.fn(),
  reservations: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/logger", () => ({ logEvent: vi.fn(), logger: {} }));
vi.mock("@/lib/request-context", () => ({ getRequestId: async () => "request" }));
vi.mock("@/modules/cart/cart.service", () => ({ closeCart: mocks.close }));
vi.mock("@/modules/conditional/settlement", () => ({ settleConditionalOrder: vi.fn() }));
vi.mock("@/modules/operations/contacts.service", () => ({ contactForSale: vi.fn() }));
vi.mock("@/modules/operations/assisted-sales.service", () => ({
  transferAssistedReservation: vi.fn(),
}));
vi.mock("@/modules/inventory/inventory.service", () => ({
  consumeStock: mocks.consume,
  reserveStock: vi.fn(),
  releaseStock: vi.fn(),
  restockStock: vi.fn(),
}));
vi.mock("@/modules/inventory/reservation.service", () => ({
  listActiveReservationsForOrder: mocks.reservations,
  createReservation: vi.fn(),
  markReservationConsumed: vi.fn(),
  markReservationReleased: vi.fn(),
}));
vi.mock("@/modules/promotions/promotion.service", () => ({ consumeCoupon: vi.fn() }));
vi.mock("@/modules/settings/appearance", () => ({
  PUBLIC_STOREFRONT_STORE_ID: "legacy-store",
}));
import { consumeOrderReservations } from "@/modules/orders/order.service";

const findOrder = vi.fn(),
  updateOrder = vi.fn(),
  updateCards = vi.fn(),
  query = vi.fn();
const tx = {
  $queryRaw: query,
  order: { findUnique: findOrder, update: updateOrder },
  giftCard: { updateMany: updateCards },
} as unknown as Prisma.TransactionClient;
beforeEach(() => {
  vi.resetAllMocks();
  mocks.reservations.mockResolvedValue([]);
});

describe("payment confirmation for digital gift cards", () => {
  it("activates purchased cards and closes the ordinary cart without moving stock", async () => {
    findOrder.mockResolvedValue({
      id: "order",
      userId: "buyer",
      cartId: "cart",
      status: "PENDING",
      metadata: { hasGiftCards: true },
      items: [
        {
          variantId: null,
          quantity: 2,
          metadata: { kind: "gift_card", amountCents: 10000 },
        },
      ],
    });
    await consumeOrderReservations(tx, "order");
    expect(updateCards).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { orderId: "order", status: "PENDING" },
        data: expect.objectContaining({ status: "ACTIVE" }),
      }),
    );
    expect(mocks.close).toHaveBeenCalledExactlyOnceWith(tx, "cart");
    expect(mocks.consume).not.toHaveBeenCalled();
  });
  it("does not issue or activate cards again on duplicate payment confirmation", async () => {
    findOrder.mockResolvedValue({
      id: "order",
      status: "PAID",
      metadata: { hasGiftCards: true },
    });
    await consumeOrderReservations(tx, "order");
    expect(updateCards).not.toHaveBeenCalled();
    expect(mocks.close).not.toHaveBeenCalled();
  });
  it("does not activate cards if physical stock in a mixed order is no longer reserved", async () => {
    findOrder.mockResolvedValue({
      id: "order",
      cartId: "cart",
      status: "PENDING",
      metadata: { hasGiftCards: true },
      items: [
        { variantId: "physical", quantity: 1 },
        { variantId: null, quantity: 1, metadata: { kind: "gift_card" } },
      ],
    });
    await expect(consumeOrderReservations(tx, "order")).rejects.toThrow(
      "reserva de estoque",
    );
    expect(updateCards).not.toHaveBeenCalled();
    expect(mocks.close).not.toHaveBeenCalled();
  });
});
