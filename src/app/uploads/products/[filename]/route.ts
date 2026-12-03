import { PRODUCT_IMAGE_PREFIX, productImageFilename } from "@/lib/product-image-path";
import { readProductImage } from "@/lib/product-image-storage";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename } = await params;
  const url = PRODUCT_IMAGE_PREFIX + filename;
  if (!productImageFilename(url)) return new Response(null, { status: 404 });
  try {
    const bytes = await readProductImage(url);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "image/webp",
        "Content-Length": String(bytes.length),
        "Cache-Control": "public, max-age=86400, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT")
      console.error("[product-images] Leitura falhou.", error);
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
}
