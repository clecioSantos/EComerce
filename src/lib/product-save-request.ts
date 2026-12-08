import type { AdminActionResult } from "@/modules/admin/admin.actions";

function transportMessage(status: number) {
  if (status === 401) return "Sua sessão expirou. Entre novamente para salvar o produto.";
  if (status === 403)
    return "A hospedagem bloqueou o envio. Tente enviar uma foto por vez.";
  if (status === 413)
    return "As fotos excederam o limite de envio da hospedagem. Envie menos fotos por vez.";
  if (status === 408 || status === 504)
    return "O servidor demorou para responder. Confira a lista de produtos antes de tentar novamente.";
  return "O servidor não confirmou o salvamento. Confira a lista de produtos antes de tentar novamente.";
}

/** Plain HTTP avoids stale action references and retains useful HTTP errors. Never auto-retry a save. */
export async function submitProduct(
  operation: "create" | "update",
  product: unknown,
  data: FormData,
): Promise<AdminActionResult> {
  let response: Response;
  try {
    data.set("operation", operation);
    data.set("product", JSON.stringify(product));
    response = await fetch("/api/admin/products", {
      method: "POST",
      body: data,
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
  } catch {
    return {
      ok: false,
      error:
        "O envio foi interrompido antes da confirmação. Confira sua conexão e a lista de produtos antes de tentar novamente.",
    };
  }
  try {
    const result: unknown = await response.json();
    if (result && typeof result === "object" && "ok" in result) {
      if (
        response.ok &&
        result.ok === true &&
        "id" in result &&
        typeof result.id === "string"
      )
        return { ok: true, id: result.id };
      if (
        result.ok === false &&
        "error" in result &&
        typeof result.error === "string" &&
        result.error.trim()
      )
        return { ok: false, error: result.error };
    }
  } catch {
    /* Proxies may return an HTML error page instead of JSON. */
  }
  return { ok: false, error: transportMessage(response.status) };
}
