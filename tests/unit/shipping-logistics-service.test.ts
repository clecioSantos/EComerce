// @vitest-environment node
import { beforeEach, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { category: { findMany: m.findMany } } }));
import { buildResolvedShippingItems } from "@/modules/shipping/logistics.service";
import { DEFAULT_LOGISTICS } from "@/modules/shipping/logistics";
const item = (id: string, storeId = "shop") => ({
  variantId: id,
  quantity: 2,
  variant: { sku: id, price: 10, weight: null, height: null, width: null, length: null },
  product: { basePrice: 10, categoryId: "child", storeId },
});
beforeEach(() => vi.clearAllMocks());
it("loads one scoped category batch for a whole mixed cart", async () => {
  m.findMany.mockResolvedValue([
    { id: "child", name: "Child", parentId: "root", storeId: "shop", weight: 0.5 },
    { id: "root", name: "Root", parentId: null, storeId: "shop", width: 21 },
  ]);
  const rows = await buildResolvedShippingItems([
    item("a"),
    item("b"),
    { ...item("c"), variant: { ...item("c").variant, weight: 0.8 } },
    item("foreign", "other"),
  ]);
  expect(m.findMany).toHaveBeenCalledTimes(1);
  expect(m.findMany.mock.calls[0][0].where).toEqual({
    storeId: { in: ["shop", "other"] },
  });
  expect(rows.map((row) => row.weight)).toEqual([
    0.5,
    0.5,
    0.8,
    DEFAULT_LOGISTICS.weight,
  ]);
  expect(rows[0].width).toBe(21);
});
it("reads changes and removals dynamically on the next invocation", async () => {
  const category = {
    id: "child",
    name: "Child",
    parentId: null,
    storeId: "shop",
    weight: 0.5,
  };
  m.findMany
    .mockResolvedValueOnce([category])
    .mockResolvedValueOnce([{ ...category, weight: 0.7 }])
    .mockResolvedValueOnce([{ ...category, weight: null }]);
  const weights = [];
  for (let i = 0; i < 3; i++)
    weights.push((await buildResolvedShippingItems([item("a")]))[0].weight);
  expect(weights).toEqual([0.5, 0.7, 0.3]);
});
it("needs no category queries for uncategorized products", async () => {
  const rows = await buildResolvedShippingItems([
    { ...item("a"), product: { basePrice: 10, storeId: "shop", categoryId: null } },
  ]);
  expect(m.findMany).not.toHaveBeenCalled();
  expect(rows[0]).toMatchObject(DEFAULT_LOGISTICS);
});
