import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createProductSchema } from "@/modules/products/schemas";
import type { ProductTypeDTO } from "@/modules/products/types";
import { ProductForm } from "./product-form";

const mocks = vi.hoisted(() => ({ create: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock("@/modules/admin/admin.actions", () => ({ createProductAction: mocks.create }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("./product-images-input", () => ({
  ProductImagesInput: () => null,
  productGallerySubmission: () => ({ images: [], data: undefined }),
}));

const productType: ProductTypeDTO = {
  id: "clothing",
  name: "Roupas",
  slug: "roupas",
  description: null,
  icon: null,
  isActive: true,
  attributes: [
    { id: "color", name: "Cor", values: ["Preto", "Branco", "Verde", "Vermelho"] },
    { id: "size", name: "Tamanho", values: ["P", "M", "G", "XG"] },
  ].map((attribute, index) => ({
    ...attribute,
    slug: attribute.id,
    type: "SELECT",
    unit: null,
    isRequired: true,
    allowMultiple: false,
    isFilterable: true,
    isVariantDefining: true,
    position: index,
    values: attribute.values.map((value, position) => ({
      id: `${index === 0 ? "11111111" : "22222222"}-1234-4567-89ab-${String(position).padStart(12, "0")}`,
      attributeId: attribute.id,
      value,
      slug: value.toLowerCase(),
      position,
    })),
  })),
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("cadastro de produto", () => {
  it("salva 16 combinações com IDs UUID e nome longo sem exceder o limite de SKU", async () => {
    mocks.create.mockResolvedValue({ ok: true, id: "new-product" });
    render(<ProductForm productTypes={[productType]} categories={[]} />);
    fireEvent.change(screen.getByLabelText("Nome"), {
      target: {
        value:
          "Vestido casual de algodão com detalhes especiais para o dia a dia ".repeat(2),
      },
    });
    fireEvent.change(screen.getByLabelText("Preço base (R$)"), {
      target: { value: "129,90" },
    });
    for (const attribute of productType.attributes)
      for (const value of attribute.values) {
        fireEvent.click(screen.getByRole("button", { name: value.value }));
      }
    fireEvent.click(screen.getByRole("button", { name: "Gerar variantes" }));
    const inputs = screen.getAllByRole("textbox", { name: "SKU" }) as HTMLInputElement[];
    expect(inputs).toHaveLength(16);
    const skus = inputs.map((input) => input.value);
    expect(new Set(skus).size).toBe(16);
    for (const input of inputs) {
      expect(input.value.length).toBeLessThanOrEqual(80);
      expect(input.value).toMatch(/^[A-Z0-9-]+$/);
      expect(input.maxLength).toBe(80);
    }
    fireEvent.click(screen.getByRole("button", { name: "Criar produto" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
    const payload = mocks.create.mock.calls[0][0];
    expect(createProductSchema.safeParse(payload).success).toBe(true);
    expect(payload.variants).toHaveLength(16);
    expect(
      new Set(
        payload.variants.map((v: { attributeValueIds: string[] }) =>
          [...v.attributeValueIds].sort().join("|"),
        ),
      ).size,
    ).toBe(16);
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/admin/produtos"));
  });
});
