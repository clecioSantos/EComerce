import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, lstat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { PRODUCT_IMAGE_PREFIX, productImageFilename } from "./product-image-path";

export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;

export function productImageDirectory(): string {
  const configured = process.env.PRODUCT_IMAGES_DIR;
  if (configured && !path.isAbsolute(configured)) {
    throw new Error("PRODUCT_IMAGES_DIR deve ser um caminho absoluto.");
  }
  if (!configured && process.env.NODE_ENV === "production") {
    throw new Error(
      "Configure PRODUCT_IMAGES_DIR com uma pasta persistente da hospedagem.",
    );
  }
  return configured || path.resolve(".data/product-images");
}

function imagePath(url: string): string {
  const filename = productImageFilename(url);
  if (!filename) throw new Error("Imagem inválida.");
  return path.join(productImageDirectory(), filename);
}

export async function saveProductImage(file: File): Promise<string> {
  if (!file.size || file.size > MAX_PRODUCT_IMAGE_BYTES) {
    throw new Error("Selecione uma imagem de até 5 MB.");
  }
  if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type)) {
    throw new Error("Use uma imagem JPG, PNG, WebP ou AVIF.");
  }
  let bytes: Buffer;
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), {
      limitInputPixels: 16_000_000,
    });
    const metadata = await image.metadata();
    if (
      !["jpeg", "png", "webp", "avif", "heif"].includes(metadata.format ?? "") ||
      (metadata.pages ?? 1) > 1
    ) {
      throw new Error("Unsupported image");
    }
    bytes = await image
      .rotate()
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new Error(
      "Imagem inválida ou muito grande. Use uma foto de até 16 megapixels.",
    );
  }
  const url = PRODUCT_IMAGE_PREFIX + randomUUID() + ".webp";
  await mkdir(productImageDirectory(), { recursive: true });
  await writeFile(imagePath(url), bytes, { flag: "wx" });
  return url;
}

export async function readProductImage(url: string): Promise<Buffer> {
  const file = imagePath(url);
  const info = await lstat(file);
  if (!info.isFile() || info.size > MAX_PRODUCT_IMAGE_BYTES)
    throw new Error("Imagem inválida.");
  return readFile(file);
}

export async function removeProductImage(url: string): Promise<void> {
  if (!productImageFilename(url)) return;
  try {
    await unlink(imagePath(url));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

// The grace period protects in-flight saves and allows recovery after a process crash.
export async function staleProductImages(now = Date.now()): Promise<string[]> {
  const root = productImageDirectory();
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const result: string[] = [];
  for (const entry of entries) {
    const url = PRODUCT_IMAGE_PREFIX + entry.name;
    if (!entry.isFile() || !productImageFilename(url)) continue;
    const info = await lstat(path.join(root, entry.name));
    if (now - info.mtimeMs > 24 * 60 * 60 * 1000) result.push(url);
  }
  return result;
}
