// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { allowGiftCardCodeLookup } from "@/modules/gift-cards/lookup-limit";

describe("short gift card code lookup limit", () => {
  it("bounds probing per address and permits a new window after a minute", () => {
    for (let i = 0; i < 30; i++)
      expect(allowGiftCardCodeLookup("test-a", 1000)).toBe(true);
    expect(allowGiftCardCodeLookup("test-a", 1001)).toBe(false);
    expect(allowGiftCardCodeLookup("test-b", 1001)).toBe(true);
    expect(allowGiftCardCodeLookup("test-a", 61000)).toBe(true);
  });
});
