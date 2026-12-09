import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createProductSchema } from "@/modules/products/schemas";
import type { ProductTypeDTO } from "@/modules/products/types";
import { ProductForm } from "./product-form";
import { ProductEditForm } from "./product-edit-form";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  option: vi.fn(),
}));
vi.mock("@/modules/catalog/attribute-option.actions", () => ({
  addAttributeOption: mocks.option,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock("@/lib/product-save-request", () => ({ submitProduct: mocks.create }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
beforeEach(() =>
  vi.stubGlobal(
    "URL",
    Object.assign(class extends URL {}, {
      createObjectURL: vi.fn(() => "blob:photo"),
      revokeObjectURL: vi.fn(),
    }),
  ),
);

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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("cadastro de produto", () => {
  it("adiciona uma cor sem sair do cadastro e preserva os dados das combinações já preenchidas", async () => {
    const option = {
      id: "new-color",
      attributeId: "color",
      value: "Lilás",
      slug: "lilas",
      position: 4,
    };
    mocks.option.mockResolvedValue({ ok: true, option });
    mocks.create.mockResolvedValue({ ok: true, id: "new-product" });
    render(<ProductForm productTypes={[productType]} categories={[]} />);
    fireEvent.click(screen.getByRole("heading", { name: /^Variantes/ }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Camiseta" } });
    fireEvent.click(screen.getByRole("button", { name: "Preto" }));
    fireEvent.click(screen.getByRole("button", { name: "M" }));
    fireEvent.click(screen.getByRole("button", { name: "Gerar variantes" }));
    fireEvent.change(screen.getByLabelText("SKU"), { target: { value: "SKU-MANTIDO" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Nova opção em Cor" }));
    fireEvent.change(screen.getByLabelText("Nova opção em Cor"), {
      target: { value: "Lilás" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar opção" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Lilás" })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Gerar variantes" }));
    expect(screen.getAllByLabelText("SKU")).toHaveLength(2);
    expect(screen.getByDisplayValue("SKU-MANTIDO")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Criar produto" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create.mock.calls[0][1].variants[1].attributeValueIds).toContain(
      "new-color",
    );
    expect(mocks.push).toHaveBeenCalledTimes(1);
  });
  it("na edição prepara apenas novas combinações sem substituir variantes existentes", async () => {
    const color = productType.attributes[0].values[0].id;
    const size = productType.attributes[1].values[1].id;
    mocks.option.mockResolvedValue({
      ok: true,
      option: {
        id: "new-color",
        attributeId: "color",
        value: "Lilás",
        slug: "lilas",
        position: 4,
      },
    });
    mocks.create.mockResolvedValue({ ok: true, id: "existing" });
    render(
      <ProductEditForm
        categories={[]}
        product={{
          id: "existing",
          name: "Camiseta",
          slug: "camiseta",
          status: "ACTIVE",
          basePrice: 99,
          compareAtPrice: null,
          categoryId: null,
          brandId: null,
          description: null,
          shortDescription: null,
          isFeatured: false,
          conditionalEligible: true,
          primaryImageUrl: null,
          images: [],
          imageAttributeOptions: [],
          productType,
          variants: [
            {
              id: "old-variant",
              sku: "OLD-SKU",
              name: null,
              price: null,
              compareAtPrice: null,
              weight: null,
              width: null,
              height: null,
              length: null,
              barcode: null,
              isActive: true,
              attributeValueIds: [color, size],
            },
          ],
        }}
      />,
    );
    fireEvent.click(
      screen.getByRole("heading", { name: /^Adicionar características e variantes/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "+ Nova opção em Cor" }));
    fireEvent.change(screen.getByLabelText("Nova opção em Cor"), {
      target: { value: "Lilás" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar opção" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Lilás" })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "M" }));
    fireEvent.click(screen.getByRole("button", { name: "Adicionar combinações" }));
    expect(screen.getByText("Lilás / M · estoque inicial: 0")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar combinações" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    const payload = mocks.create.mock.calls[0][1];
    expect(payload.variants).toEqual([
      expect.objectContaining({ id: "old-variant", sku: "OLD-SKU" }),
    ]);
    expect(payload.newVariants).toHaveLength(1);
    expect(payload.newVariants[0].attributeValueIds).toEqual(["new-color", size]);
    expect(payload.newVariants[0]).not.toHaveProperty("inventory");
  });
  it("aguarda a leitura das fotos e envia a cópia preparada", async () => {
    mocks.create.mockResolvedValue({ ok: true, id: "photo-product" });
    render(<ProductForm productTypes={[productType]} categories={[]} />);
    fireEvent.click(screen.getByRole("heading", { name: /^Variantes/ }));
    fireEvent.change(screen.getByLabelText("Nome"), {
      target: { value: "Produto com foto" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preto" }));
    fireEvent.click(screen.getByRole("button", { name: "M" }));
    fireEvent.click(screen.getByRole("button", { name: "Gerar variantes" }));
    const readers: FileReader[] = [];
    vi.spyOn(FileReader.prototype, "readAsArrayBuffer").mockImplementation(function (
      this: FileReader,
    ) {
      readers.push(this);
    });
    const original = new File(["photo"], "photo.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Fotos do produto (0/12)"), {
      target: { files: [original] },
    });
    const button = screen.getByRole("button", { name: "Preparando fotos..." });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(mocks.create).not.toHaveBeenCalled();
    await act(async () => {
      Object.defineProperty(readers[0], "result", { value: new ArrayBuffer(5) });
      readers[0].dispatchEvent(new ProgressEvent("load"));
    });
    const submit = screen.getByRole("button", { name: "Criar produto" });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
    const [operation, payload, data] = mocks.create.mock.calls[0];
    expect(operation).toBe("create");
    expect(createProductSchema.safeParse(payload).success).toBe(true);
    const sent = data.get(`image:${payload.images[0].uploadKey}`) as File;
    expect(sent).not.toBe(original);
    expect(sent.size).toBe(5);
    expect(sent.type).toBe("image/jpeg");
  });
  it("salva 16 combinações com IDs UUID e nome longo sem exceder o limite de SKU", async () => {
    mocks.create.mockResolvedValue({ ok: true, id: "new-product" });
    render(<ProductForm productTypes={[productType]} categories={[]} />);
    fireEvent.click(screen.getByRole("heading", { name: /^Variantes/ }));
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
    const payload = mocks.create.mock.calls[0][1];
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
