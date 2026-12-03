// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { PRODUCT_IMAGE_PREFIX, productImageFilename } from "@/lib/product-image-path";
import {
  productImageDirectory,
  saveProductImage,
  readProductImage,
  removeProductImage,
  staleProductImages,
} from "@/lib/product-image-storage";
import { productPreview } from "@/lib/product-preview";
import { GET } from "@/app/uploads/products/[filename]/route";

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.resolve("test-results-images-"));
  vi.stubEnv("PRODUCT_IMAGES_DIR", directory);
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

async function photo() {
  return new File(
    [
      new Uint8Array(
        await sharp({
          create: { width: 1800, height: 900, channels: 3, background: "red" },
        })
          .png()
          .toBuffer(),
      ),
    ],
    "photo.png",
    { type: "image/png" },
  );
}

describe("product image storage", () => {
  it("reencodes, serves and previews an uploaded image outside public", async () => {
    const url = await saveProductImage(await photo());
    expect(productImageFilename(url)).toBeTruthy();
    expect(await sharp(await readProductImage(url)).metadata()).toMatchObject({
      format: "webp",
      width: 1600,
      height: 800,
    });
    const response = await GET(new Request("https://shop.example" + url), {
      params: Promise.resolve({ filename: productImageFilename(url)! }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await response.arrayBuffer()).toHaveProperty(
      "byteLength",
      (await readProductImage(url)).length,
    );
    expect(await sharp(await productPreview(url)).metadata()).toMatchObject({
      format: "jpeg",
      width: 1200,
      height: 1200,
    });
    await removeProductImage(url);
    expect(
      (
        await GET(new Request("https://shop.example"), {
          params: Promise.resolve({ filename: productImageFilename(url)! }),
        })
      ).status,
    ).toBe(404);
  });

  it("rejects oversized files, empty files, SVGs and fake raster content without writing", async () => {
    for (const file of [
      new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.jpg", { type: "image/jpeg" }),
      new File([], "empty.jpg", { type: "image/jpeg" }),
      new File(["<svg/>"], "file.svg", { type: "image/svg+xml" }),
      new File(["<script>bad</script>"], "fake.jpg", { type: "image/jpeg" }),
    ])
      await expect(saveProductImage(file)).rejects.toThrow();
    expect(await readdir(directory)).toEqual([]);
  });

  it("rejects traversal and never deletes unmanaged files", async () => {
    await writeFile(path.join(directory, "keep.txt"), "keep");
    await removeProductImage(PRODUCT_IMAGE_PREFIX + "../keep.txt");
    await removeProductImage("https://external.example/photo.webp");
    await expect(
      readProductImage(PRODUCT_IMAGE_PREFIX + "../keep.txt"),
    ).rejects.toThrow();
    const response = await GET(new Request("https://shop.example"), {
      params: Promise.resolve({ filename: "../keep.txt" }),
    });
    expect(response.status).toBe(404);
    expect(await readdir(directory)).toEqual(["keep.txt"]);
  });

  it("collects only managed images older than 24 hours", async () => {
    const old = await saveProductImage(await photo());
    const recent = await saveProductImage(await photo());
    const time = new Date(Date.now() - 25 * 60 * 60 * 1000);
    await utimes(path.join(directory, productImageFilename(old)!), time, time);
    await writeFile(path.join(directory, "keep.txt"), "keep");
    expect(await staleProductImages()).toEqual([old]);
    expect(await readProductImage(recent)).toBeTruthy();
  });

  it("requires an absolute persistent directory in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PRODUCT_IMAGES_DIR", "");
    expect(() => productImageDirectory()).toThrow("persistente");
    vi.stubEnv("PRODUCT_IMAGES_DIR", "relative/path");
    expect(() => productImageDirectory()).toThrow("absoluto");
  });
});
