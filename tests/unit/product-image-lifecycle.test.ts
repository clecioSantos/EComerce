// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({
  product: {
    findUnique: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  productImage: { findMany: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
  productVariant: { update: vi.fn(), findMany: vi.fn(), create: vi.fn() },
  productAttribute: { findMany: vi.fn() },
  orderItem: { count: vi.fn() },
  inventory: { findFirst: vi.fn(), deleteMany: vi.fn() },
  $queryRaw: vi.fn(),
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
import { Prisma } from "@/generated/prisma/client";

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
  db.productVariant.findMany.mockResolvedValue([
    { id: "variant", attributes: [{ attributeValueId: "blue" }] },
  ]);
  db.$transaction.mockImplementation(async (callback) => {
    const result = await callback(db);
    expect(db.cleanup).not.toHaveBeenCalled();
    return result;
  });
});

describe("product image lifecycle", () => {
  function prepareNewVariant() {
    db.product.findUniqueOrThrow.mockResolvedValue({ productTypeId: "clothing" });
    db.productAttribute.findMany.mockResolvedValue([
      { id: "color", isRequired: true, values: [{ id: "blue" }, { id: "lilac" }] },
      { id: "size", isRequired: true, values: [{ id: "medium" }] },
    ]);
    db.productVariant.findMany.mockResolvedValue([
      {
        id: "variant",
        signature: "blue|medium",
        position: 2,
        attributes: [{ attributeValueId: "blue" }, { attributeValueId: "medium" }],
      },
    ]);
    return updateProductSchema.parse({
      ...input,
      newVariants: [
        {
          sku: "NEW",
          attributeValueIds: ["lilac", "medium"],
          inventory: { quantityOnHand: 99 },
        },
      ],
    });
  }
  it("acrescenta uma combinação com estoque zero sem alterar o estoque das variantes atuais", async () => {
    const update = prepareNewVariant();
    await updateProduct(update);
    expect(db.productVariant.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        productId: "product",
        sku: "NEW",
        signature: "lilac|medium",
        position: 3,
        inventory: {
          create: { quantityOnHand: 0, reorderLevel: 0, allowBackorder: false },
        },
      }),
    });
    expect(db.productVariant.update).toHaveBeenCalledWith({
      where: { id: "variant" },
      data: expect.not.objectContaining({ inventory: expect.anything() }),
    });
  });
  it.each([
    ["blue", "medium"],
    ["lilac"],
    ["foreign", "medium"],
    ["lilac", "blue", "medium"],
  ])("rejeita combinação duplicada, incompleta ou de outro tipo: %j", async (...ids) => {
    const update = prepareNewVariant();
    update.newVariants![0].attributeValueIds = ids;
    await expect(updateProduct(update)).rejects.toThrow();
    expect(db.productVariant.create).not.toHaveBeenCalled();
    expect(db.productVariant.update).not.toHaveBeenCalled();
  });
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
    expect(db.inventory.findFirst).toHaveBeenNthCalledWith(1, {
      where: {
        variant: { productId: "product" },
        OR: [
          { quantityOnHand: { not: 0 } },
          { quantityReserved: { not: 0 } },
          { quantityOnConditional: { not: 0 } },
          { quantityQuarantined: { not: 0 } },
        ],
      },
      select: { id: true },
    });
    expect(db.inventory.deleteMany).toHaveBeenCalledWith({
      where: {
        variant: { productId: "product" },
        quantityOnHand: 0,
        quantityReserved: 0,
        quantityOnConditional: 0,
        quantityQuarantined: 0,
        movements: { none: {} },
      },
    });
    expect(db.product.delete).toHaveBeenCalled();
    expect(db.cleanup).toHaveBeenCalledWith([oldUrl]);
    expect(db.product.delete.mock.invocationCallOrder[0]).toBeLessThan(
      db.cleanup.mock.invocationCallOrder[0],
    );
  });
  it("não exclui saldo físico, reservado, condicional ou em conferência", async () => {
    db.inventory.findFirst.mockResolvedValueOnce({ id: "nonzero" });
    await expect(deleteProduct("product")).rejects.toThrow("saldo em estoque");
    expect(db.inventory.deleteMany).not.toHaveBeenCalled();
    expect(db.product.delete).not.toHaveBeenCalled();
  });
  it("preserva movimentações mesmo quando os saldos voltaram a zero", async () => {
    db.inventory.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "history" });
    await expect(deleteProduct("product")).rejects.toThrow("histórico de movimentações");
    expect(db.inventory.deleteMany).not.toHaveBeenCalled();
    expect(db.cleanup).not.toHaveBeenCalled();
  });
  it("mantém as fotos e informa como arquivar quando existem outros vínculos", async () => {
    db.product.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("FK", {
        code: "P2003",
        clientVersion: "test",
      }),
    );
    await expect(deleteProduct("product")).rejects.toThrow("vínculos");
    expect(db.cleanup).not.toHaveBeenCalled();
  });
  it("preserves photos when product deletion is forbidden", async () => {
    db.orderItem.count.mockResolvedValue(1);
    await expect(deleteProduct("product")).rejects.toThrow("histórico");
    expect(db.cleanup).not.toHaveBeenCalled();
  });
  it("replaces the full gallery atomically and keeps photo bindings", async () => {
    const gallery = [
      { url: oldUrl, position: 0, isPrimary: true, attributeValueId: "blue" },
      { url: "https://images.unsplash.com/back.jpg", position: 1, isPrimary: false },
    ];
    await updateProduct(updateProductSchema.parse({ ...input, images: gallery }));
    expect(db.productImage.deleteMany).toHaveBeenCalledWith({
      where: { productId: "product" },
    });
    expect(db.productImage.create).toHaveBeenCalledTimes(2);
    expect(db.productImage.create).toHaveBeenNthCalledWith(1, {
      data: expect.objectContaining({
        url: oldUrl,
        attributeValueId: "blue",
        isPrimary: true,
        position: 0,
      }),
    });
    expect(db.cleanup).toHaveBeenCalledWith([oldUrl]);
  });
  it("rejects a photo linked to an attribute value from another product", async () => {
    await expect(
      updateProduct(
        updateProductSchema.parse({
          ...input,
          images: [{ url: oldUrl, attributeValueId: "foreign-color" }],
        }),
      ),
    ).rejects.toThrow("característica");
    expect(db.productImage.deleteMany).not.toHaveBeenCalled();
    expect(db.cleanup).not.toHaveBeenCalled();
  });
  it("leaves the gallery unchanged when the request omits image fields", async () => {
    const withoutPhotos = { ...input };
    delete withoutPhotos.primaryImageUrl;
    await updateProduct(withoutPhotos);
    expect(db.productImage.deleteMany).not.toHaveBeenCalled();
    expect(db.productImage.create).not.toHaveBeenCalled();
  });
});
