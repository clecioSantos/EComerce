// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { submitProduct } from "@/lib/product-save-request";
const fetchMock = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());
describe("envio do formulário de produto", () => {
  it("envia JSON e arquivos em multipart comum sem referência de Server Action", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ ok: true, id: "product" }, { status: 201 }),
    );
    const data = new FormData();
    data.set("image:front", new File(["photo"], "photo.jpg", { type: "image/jpeg" }));
    expect(await submitProduct("create", { name: "Produto" }, data)).toEqual({
      ok: true,
      id: "product",
    });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/admin/products");
    expect(options.credentials).toBe("same-origin");
    expect(options.method).toBe("POST");
    expect(options.headers["Next-Action"]).toBeUndefined();
    expect(options.headers["Content-Type"]).toBeUndefined();
    expect(JSON.parse(options.body.get("product"))).toEqual({ name: "Produto" });
    expect(options.body.get("operation")).toBe("create");
    expect(await options.body.get("image:front").text()).toBe("photo");
  });
  it("mantém a mensagem recebida em JSON", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ ok: false, error: "Foto inválida." }, { status: 422 }),
    );
    expect(await submitProduct("update", {}, new FormData())).toEqual({
      ok: false,
      error: "Foto inválida.",
    });
  });
  it.each([
    [401, "Sua sessão expirou"],
    [403, "bloqueou o envio"],
    [413, "limite de envio da hospedagem"],
    [504, "demorou para responder"],
  ])(
    "explica respostas HTTP %i mesmo quando a hospedagem retorna HTML",
    async (status, message) => {
      fetchMock.mockResolvedValueOnce(
        new Response("<html>proxy error</html>", {
          status,
          headers: { "Content-Type": "text/html" },
        }),
      );
      const result = await submitProduct("create", {}, new FormData());
      expect(result.ok).toBe(false);
      expect(result.error).toContain(message);
      expect(fetchMock).toHaveBeenCalledOnce();
    },
  );
  it("não repete automaticamente um envio interrompido e mantém as fotos", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const data = new FormData();
    data.set("image:front", new File(["photo"], "photo.jpg"));
    const result = await submitProduct("create", {}, data);
    expect(result.error).toContain("antes da confirmação");
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(await (data.get("image:front") as File).text()).toBe("photo");
  });
  it("não considera uma página HTML de sucesso como produto salvo", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<html>login</html>"));
    const result = await submitProduct("create", {}, new FormData());
    expect(result.ok).toBe(false);
    expect(result.error).toContain("Confira a lista de produtos");
  });
});
