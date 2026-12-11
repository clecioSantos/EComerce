// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ card: vi.fn(), pdf: vi.fn(), logo: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/modules/gift-cards/gift-card.service", () => ({ findGiftCard: mocks.card }));
vi.mock("@/modules/gift-cards/pdf", () => ({ createGiftCardPdf: mocks.pdf }));
vi.mock("@/modules/gift-cards/logo", () => ({ loadGiftCardLogo: mocks.logo }));
vi.mock("@/modules/settings/appearance", () => ({
  getStoreAppearance: async () => ({
    name: "Loja",
    logoUrl: "https://example.com/logo.png",
    primaryColor: "#202b35",
    accentColor: "#d7a66a",
  }),
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ NEXT_PUBLIC_SITE_URL: "https://loja.example" }),
}));
import { GET } from "@/app/api/gift-cards/[token]/pdf/route";

const token = "a".repeat(64);
const request = () =>
  GET(new Request(`https://loja.example/api/gift-cards/${token}/pdf`), {
    params: Promise.resolve({ token }),
  });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.card.mockResolvedValue({
    status: "ACTIVE",
    amount: 10000,
    code: "ABCD2345EF",
    order: { status: "PAID", paymentStatus: "PAID" },
  });
  mocks.pdf.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
  mocks.logo.mockResolvedValue(new Uint8Array([1]));
});

describe("gift card PDF download eligibility", () => {
  it("allows an active manually issued card without an online payment", async () => {
    mocks.card.mockResolvedValue({
      status: "ACTIVE",
      amount: 15000,
      code: "ABCD2345EF",
      order: null,
      issuedById: "admin",
    });
    expect((await request()).status).toBe(200);
    expect(mocks.pdf).toHaveBeenCalledWith(expect.objectContaining({ amount: 15000 }));
  });
  it("does not generate PDFs for unpaid, used, reserved, void or refunded cards", async () => {
    for (const status of ["PENDING", "USED", "RESERVED", "VOID"]) {
      mocks.card.mockResolvedValue({ status });
      expect((await request()).status).toBe(409);
    }
    mocks.card.mockResolvedValue({
      status: "ACTIVE",
      order: { status: "REFUNDED", paymentStatus: "REFUNDED" },
    });
    expect((await request()).status).toBe(409);
    expect(mocks.pdf).not.toHaveBeenCalled();
  });
  it("returns a private attachment with the approved face value and configured brand", async () => {
    const response = await request();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("content-disposition")).toContain("attachment");
    expect(mocks.pdf).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 10000,
        storeName: "Loja",
        primaryColor: "#202b35",
        accentColor: "#d7a66a",
        token,
        siteUrl: "https://loja.example",
        logo: expect.any(Uint8Array),
      }),
    );
  });
  it("reports a missing card without generating a document", async () => {
    mocks.card.mockResolvedValue(null);
    expect((await request()).status).toBe(404);
    expect(mocks.pdf).not.toHaveBeenCalled();
  });
  it("reports logo failures instead of silently producing an incomplete branded card", async () => {
    mocks.logo.mockRejectedValue(new Error("Unavailable"));
    expect((await request()).status).toBe(503);
    expect(mocks.pdf).not.toHaveBeenCalled();
  });
});
