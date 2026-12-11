// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ get: vi.fn(), lookup: vi.fn(), find: vi.fn(), remove: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: m.get, delete: m.remove }) }));
vi.mock("@/modules/gift-cards/redemption.service", () => ({ checkoutGiftCard: m.lookup }));
vi.mock("@/modules/gift-cards/gift-card.service", () => ({ findGiftCard: m.find }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ NEXT_PUBLIC_SITE_URL: "https://loja.example" }) }));
import { GET } from "@/app/(store)/cartao-presente/[token]/usar/route";
import { getSelectedGiftCard, GIFT_CARD_SELECTION_COOKIE } from "@/modules/gift-cards/selection";
import { clearGiftCardSelectionAction } from "@/modules/gift-cards/selection.actions";
const token = "a".repeat(64);
const card = { token, code: "ABCD2345EF", amount: 15000, status: "ACTIVE", order: null };
beforeEach(() => { vi.resetAllMocks(); m.find.mockResolvedValue(card); m.lookup.mockResolvedValue(card); });
const open = () => GET(new Request(`https://loja.example/cartao-presente/${token}/usar`), { params: Promise.resolve({ token }) });
it("opens the storefront and remembers a valid card without consuming it", async () => {
  const response = await open();
  expect(response.headers.get("location")).toBe("https://loja.example/produtos");
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.cookies.get(GIFT_CARD_SELECTION_COOKIE)?.value).toBe(token);
  expect(response.headers.get("set-cookie")).toContain("HttpOnly");
  expect(response.headers.get("set-cookie")).toContain("Secure");
});
it.each(["USED", "PENDING", "RESERVED", "VOID"])("does not select a %s card", async (status) => {
  m.find.mockResolvedValue({ ...card, status });
  const response = await open();
  expect(response.cookies.get(GIFT_CARD_SELECTION_COOKIE)).toBeUndefined();
  expect(response.headers.get("location")).toBe(`https://loja.example/cartao-presente/${token}`);
});
it("does not select a missing card", async () => {
  m.find.mockResolvedValue(null);
  expect((await open()).cookies.get(GIFT_CARD_SELECTION_COOKIE)).toBeUndefined();
});
it("restores a selected card for automatic checkout application", async () => {
  m.get.mockReturnValue({ value: token });
  expect(await getSelectedGiftCard()).toEqual({ token, code: card.code, amount: 15000 });
  expect(m.lookup).toHaveBeenCalledWith(token);
});
it("ignores a saved card that has since become unavailable", async () => {
  m.get.mockReturnValue({ value: token });
  m.lookup.mockRejectedValue(new Error("used"));
  expect(await getSelectedGiftCard()).toBeNull();
});
it("gives an explicit checkout code priority over a previous selection", async () => {
  m.get.mockReturnValue({ value: token });
  await getSelectedGiftCard("ABCD2345EF");
  expect(m.lookup).toHaveBeenCalledWith("ABCD2345EF");
});
it("allows removing the remembered selection", async () => {
  await clearGiftCardSelectionAction();
  expect(m.remove).toHaveBeenCalledWith(GIFT_CARD_SELECTION_COOKIE);
});
