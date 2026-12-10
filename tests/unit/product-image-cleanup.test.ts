// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  productImage: { count: vi.fn() },
  orderItem: { count: vi.fn() },
  conditionalItem: { count: vi.fn() },
  category: { count: vi.fn() },
  store: { count: vi.fn() },
  brand: { count: vi.fn() },
  remove: vi.fn(),
  stale: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: mocks }));
vi.mock("@/lib/product-image-storage", () => ({
  removeProductImage: mocks.remove,
  staleProductImages: mocks.stale,
}));
import {
  cleanupProductImages,
  deleteUnusedProductImages,
} from "@/modules/products/product-image.service";

const url = "/uploads/products/12345678-1234-1234-1234-123456789012.webp";
const models = [
  "productImage",
  "orderItem",
  "conditionalItem",
  "category",
  "store",
  "brand",
] as const;
beforeEach(() => {
  vi.clearAllMocks();
  for (const model of models) mocks[model].count.mockResolvedValue(0);
  mocks.remove.mockResolvedValue(undefined);
});

describe("unused image cleanup", () => {
  it("deletes an unreferenced file once and ignores external/unmanaged images", async () => {
    await deleteUnusedProductImages([
      url,
      url,
      "https://images.unsplash.com/photo.jpg",
      "/logo.svg",
    ]);
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith(url);
  });
  it.each(models)("preserves an image referenced by %s", async (model) => {
    mocks[model].count.mockResolvedValue(1);
    await deleteUnusedProductImages([url]);
    expect(mocks.remove).not.toHaveBeenCalled();
  });
  it("never deletes when reference verification fails", async () => {
    mocks.orderItem.count.mockRejectedValue(new Error("database unavailable"));
    await expect(deleteUnusedProductImages([url])).rejects.toThrow();
    expect(mocks.remove).not.toHaveBeenCalled();
  });
  it("rechecks references when sweeping orphan files", async () => {
    mocks.stale.mockResolvedValue([url]);
    await cleanupProductImages();
    expect(mocks.remove).toHaveBeenCalledWith(url);
    mocks.remove.mockClear();
    mocks.productImage.count.mockResolvedValue(1);
    await cleanupProductImages();
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});
