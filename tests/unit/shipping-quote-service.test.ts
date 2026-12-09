// @vitest-environment node
import { beforeEach, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  quote: vi.fn(),
  provider: "melhor-envio",
  categories: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ SHIPPING_PROVIDER: m.provider }) }));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { category: { findMany: m.categories } } }));
vi.mock("@/modules/settings/store-settings.service", () => ({
  getStoreSettings: async () => ({ postalCode: "01018020", shippingServiceIds: ["1"] }),
}));
vi.mock("@/modules/shipping/registry", () => ({
  getShippingProvider: () => ({ id: m.provider, quote: m.quote }),
}));
import {
  quoteShippingForItems,
  buildResolvedShippingItems,
} from "@/modules/shipping/quote.service";
import { MissingShippingDataError, ShippingError } from "@/modules/shipping/errors";
const pickup = { id: "pickup-store", provider: "pickup", price: 0 };
const params = () => ({
  items: [
    {
      variantId: crypto.randomUUID(),
      quantity: 1,
      weight: 0.3,
      height: 5,
      width: 20,
      length: 30,
      unitPrice: 10,
    },
  ],
  subtotal: 10,
  destinationPostalCode: "01018020",
});
beforeEach(() => {
  vi.clearAllMocks();
  m.provider = "melhor-envio";
});
it.each([
  "PROVIDER_AUTH",
  "PROVIDER_TIMEOUT",
  "PROVIDER_UNAVAILABLE",
  "INVALID_RESPONSE",
  "ORIGIN_NOT_CONFIGURED",
  "NO_SERVICES",
] as const)("keeps pickup when external quote fails: %s", async (code) => {
  m.quote.mockRejectedValue(new ShippingError(code, "External failure"));
  expect(await quoteShippingForItems(params())).toEqual([
    expect.objectContaining(pickup),
  ]);
  expect(m.quote).toHaveBeenCalledTimes(1);
});
it("does not cache failures, and recovers delivery on the next request", async () => {
  const input = params();
  m.quote
    .mockRejectedValueOnce(new ShippingError("PROVIDER_UNAVAILABLE", "failure"))
    .mockResolvedValueOnce([
      { id: "pac", provider: "melhor-envio", label: "PAC", price: 20 },
    ]);
  expect(await quoteShippingForItems(input)).toHaveLength(1);
  expect(await quoteShippingForItems(input)).toHaveLength(2);
});
it("preserves logistics validation and failures from other modalities", async () => {
  m.quote.mockRejectedValueOnce(
    new MissingShippingDataError([{ variantId: "bad", sku: null, missing: ["weight"] }]),
  );
  await expect(quoteShippingForItems(params())).rejects.toMatchObject({
    code: "MISSING_LOGISTICS",
  });
  m.provider = "fixed";
  m.quote.mockRejectedValueOnce(
    new ShippingError("PROVIDER_UNAVAILABLE", "fixed failure"),
  );
  await expect(quoteShippingForItems(params())).rejects.toThrow("fixed failure");
});
it("keeps successful fixed delivery and avoids duplicate pickup", async () => {
  m.provider = "fixed";
  m.quote.mockResolvedValueOnce([
    { id: "fixed", provider: "fixed", label: "Entrega", price: 19.9 },
  ]);
  expect(await quoteShippingForItems(params())).toHaveLength(2);
  m.provider = "pickup";
  m.quote.mockResolvedValueOnce([{ ...pickup, label: "Retirar" }]);
  expect(await quoteShippingForItems(params())).toHaveLength(1);
});
it("reuses cache only for identical resolved dimensions and subtotal", async () => {
  const input = params();
  m.quote.mockResolvedValue([
    { id: "pac", provider: "melhor-envio", label: "PAC", price: 20 },
  ]);
  await quoteShippingForItems(input);
  await quoteShippingForItems(input);
  expect(m.quote).toHaveBeenCalledTimes(1);
  await quoteShippingForItems({ ...input, subtotal: 11 });
  expect(m.quote).toHaveBeenCalledTimes(2);
});
it("category update/removal changes resolved items and the actual cache key immediately", async () => {
  const row = {
    variantId: crypto.randomUUID(),
    quantity: 1,
    variant: {
      sku: "sku",
      price: 10,
      weight: null,
      width: null,
      height: null,
      length: null,
    },
    product: { basePrice: 10, categoryId: "cat", storeId: "shop" },
  };
  const cat = {
    id: "cat",
    name: "Category",
    parentId: null,
    storeId: "shop",
    weight: 0.5,
  };
  m.categories
    .mockResolvedValueOnce([cat])
    .mockResolvedValueOnce([{ ...cat, weight: 0.7 }])
    .mockResolvedValueOnce([{ ...cat, weight: null }]);
  m.quote.mockResolvedValue([]);
  for (let i = 0; i < 3; i++)
    await quoteShippingForItems({
      ...params(),
      items: await buildResolvedShippingItems([row]),
    });
  expect(m.quote.mock.calls.map(([input]) => input.items[0].weight)).toEqual([
    0.5, 0.7, 0.3,
  ]);
});
