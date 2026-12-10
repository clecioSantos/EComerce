import type { VariantDTO } from "./types";

export interface LinkedGalleryImage {
  url: string;
  isPrimary?: boolean;
  attributeValueId?: string | null;
  variantId?: string | null;
}

export function initialProductVariant(variants: VariantDTO[]) {
  return (
    variants.find(
      (variant) =>
        variant.isActive &&
        ((variant.inventory?.available ?? 0) > 0 || variant.inventory?.allowBackorder),
    ) ??
    variants.find((variant) => variant.isActive) ??
    variants[0]
  );
}

export function galleryImageIndex(
  images: LinkedGalleryImage[],
  valueIds: string[],
  variantId?: string,
  preferredValueId?: string,
): number {
  let index = preferredValueId
    ? images.findIndex((image) => image.attributeValueId === preferredValueId)
    : -1;
  if (index < 0 && variantId)
    index = images.findIndex((image) => image.variantId === variantId);
  if (index < 0)
    index = images.findIndex(
      (image) => image.attributeValueId && valueIds.includes(image.attributeValueId),
    );
  if (index < 0) index = images.findIndex((image) => image.isPrimary);
  return Math.max(0, index);
}
