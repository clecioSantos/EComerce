// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  find: vi.fn(),
  create: vi.fn(),
  audit: vi.fn(),
  transaction: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/dal", () => ({ requireAdmin: mocks.admin }));
vi.mock("@/modules/settings/appearance", () => ({
  PUBLIC_STOREFRONT_STORE_ID: "legacy-store",
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { $transaction: mocks.transaction, giftCard: { findUnique: mocks.find } },
}));
import { issueManualGiftCard } from "@/modules/gift-cards/manual-issuance.service";

const input = {
  amount: 15000,
  issueKey: "61f5ac43-a1e4-4ac6-ad84-5294dcb213da",
  paymentReference: "Recibo 123",
};
const card = {
  id: "card",
  token: "a".repeat(64),
  storeId: "legacy-store",
  issuedById: "admin",
  amount: 15000,
  paymentReference: "Recibo 123",
};
const tx = {
  giftCard: { findUnique: mocks.find, create: mocks.create },
  auditEvent: { create: mocks.audit },
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.admin.mockResolvedValue({ id: "admin" });
  mocks.find.mockResolvedValue(null);
  mocks.create.mockResolvedValue(card);
  mocks.transaction.mockImplementation((callback) => callback(tx));
});

describe("manual in-store gift card issuance", () => {
  it("checks administrator permission before accessing or creating cards", async () => {
    mocks.admin.mockRejectedValue(new Error("FORBIDDEN"));
    await expect(issueManualGiftCard(input)).rejects.toThrow("FORBIDDEN");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("rejects invalid monetary amounts before writing", async () => {
    for (const amount of [0, -100, 15000.5, 10000001, NaN])
      await expect(issueManualGiftCard({ ...input, amount })).rejects.toThrow();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("creates an immediately active card and audit record without order, cart or payment", async () => {
    await expect(issueManualGiftCard(input)).resolves.toEqual({ token: card.token });
    expect(mocks.create).toHaveBeenCalledWith({
      data: {
        storeId: "legacy-store",
        issueKey: `admin:${input.issueKey}`,
        token: expect.stringMatching(/^[a-f0-9]{64}$/),
        amount: 15000,
        issuedById: "admin",
        paymentReference: "Recibo 123",
        status: "ACTIVE",
        activatedAt: expect.any(Date),
      },
    });
    expect(mocks.audit).toHaveBeenCalledWith({
      data: expect.objectContaining({
        event: "GIFT_CARD_ISSUED_IN_STORE",
        entityId: "card",
        actorUserId: "admin",
        metadata: { amount: 15000, channel: "STORE" },
      }),
    });
  });
  it("returns the same card on a retry without creating credit twice", async () => {
    mocks.find.mockResolvedValue(card);
    await expect(issueManualGiftCard(input)).resolves.toEqual({ token: card.token });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("does not expose another administrator's card or accept changed retry data", async () => {
    for (const different of [
      { issuedById: "other-admin" },
      { storeId: "other-store" },
      { amount: 10000 },
      { paymentReference: "Other receipt" },
    ]) {
      mocks.find.mockResolvedValue({ ...card, ...different });
      await expect(issueManualGiftCard(input)).rejects.toThrow("outros dados");
    }
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("recovers a concurrent duplicate submission using the unique issue key", async () => {
    mocks.find.mockResolvedValueOnce(null).mockResolvedValueOnce(card);
    mocks.create.mockRejectedValue({ code: "P2002" });
    await expect(issueManualGiftCard(input)).resolves.toEqual({ token: card.token });
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("fails the transaction if the audit record cannot be written", async () => {
    mocks.audit.mockRejectedValue(new Error("Audit failed"));
    await expect(issueManualGiftCard(input)).rejects.toThrow("Audit failed");
  });
});
