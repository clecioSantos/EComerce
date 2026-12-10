// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  save: vi.fn(),
  clean: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ requireAdmin: mocks.guard }));
vi.mock("@/lib/product-image-storage", () => ({ saveProductImage: mocks.save }));
vi.mock("@/modules/products/product-image.service", () => ({
  safelyDeleteUnusedProductImages: mocks.clean,
}));
vi.mock("@/modules/products/product.service", () => ({
  createProduct: mocks.create,
  updateProduct: mocks.update,
  deleteProduct: vi.fn(),
  updateProductStatus: vi.fn(),
  updateVariantLogistics: vi.fn(),
}));
import { createProductAction, updateProductAction } from "@/modules/admin/admin.actions";
import { createProductSchema } from "@/modules/products/schemas";

const url = "/uploads/products/12345678-1234-1234-1234-123456789012.webp";
const createInput = createProductSchema.parse({
  name: "Produto",
  productTypeId: "type",
  basePrice: 10,
  variants: [{ sku: "SKU", attributeValueIds: [] }],
});
const updateInput = {
  id: "product",
  name: "Produto",
  basePrice: 10,
  primaryImageUrl: "",
  variants: [{ id: "variant", sku: "SKU" }],
};
function upload() {
  const form = new FormData();
  form.set("image", new File(["photo"], "photo.png", { type: "image/png" }));
  return form;
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.guard.mockResolvedValue({ id: "admin" });
  mocks.save.mockResolvedValue(url);
  mocks.clean.mockResolvedValue(undefined);
  mocks.create.mockResolvedValue({ id: "product" });
  mocks.update.mockResolvedValue({ id: "product" });
});

describe("product image save actions", () => {
  it("requires administrator permission before writing any file", async () => {
    mocks.guard.mockRejectedValue(new Error("FORBIDDEN"));
    expect(await createProductAction(createInput, upload())).toMatchObject({ ok: false });
    expect(await updateProductAction(updateInput, upload())).toMatchObject({ ok: false });
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("validates the product before writing a file", async () => {
    expect(
      await updateProductAction({ ...updateInput, name: "" }, upload()),
    ).toMatchObject({ ok: false });
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("attaches an upload to the new product without cleaning a committed file", async () => {
    expect(await createProductAction(createInput, upload())).toMatchObject({ ok: true });
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({ images: [expect.objectContaining({ url })] }),
    );
    expect(mocks.clean).not.toHaveBeenCalled();
  });
  it("replaces the image when updating a product", async () => {
    expect(await updateProductAction(updateInput, upload())).toMatchObject({ ok: true });
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ primaryImageUrl: url }),
    );
    expect(mocks.clean).not.toHaveBeenCalled();
  });
  it("removes a newly written upload when creating the product fails", async () => {
    mocks.create.mockRejectedValue(new Error("SKU duplicado"));
    expect(await createProductAction(createInput, upload())).toMatchObject({
      ok: false,
      error: "SKU duplicado",
    });
    expect(mocks.clean).toHaveBeenCalledExactlyOnceWith([url]);
  });
  it("removes a newly written upload when the product update rolls back", async () => {
    mocks.update.mockRejectedValue(new Error("SKU duplicado"));
    expect(await updateProductAction(updateInput, upload())).toMatchObject({
      ok: false,
      error: "SKU duplicado",
    });
    expect(mocks.clean).toHaveBeenCalledExactlyOnceWith([url]);
  });
  it("removes the product image without writing a file", async () => {
    expect(await updateProductAction(updateInput)).toMatchObject({ ok: true });
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ primaryImageUrl: "" }),
    );
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
