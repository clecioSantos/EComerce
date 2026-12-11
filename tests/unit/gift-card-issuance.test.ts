// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
vi.mock("server-only", () => ({}));
vi.mock("@/modules/settings/appearance", () => ({
  PUBLIC_STOREFRONT_STORE_ID: "legacy-store",
}));
import {
  issueOrderGiftCards,
  blockOrderGiftCardsForRefund,
} from "@/modules/gift-cards/issuance.service";
import { defaultGiftCardSettings } from "@/modules/gift-cards/rules";

const settings = vi.fn(),
  create = vi.fn(),
  find = vi.fn(),
  update = vi.fn();
const tx = {
  giftCardSettings: { findUnique: settings },
  giftCard: { createMany: create, findMany: find, updateMany: update },
} as unknown as Prisma.TransactionClient;
beforeEach(() => {
  vi.resetAllMocks();
  settings.mockResolvedValue({ ...defaultGiftCardSettings, enabled: true });
});

describe("gift cards purchased as order items", () => {
  it("issues one pending, distinct card per unit and ignores physical products", async () => {
    await issueOrderGiftCards(tx, "order", "buyer", [
      { giftCardAmount: 10000, cartItemId: "gift-line", unitPrice: 100, quantity: 2 },
      { unitPrice: 75, quantity: 3 },
    ]);
    const cards = create.mock.calls[0][0].data;
    expect(cards).toHaveLength(2);
    expect(new Set(cards.map((card: { token: string }) => card.token)).size).toBe(2);
    expect(cards).toEqual([
      expect.objectContaining({
        orderId: "order",
        buyerId: "buyer",
        amount: 10000,
        status: "PENDING",
        issueKey: "order:gift-line:0",
      }),
      expect.objectContaining({ issueKey: "order:gift-line:1" }),
    ]);
    expect(
      cards.every((card: { token: string }) => /^[a-f0-9]{64}$/.test(card.token)),
    ).toBe(true);
  });
  it("rechecks enabled settings during order creation, including old cart items", async () => {
    settings.mockResolvedValue(defaultGiftCardSettings);
    await expect(
      issueOrderGiftCards(tx, "order", null, [
        { giftCardAmount: 10000, cartItemId: "gift-line", unitPrice: 100, quantity: 1 },
      ]),
    ).rejects.toThrow("desativada");
    expect(create).not.toHaveBeenCalled();
  });
  it("rejects tampered prices and excessive quantities without issuing anything", async () => {
    await expect(
      issueOrderGiftCards(tx, "order", null, [
        { giftCardAmount: 10000, cartItemId: "gift-line", unitPrice: 1, quantity: 1 },
      ]),
    ).rejects.toThrow("inválido");
    await expect(
      issueOrderGiftCards(tx, "order", null, [
        { giftCardAmount: 10000, cartItemId: "a", unitPrice: 100, quantity: 50 },
        { giftCardAmount: 10000, cartItemId: "b", unitPrice: 100, quantity: 50 },
      ]),
    ).rejects.toThrow("99 cartões");
    expect(create).not.toHaveBeenCalled();
  });
  it("blocks refunds when any card in a mixed order was spent or reserved", async () => {
    for (const status of ["USED", "RESERVED"]) {
      find.mockResolvedValue([{ status: "ACTIVE" }, { status }]);
      await expect(blockOrderGiftCardsForRefund(tx, "order")).rejects.toThrow(
        "utilizado ou está reservado",
      );
    }
    expect(update).not.toHaveBeenCalled();
  });
  it("revokes all unused cards together before refund and fails if a redemption wins", async () => {
    find.mockResolvedValue([{ status: "ACTIVE" }, { status: "ACTIVE" }]);
    update.mockResolvedValue({ count: 2 });
    await expect(blockOrderGiftCardsForRefund(tx, "order")).resolves.toBeUndefined();
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ orderId: "order", usedAt: null }),
        data: { status: "VOID" },
      }),
    );
    update.mockResolvedValue({ count: 1 });
    await expect(blockOrderGiftCardsForRefund(tx, "order")).rejects.toThrow("situação");
  });
});
