import type { SaleVariant } from "./sales.service";

export interface SaleProduct {
  id: string;
  name: string;
  image: string | null;
  currency: string;
  minPrice: number;
  maxPrice: number;
  variants: SaleVariant[];
}

export function groupSaleProducts(variants: SaleVariant[]): SaleProduct[] {
  const products = new Map<string, SaleProduct>();
  for (const variant of variants) {
    const product = products.get(variant.productId);
    if (product) {
      product.variants.push(variant);
      product.minPrice = Math.min(product.minPrice, variant.unitPrice);
      product.maxPrice = Math.max(product.maxPrice, variant.unitPrice);
      product.image ??= variant.image;
    } else
      products.set(variant.productId, {
        id: variant.productId,
        name: variant.name,
        image: variant.image,
        currency: variant.currency,
        minPrice: variant.unitPrice,
        maxPrice: variant.unitPrice,
        variants: [variant],
      });
  }
  return [...products.values()];
}

export function variantRoom(
  variant: SaleVariant,
  quantities: ReadonlyMap<string, number>,
) {
  return Math.max(
    0,
    Math.min(variant.available, 999) - (quantities.get(variant.id) ?? 0),
  );
}
