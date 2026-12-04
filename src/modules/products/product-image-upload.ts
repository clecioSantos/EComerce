import { MAX_PRODUCT_GALLERY_BYTES, MAX_PRODUCT_IMAGES } from "@/lib/product-image-path";
import { MAX_PRODUCT_IMAGE_BYTES, saveProductImage } from "@/lib/product-image-storage";
import type { ProductImageInput } from "./schemas";

export async function persistProductGallery(
  images: ProductImageInput[],
  data: FormData | undefined,
  uploaded: string[],
): Promise<ProductImageInput[]> {
  if (images.length > MAX_PRODUCT_IMAGES)
    throw new Error(`Use até ${MAX_PRODUCT_IMAGES} fotos por produto.`);
  const keys = new Set<string>();
  const files = new Map<string, File>();
  let total = 0;
  for (const image of images) {
    if (!image.uploadKey) continue;
    if (keys.has(image.uploadKey)) throw new Error("Arquivo de imagem repetido.");
    keys.add(image.uploadKey);
    const entries = data?.getAll(`image:${image.uploadKey}`) ?? [];
    const file = entries[0];
    if (
      entries.length !== 1 ||
      !(file instanceof File) ||
      !file.size ||
      file.size > MAX_PRODUCT_IMAGE_BYTES
    ) {
      throw new Error("Selecione um arquivo válido de até 5 MB para cada foto.");
    }
    total += file.size;
    files.set(image.uploadKey, file);
  }
  if (total > MAX_PRODUCT_GALLERY_BYTES)
    throw new Error("Envie até 20 MB de novas fotos por vez.");
  const primaryIndex = Math.max(
    0,
    images.findIndex((image) => image.isPrimary),
  );
  const result: ProductImageInput[] = [];
  for (const [position, image] of images.entries()) {
    let url = image.url;
    if (image.uploadKey) {
      url = await saveProductImage(files.get(image.uploadKey)!);
      uploaded.push(url);
    }
    result.push({
      ...image,
      url,
      uploadKey: undefined,
      position,
      isPrimary: position === primaryIndex,
    });
  }
  return result;
}
