import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProductDetailDTO, VariantDTO } from "@/modules/products/types";
import { ProductMediaProvider } from "./product-media-provider";
import { ProductGallery } from "./product-gallery";
import { PurchasePanel } from "./purchase-panel";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/modules/cart/cart.actions", () => ({ addToCartAction: vi.fn() }));
vi.mock("@/modules/operations/restock.actions", () => ({
  subscribeRestockAction: vi.fn(),
}));
afterEach(cleanup);
function variant(color: string, size: string): VariantDTO {
  return {
    id: `${color}-${size}`,
    productId: "shirt",
    sku: `${color}-${size}`,
    name: null,
    price: 50,
    compareAtPrice: null,
    weight: null,
    width: null,
    height: null,
    length: null,
    isActive: true,
    position: 0,
    image: null,
    inventory: {
      id: `${color}-${size}`,
      quantityOnHand: 5,
      quantityReserved: 0,
      available: 5,
      reorderLevel: 0,
      allowBackorder: false,
    },
    attributes: [
      {
        attributeId: "color",
        attributeName: "Cor",
        attributeSlug: "cor",
        attributeType: "COLOR",
        valueId: color,
        value: color,
        valueSlug: color,
      },
      {
        attributeId: "size",
        attributeName: "Tamanho",
        attributeSlug: "tamanho",
        attributeType: "SELECT",
        valueId: size,
        value: size,
        valueSlug: size,
      },
    ],
  };
}
const product = {
  id: "shirt",
  name: "Blusa",
  basePrice: 50,
  compareAtPrice: null,
  currency: "BRL",
  images: [
    {
      id: "general",
      url: "/general.webp",
      alt: "Foto geral",
      position: 0,
      isPrimary: true,
      variantId: null,
      attributeValueId: null,
    },
    {
      id: "red",
      url: "/red.webp",
      alt: "Blusa vermelha",
      position: 1,
      isPrimary: false,
      variantId: null,
      attributeValueId: "Vermelho",
    },
    {
      id: "blue",
      url: "/blue.webp",
      alt: "Blusa azul",
      position: 2,
      isPrimary: false,
      variantId: null,
      attributeValueId: "Azul",
    },
  ],
  variants: [
    variant("Vermelho", "M"),
    variant("Vermelho", "G"),
    variant("Azul", "M"),
    variant("Azul", "G"),
    variant("Verde", "M"),
  ],
} as ProductDetailDTO;

describe("product photos synchronized with variant choices", () => {
  it("desabilita combinações inexistentes e permite trocar para uma cor com outros tamanhos", () => {
    render(<PurchasePanel product={product} />);
    fireEvent.click(screen.getByRole("button", { name: "G" }));
    fireEvent.click(screen.getByRole("button", { name: "Verde" }));
    expect(screen.getByRole("button", { name: "G" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "G" })).toHaveClass("opacity-40");
    expect(screen.getByRole("button", { name: "Adicionar ao carrinho" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "M" }));
    expect(screen.getByRole("button", { name: "Adicionar ao carrinho" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Azul" }));
    expect(screen.getByRole("button", { name: "G" })).toBeEnabled();
  });
  it("indica estoque esgotado, respeita encomendas e permite solicitar aviso de reposição", () => {
    const soldOut = {
      ...product,
      variants: product.variants.map((item) => ({
        ...item,
        inventory: item.inventory
          ? { ...item.inventory, available: item.id === "Verde-M" ? 0 : 5 }
          : null,
      })),
    };
    const { unmount } = render(<PurchasePanel product={soldOut} />);
    expect(screen.getByRole("button", { name: "Verde" })).toBeDisabled();
    unmount();
    render(<PurchasePanel product={soldOut} restockEnabled />);
    const green = screen.getByRole("button", { name: "Verde" });
    expect(green).toHaveClass("opacity-40");
    fireEvent.click(green);
    expect(screen.getByRole("button", { name: "Adicionar ao carrinho" })).toBeDisabled();
    expect(screen.getByText("Esgotado")).toBeInTheDocument();
  });
  it("changes color photos, preserves all photos in the carousel and keeps the photo when changing size", () => {
    render(
      <ProductMediaProvider product={product}>
        <ProductGallery title={product.name} images={product.images} />
        <PurchasePanel product={product} />
      </ProductMediaProvider>,
    );
    expect(screen.getByRole("img", { name: "Blusa vermelha" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Azul" }));
    expect(screen.getByRole("img", { name: "Blusa azul" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "G" }));
    expect(screen.getByRole("img", { name: "Blusa azul" })).toBeVisible();
    expect(
      screen.getAllByRole("button", { name: /Ver imagem \d de Blusa/ }),
    ).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Ver imagem 2 de Blusa" }));
    expect(screen.getByRole("img", { name: "Blusa vermelha" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Azul" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Verde" }));
    expect(screen.getByRole("img", { name: "Foto geral" })).toBeVisible();
  });
  it("starts with the image of the first available variant", () => {
    const availableProduct = {
      ...product,
      variants: product.variants.map((item) => ({
        ...item,
        inventory: item.inventory
          ? { ...item.inventory, available: item.id.startsWith("Azul") ? 5 : 0 }
          : null,
      })),
    };
    render(
      <ProductMediaProvider product={availableProduct}>
        <ProductGallery title={product.name} images={product.images} />
        <PurchasePanel product={availableProduct} />
      </ProductMediaProvider>,
    );
    expect(screen.getByRole("img", { name: "Blusa azul" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Azul" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
