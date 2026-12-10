import { randomUUID } from "node:crypto";
import { requireAdmin } from "@/lib/auth/dal";
import { logger } from "@/lib/logger";
import { createProductAction, updateProductAction } from "@/modules/admin/admin.actions";
import { createProductSchema, updateProductSchema } from "@/modules/products/schemas";

export const runtime = "nodejs";
const MAX_BODY_BYTES = 22 * 1024 * 1024;

class ProductRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const allowed = new Set([new URL(request.url).origin]);
    if (process.env.NEXT_PUBLIC_SITE_URL)
      allowed.add(new URL(process.env.NEXT_PUBLIC_SITE_URL).origin);
    return allowed.has(new URL(origin).origin);
  } catch {
    return false;
  }
}

async function readProductForm(request: Request) {
  const type = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data(?:;|$)/i.test(type))
    throw new ProductRequestError(
      415,
      "Envie os dados do produto e as fotos pelo formulário.",
    );
  const declared = request.headers.get("content-length");
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > MAX_BODY_BYTES))
    throw new ProductRequestError(413, "Envie até 20 MB de fotos por vez.");
  if (!request.body) throw new ProductRequestError(400, "O envio do produto está vazio.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new ProductRequestError(413, "Envie até 20 MB de fotos por vez.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return await new Response(body, { headers: { "content-type": type } }).formData();
  } catch {
    throw new ProductRequestError(
      400,
      "O envio das fotos chegou incompleto. Selecione as fotos novamente.",
    );
  }
}

/** Stable multipart endpoint: no deployment-specific Server Action ID in the browser. */
export async function POST(request: Request) {
  const requestId = randomUUID();
  const respond = (body: object, status: number) =>
    Response.json(body, {
      status,
      headers: { "Cache-Control": "no-store", "x-request-id": requestId },
    });
  let stage = "authorization";
  try {
    if (!sameOrigin(request))
      return respond(
        {
          ok: false,
          error: "Origem do envio inválida. Abra o administrativo pelo endereço da loja.",
        },
        403,
      );
    await requireAdmin(); // Check permission before buffering any uploaded bytes.
    stage = "body";
    const data = await readProductForm(request);
    const operation = data.get("operation");
    const product = data.get("product");
    if ((operation !== "create" && operation !== "update") || typeof product !== "string")
      throw new ProductRequestError(
        400,
        "Os dados do produto não foram recebidos. Reabra o cadastro.",
      );
    let payload: unknown;
    try {
      payload = JSON.parse(product);
    } catch {
      throw new ProductRequestError(
        400,
        "Os dados do produto chegaram incompletos. Tente novamente.",
      );
    }
    stage = "validation";
    const parsed = (
      operation === "create" ? createProductSchema : updateProductSchema
    ).safeParse(payload);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const index = issue?.path[0] === "variants" ? issue.path[1] : undefined;
      const error =
        typeof index === "number"
          ? `Variação ${index + 1}: ${issue.message}`
          : issue?.message;
      return respond({ ok: false, error: error ?? "Confira os dados do produto." }, 422);
    }
    const files = [...data.values()].filter(
      (value): value is File => value instanceof File,
    );
    logger.info({
      event: "PRODUCT_SAVE_RECEIVED",
      requestId,
      operation,
      photoCount: files.length,
      photoBytes: files.reduce((sum, file) => sum + file.size, 0),
    });
    stage = "save";
    // Reuse validation, permission checks, image cleanup and product persistence.
    const result =
      operation === "create"
        ? await createProductAction(createProductSchema.parse(parsed.data), data)
        : await updateProductAction(parsed.data, data);
    if (!result.ok) logger.warn({ event: "PRODUCT_SAVE_REJECTED", requestId, operation });
    else
      logger.info({
        event: "PRODUCT_SAVE_COMPLETED",
        requestId,
        operation,
        productId: result.id,
      });
    return respond(result, result.ok ? (operation === "create" ? 201 : 200) : 422);
  } catch (error) {
    if (error instanceof ProductRequestError)
      return respond({ ok: false, error: error.message }, error.status);
    if (error instanceof Error && error.message === "UNAUTHENTICATED")
      return respond(
        {
          ok: false,
          error: "Sua sessão expirou. Entre novamente para salvar o produto.",
        },
        401,
      );
    if (error instanceof Error && error.message === "FORBIDDEN")
      return respond({ ok: false, error: "Acesso restrito a administradores." }, 403);
    logger.error({
      event: "PRODUCT_SAVE_HTTP_FAILED",
      requestId,
      stage,
      errorName: error instanceof Error ? error.name : "unknown",
    });
    return respond(
      {
        ok: false,
        error: `Não foi possível concluir o salvamento no servidor. Referência: ${requestId.slice(0, 8)}.`,
      },
      500,
    );
  }
}
