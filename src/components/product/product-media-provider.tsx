"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { galleryImageIndex, initialProductVariant } from "@/modules/products/gallery";
import type { ProductDetailDTO } from "@/modules/products/types";

const ProductMediaContext = createContext<{
  index: number;
  setIndex: (index: number) => void;
  selectAttribute: (valueId: string, selection: Record<string, string>) => void;
} | null>(null);

export function ProductMediaProvider({
  product,
  children,
}: {
  product: ProductDetailDTO;
  children: ReactNode;
}) {
  const [index, setIndex] = useState(() => {
    const variant = initialProductVariant(product.variants);
    return galleryImageIndex(
      product.images,
      variant?.attributes.map((attribute) => attribute.valueId) ?? [],
      variant?.id,
    );
  });
  function selectAttribute(valueId: string, selection: Record<string, string>) {
    const valueIds = Object.values(selection);
    const variant = product.variants.find(
      (candidate) =>
        candidate.attributes.length === valueIds.length &&
        candidate.attributes.every((attribute) => valueIds.includes(attribute.valueId)),
    );
    setIndex(galleryImageIndex(product.images, valueIds, variant?.id, valueId));
  }
  return (
    <ProductMediaContext.Provider value={{ index, setIndex, selectAttribute }}>
      {children}
    </ProductMediaContext.Provider>
  );
}

export function useProductMedia() {
  return useContext(ProductMediaContext);
}
