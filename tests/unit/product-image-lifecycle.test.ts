// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({
  product: { findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() },
  productImage: { findMany: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
  productVariant: { update: vi.fn() },
  orderItem: { count: vi.fn() },
  inventory: { findFirst: vi.fn() },
  $transaction: vi.fn(),
  cleanup: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: db }));
vi.mock("@/modules/products/product-image.service", () => ({
  safelyDeleteUnusedProductImages: db.cleanup,
}));
import { updateProduct, deleteProduct } from "@/modules/products/product.service";
import { updateProductSchema } from "@/modules/products/schemas";

const oldUrl = "/uploads/products/12345678-1234-1234-1234-123456789012.webp";
const input = updateProductSchema.parse({
  id: "product",
  name: "Produto",
  basePrice: 10,
  primaryImageUrl: "",
  variants: [{ id: "variant", sku: "SKU" }],
});
beforeEach(() => {
  vi.resetAllMocks();
  db.product.findUnique.mockResolvedValue(null);
  db.product.update.mockResolvedValue({ id: "product" });
  db.product.delete.mockResolvedValue({ id: "product" });
  db.productImage.findMany.mockResolvedValue([{ url: oldUrl }]);
  db.orderItem.count.mockResolvedValue(0);
  db.inventory.findFirst.mockResolvedValue(null);
  db.$transaction.mockImplementation(async (callback) => {
    const result = await callback(db);
    expect(db.cleanup).not.toHaveBeenCalled();
    return result;
  });
});

describe("product image lifecycle", () => {
  it("only cleans replaced images after the database transaction commits", async () => {
    expect(await updateProduct(input)).toMatchObject({ id: "product" });
    expect(db.cleanup).toHaveBeenCalledWith([oldUrl]);
  });
  it("does not remove an existing photo if saving the product fails", async () => {
    db.productVariant.update.mockRejectedValue(new Error("SKU duplicado"));
    await expect(updateProduct(input)).rejects.toThrow("SKU duplicado");
    expect(db.cleanup).not.toHaveBeenCalled();
  });
  it("cleans images after deleting a product", async () => {
    await deleteProduct("product");
    expect(db.product.delete).toHaveBeenCalled();
    expect(db.cleanup).toHaveBeenCalledWith([oldUrl]);
    expect(db.product.delete.mock.invocationCallOrder[0]).toBeLessThan(
      db.cleanup.mock.invocationCallOrder[0],
    );
  });
  it("preserves photos when product deletion is forbidden", async () => {
    db.orderItem.count.mockResolvedValue(1);
    await expect(deleteProduct("product")).rejects.toThrow("histórico");
    expect(db.cleanup).not.toHaveBeenCalled();
  });
});
