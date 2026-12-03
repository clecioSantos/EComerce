import "server-only";
import { prisma } from "@/lib/db/prisma";
import { productImageFilename } from "@/lib/product-image-path";
import { removeProductImage, staleProductImages } from "@/lib/product-image-storage";

export async function deleteUnusedProductImages(urls: string[]): Promise<void> {
  for (const url of new Set(urls)) {
    if (!productImageFilename(url)) continue;
    // Preserve shared photos and snapshots used by orders and conditional sales.
    const references = await Promise.all([
      prisma.productImage.count({ where: { url } }),
      prisma.orderItem.count({ where: { imageUrl: url } }),
      prisma.conditionalItem.count({ where: { imageUrl: url } }),
      prisma.category.count({ where: { imageUrl: url } }),
      prisma.store.count({ where: { logoUrl: url } }),
      prisma.brand.count({ where: { logoUrl: url } }),
    ]);
    if (references.every((count) => count === 0)) await removeProductImage(url);
  }
}

export async function safelyDeleteUnusedProductImages(urls: string[]): Promise<void> {
  try {
    await deleteUnusedProductImages(urls);
  } catch (error) {
    // A committed product save must not be reported as failed because cleanup failed.
    console.error("[product-images] Limpeza pendente; será tentada novamente.", error);
  }
}

export async function cleanupProductImages(): Promise<void> {
  await deleteUnusedProductImages(await staleProductImages());
}
