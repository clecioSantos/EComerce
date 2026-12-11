// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@/generated/prisma/client";

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  update: vi.fn(),
  find: vi.fn(),
  audit: vi.fn(),
  transaction: vi.fn(),
  limit: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/modules/gift-cards/lookup-limit", () => ({
  assertGiftCardCodeLookupAllowed: mocks.limit,
}));
vi.mock("@/lib/auth/dal", () => ({ requireAdmin: mocks.admin }));
vi.mock("@/modules/settings/appearance", () => ({
  PUBLIC_STOREFRONT_STORE_ID: "legacy-store",
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { giftCard: { findFirst: mocks.find }, $transaction: mocks.transaction },
}));
import { redeemGiftCard } from "@/modules/gift-cards/gift-card.service";
import {
  checkoutGiftCard,
  consumeGiftCard,
  reserveGiftCard,
  releaseGiftCard,
} from "@/modules/gift-cards/redemption.service";

const token = "b".repeat(64);
const tx = {
  giftCard: { updateMany: mocks.update, findUniqueOrThrow: mocks.find },
  auditEvent: { create: mocks.audit },
} as unknown as Prisma.TransactionClient;
beforeEach(() => {
  vi.resetAllMocks();
  mocks.admin.mockResolvedValue({ id: "admin" });
  mocks.transaction.mockImplementation((callback) => callback(tx));
  mocks.update.mockResolvedValue({ count: 1 });
  mocks.find.mockResolvedValue({ id: "card", amount: 10000 });
});

describe("gift card redemption authorization and atomicity", () => {
  it("looks up a normalized ten-character code and returns the original token", async () => {
    mocks.find.mockResolvedValue({
      id: "card",
      token,
      code: "ABCD2345EF",
      status: "ACTIVE",
      amount: 10000,
    });
    await expect(checkoutGiftCard("abcd2-345ef")).resolves.toMatchObject({
      token,
      code: "ABCD2345EF",
    });
    expect(mocks.find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { storeId: "legacy-store", code: "ABCD2345EF" } }),
    );
    expect(mocks.limit).toHaveBeenCalledOnce();
  });
  it("limits short-code probing before querying the database", async () => {
    mocks.limit.mockRejectedValue(new Error("Muitas tentativas"));
    await expect(checkoutGiftCard("ABCD2345EF")).rejects.toThrow("Muitas tentativas");
    expect(mocks.find).not.toHaveBeenCalled();
  });
  it("blocks non-admin physical redemption before any write", async () => {
    mocks.admin.mockRejectedValue(new Error("FORBIDDEN"));
    await expect(redeemGiftCard(token)).rejects.toThrow("FORBIDDEN");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("requires ACTIVE, unreserved and paid state and records the physical actor", async () => {
    await redeemGiftCard(token);
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          token,
          status: "ACTIVE",
          redemptionOrderId: null,
          usedAt: null,
        }),
        data: expect.objectContaining({
          status: "USED",
          usedById: "admin",
          usedChannel: "STORE",
        }),
      }),
    );
    expect(mocks.audit).toHaveBeenCalledOnce();
  });
  it("does not emit a redemption event when the conditional update loses a race", async () => {
    mocks.update.mockResolvedValue({ count: 0 });
    await expect(redeemGiftCard(token)).rejects.toThrow("já foi utilizado");
    expect(mocks.audit).not.toHaveBeenCalled();
    await expect(reserveGiftCard(tx, token, "order")).rejects.toThrow(
      "não está mais disponível",
    );
    await expect(consumeGiftCard(tx, "order", "customer")).rejects.toThrow(
      "não está válido",
    );
  });
  it("consumes only a reserved card with valid online or in-store issuance", async () => {
    await consumeGiftCard(tx, "order", "customer");
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          redemptionOrderId: "order",
          status: "RESERVED",
          usedAt: null,
          OR: [
            { orderId: null },
            { order: expect.objectContaining({ paymentStatus: "PAID" }) },
          ],
        }),
        data: expect.objectContaining({
          status: "USED",
          usedById: "customer",
          usedChannel: "ONLINE",
        }),
      }),
    );
  });
  it("allows a manually issued card without purchase order to be reserved online", async () => {
    await reserveGiftCard(tx, token, "redemption-order");
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          token,
          status: "ACTIVE",
          usedAt: null,
          redemptionOrderId: null,
          OR: [
            { orderId: null },
            { order: expect.objectContaining({ paymentStatus: "PAID" }) },
          ],
        }),
        data: { status: "RESERVED", redemptionOrderId: "redemption-order" },
      }),
    );
  });
  it("releases a pending reservation without reactivating a spent card", async () => {
    await releaseGiftCard(tx, "order");
    expect(mocks.update).toHaveBeenCalledWith({
      where: {
        storeId: "legacy-store",
        redemptionOrderId: "order",
        status: "RESERVED",
        usedAt: null,
      },
      data: { status: "ACTIVE", redemptionOrderId: null },
    });
  });
  it("rejects used and reserved cards except an idempotent repeat of their own checkout", async () => {
    for (const status of ["USED", "RESERVED"]) {
      mocks.find.mockResolvedValue({
        status,
        redemptionOrder: { idempotencyKey: "same" },
      });
      await expect(checkoutGiftCard(token)).rejects.toThrow();
      await expect(checkoutGiftCard(token, "different")).rejects.toThrow();
      await expect(checkoutGiftCard(token, "same")).resolves.toMatchObject({ status });
    }
  });
});
