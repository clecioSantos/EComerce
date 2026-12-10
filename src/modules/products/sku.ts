import { slugify } from "@/lib/slug";

export const MAX_SKU_LENGTH = 80;

/** Keep the readable prefix bounded and reserve a full UUID for uniqueness. */
export function generateVariantSku(productName: string, labels: string[]): string {
  const suffix = crypto.randomUUID().replaceAll("-", "").toUpperCase();
  const prefix =
    slugify([productName, ...labels].join("-"))
      .slice(0, MAX_SKU_LENGTH - suffix.length - 1)
      .replace(/-+$/, "")
      .toUpperCase() || "PRODUTO";
  return `${prefix}-${suffix}`;
}
