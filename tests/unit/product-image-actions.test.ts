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
vi.mock("@/lib/product-image-storage", () => ({
  saveProductImage: mocks.save,
  MAX_PRODUCT_IMAGE_BYTES: 5 * 1024 * 1024,
}));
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
  it("identifica em português a variação com SKU longo antes de enviar imagens ou salvar", async () => {
    const variants = [createInput.variants[0], { ...createInput.variants[0], sku: "A".repeat(81) }];
    expect(await createProductAction({ ...createInput, variants }, upload())).toEqual({
      ok: false, error: "Variação 2: O SKU deve ter no máximo 80 caracteres.",
    });
    expect(await updateProductAction({
      ...updateInput, variants: [{ ...updateInput.variants[0], sku: "A".repeat(81) }],
    }, upload())).toEqual({
      ok: false, error: "Variação 1: O SKU deve ter no máximo 80 caracteres.",
    });
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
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
  it("saves several photos with their characteristic links and ordering", async () => {
    const data = new FormData();
    data.set("image:front", new File(["front"], "front.png", { type: "image/png" }));
    data.set("image:back", new File(["back"], "back.png", { type: "image/png" }));
    const result = await updateProductAction(
      {
        ...updateInput,
        images: [
          { url: "", uploadKey: "front", attributeValueId: "blue", isPrimary: true },
          { url: "", uploadKey: "back", attributeValueId: "blue" },
        ],
      },
      data,
    );
    expect(result.ok).toBe(true);
    expect(mocks.save).toHaveBeenCalledTimes(2);
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        images: [
          expect.objectContaining({
            url,
            position: 0,
            attributeValueId: "blue",
            isPrimary: true,
          }),
          expect.objectContaining({
            url,
            position: 1,
            attributeValueId: "blue",
            isPrimary: false,
          }),
        ],
      }),
    );
  });
  it("cleans earlier uploads if a later photo is invalid", async () => {
    const data = new FormData();
    data.set("image:front", new File(["front"], "front.png", { type: "image/png" }));
    data.set("image:back", new File(["bad"], "back.png", { type: "image/png" }));
    mocks.save
      .mockResolvedValueOnce(url)
      .mockRejectedValueOnce(new Error("Imagem inválida"));
    expect(
      await updateProductAction(
        {
          ...updateInput,
          images: [
            { url: "", uploadKey: "front" },
            { url: "", uploadKey: "back" },
          ],
        },
        data,
      ),
    ).toMatchObject({ ok: false });
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.clean).toHaveBeenCalledExactlyOnceWith([url]);
  });
  it("rejects duplicate upload references and missing files before writing", async () => {
    const data = new FormData();
    data.set("image:front", new File(["front"], "front.png", { type: "image/png" }));
    expect(
      await updateProductAction(
        {
          ...updateInput,
          images: [
            { url: "", uploadKey: "front" },
            { url: "", uploadKey: "front" },
          ],
        },
        data,
      ),
    ).toMatchObject({ ok: false });
    expect(
      await updateProductAction(
        { ...updateInput, images: [{ url: "", uploadKey: "missing" }] },
        data,
      ),
    ).toMatchObject({ ok: false });
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
