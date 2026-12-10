export const PRODUCT_IMAGE_PREFIX = "/uploads/products/";
export const MAX_PRODUCT_IMAGES = 12;
export const MAX_PRODUCT_GALLERY_BYTES = 20 * 1024 * 1024;
const filenamePattern = /^[a-f0-9-]{36}\.webp$/;

export function productImageFilename(url: string): string | null {
  if (!url.startsWith(PRODUCT_IMAGE_PREFIX)) return null;
  const filename = url.slice(PRODUCT_IMAGE_PREFIX.length);
  return filenamePattern.test(filename) ? filename : null;
}
