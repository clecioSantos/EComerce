export const PRODUCT_IMAGE_PREFIX = "/uploads/products/";
const filenamePattern = /^[a-f0-9-]{36}\.webp$/;

export function productImageFilename(url: string): string | null {
  if (!url.startsWith(PRODUCT_IMAGE_PREFIX)) return null;
  const filename = url.slice(PRODUCT_IMAGE_PREFIX.length);
  return filenamePattern.test(filename) ? filename : null;
}
