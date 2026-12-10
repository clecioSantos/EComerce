// @vitest-environment node
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/lib/auth/dal", () => ({ requireAdmin: mocks.guard }));
vi.mock("@/modules/admin/admin.actions", () => ({
  createProductAction: mocks.create,
  updateProductAction: mocks.update,
}));
vi.mock("@/lib/logger", () => ({
  logger: { info: mocks.info, warn: mocks.warn, error: mocks.error },
}));
import { POST } from "@/app/api/admin/products/route";
const origin = "https://loja.example";
const product = {
  name: "Produto com foto",
  productTypeId: "roupas",
  basePrice: 10,
  variants: [{ sku: "TEST-1", attributeValueIds: [] }],
  images: [{ url: "", uploadKey: "front", isPrimary: true }],
};
function form(operation = "create", payload: unknown = product) {
  const data = new FormData();
  data.set("operation", operation);
  data.set("product", JSON.stringify(payload));
  data.set("image:front", new File(["photo"], "photo.jpg", { type: "image/jpeg" }));
  return data;
}
function request(data: BodyInit = form(), headers: Record<string, string> = {}) {
  return new Request(origin + "/api/admin/products", {
    method: "POST",
    headers: { Origin: origin, ...headers },
    body: data,
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", origin);
  mocks.guard.mockResolvedValue({ id: "admin" });
  mocks.create.mockResolvedValue({ ok: true, id: "new" });
  mocks.update.mockResolvedValue({ ok: true, id: "existing" });
});
afterEach(() => vi.unstubAllEnvs());
describe("envio HTTP de produtos", () => {
  it("preserva o arquivo e os vínculos ao cadastrar sem Next-Action", async () => {
    const input = request();
    expect(input.headers.has("next-action")).toBe(false);
    const response = await POST(input);
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ok: true, id: "new" });
    const [payload, data] = mocks.create.mock.calls[0];
    expect(payload.images[0]).toMatchObject({ uploadKey: "front", isPrimary: true });
    const photo = data.get("image:front") as File;
    expect(await photo.text()).toBe("photo");
    expect(photo.type).toBe("image/jpeg");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBeTruthy();
  });
  it("usa a mesma persistência para atualizar e encaminha o erro de validação", async () => {
    const update = {
      id: "existing",
      name: "Produto",
      basePrice: 10,
      variants: [{ id: "variant", sku: "SKU" }],
    };
    let response = await POST(request(form("update", update)));
    expect(await response.json()).toEqual({ ok: true, id: "existing" });
    expect(mocks.update).toHaveBeenCalledOnce();
    mocks.update.mockResolvedValueOnce({ ok: false, error: "SKU já cadastrado." });
    response = await POST(request(form("update", update)));
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: "SKU já cadastrado." });
  });
  it.each([
    ["UNAUTHENTICATED", 401],
    ["FORBIDDEN", 403],
  ])("rejeita %s antes de ler arquivos", async (reason, status) => {
    mocks.guard.mockRejectedValueOnce(new Error(reason));
    const input = request();
    expect((await POST(input)).status).toBe(status);
    expect(input.bodyUsed).toBe(false);
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it.each(["https://evil.example", "null", ""])(
    "bloqueia origem externa ou ausente: %s",
    async (value) => {
      const input = request(form(), { Origin: value });
      expect((await POST(input)).status).toBe(403);
      expect(input.bodyUsed).toBe(false);
      expect(mocks.guard).not.toHaveBeenCalled();
    },
  );
  it("aceita a origem pública quando a hospedagem encaminha a URL interna", async () => {
    const input = new Request("http://localhost:3000/api/admin/products", {
      method: "POST",
      headers: { Origin: origin },
      body: form(),
    });
    expect((await POST(input)).status).toBe(201);
  });
  it("devolve mensagem de SKU em português sem persistir arquivos inválidos", async () => {
    const response = await POST(
      request(form("create", { ...product, variants: [{ sku: "X".repeat(81) }] })),
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      error: "Variação 1: O SKU deve ter no máximo 80 caracteres.",
    });
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("rejeita JSON inválido e multipart incompleto sem chamar a persistência", async () => {
    const data = form();
    data.set("product", "{");
    expect((await POST(request(data))).status).toBe(400);
    expect(
      (
        await POST(
          request("incomplete", {
            "content-type": "multipart/form-data; boundary=boundary",
          }),
        )
      ).status,
    ).toBe(400);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("recusa o tamanho declarado antes da leitura e limita corpos sem Content-Length", async () => {
    const input = request(form(), { "content-length": String(23 * 1024 * 1024) });
    expect((await POST(input)).status).toBe(413);
    expect(input.bodyUsed).toBe(false);
    const oversized = request(new Uint8Array(22 * 1024 * 1024 + 1), {
      "content-type": "multipart/form-data; boundary=test",
    });
    expect(oversized.headers.has("content-length")).toBe(false);
    expect((await POST(oversized)).status).toBe(413);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("recebe três arquivos de 4 MB completos", async () => {
    const data = form();
    data.delete("image:front");
    for (let i = 0; i < 3; i++)
      data.set(
        "image:" + i,
        new File([new Uint8Array(4 * 1024 * 1024)], i + ".jpg", { type: "image/jpeg" }),
      );
    expect((await POST(request(data))).status).toBe(201);
    const sent = mocks.create.mock.calls[0][1] as FormData;
    for (let i = 0; i < 3; i++)
      expect((sent.get("image:" + i) as File).size).toBe(4 * 1024 * 1024);
  });
  it("identifica falhas inesperadas sem expor detalhes internos", async () => {
    mocks.create.mockRejectedValueOnce(new Error("private details"));
    const response = await POST(request());
    expect(response.status).toBe(500);
    const result = await response.json();
    expect(result.error).toContain("Referência:");
    expect(result.error).not.toContain("private details");
    expect(mocks.error).toHaveBeenCalledWith(
      expect.objectContaining({ event: "PRODUCT_SAVE_HTTP_FAILED", stage: "save" }),
    );
  });
});
