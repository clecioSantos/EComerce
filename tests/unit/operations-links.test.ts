// @vitest-environment node
import { beforeEach, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({ user: vi.fn(), claim: vi.fn(), cancel: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ NEXT_PUBLIC_SITE_URL: "https://loja.example.test" }),
}));
vi.mock("@/lib/auth/dal", () => ({ getCurrentUser: m.user }));
vi.mock("@/modules/operations/assisted-sales.service", () => ({
  claimAssistedSale: m.claim,
}));
vi.mock("@/modules/operations/notifications.service", () => ({
  cancelRestockByToken: m.cancel,
}));
vi.mock("@/modules/cart/cart.service", () => ({ CART_COOKIE: "cart_session" }));
import { GET, POST } from "@/app/venda/[token]/route";
import {
  GET as cancelGet,
  POST as cancelPost,
} from "@/app/avisos/cancelar/[token]/route";
const token = "a".repeat(64),
  params = { params: Promise.resolve({ token }) };
beforeEach(() => {
  vi.resetAllMocks();
  m.user.mockResolvedValue({ id: "owner" });
  m.claim.mockResolvedValue({ orderId: null, sessionToken: "reserved-cart" });
});
it("prévia GET não vincula reserva nem cancela inscrições", async () => {
  const r = await GET(new Request(`https://loja.example.test/venda/${token}`), params);
  expect(r.status).toBe(200);
  expect(r.headers.get("referrer-policy")).toBe("strict-origin");
  await cancelGet(
    new Request(`https://loja.example.test/avisos/cancelar/${token}`),
    params,
  );
  expect(m.user).not.toHaveBeenCalled();
  expect(m.claim).not.toHaveBeenCalled();
  expect(m.cancel).not.toHaveBeenCalled();
});
it("aceita origem pública atrás de proxy e redireciona ao domínio configurado", async () => {
  const r = await POST(
    new Request(`http://127.0.0.1:3000/venda/${token}`, {
      method: "POST",
      headers: { origin: "https://loja.example.test" },
    }),
    params,
  );
  expect(r.status).toBe(303);
  expect(r.headers.get("location")).toBe("https://loja.example.test/checkout");
  expect(r.headers.get("set-cookie")).toContain("HttpOnly");
  expect(m.claim).toHaveBeenCalledWith(token, "owner");
});
it("rejeita POST de origem externa sem executar alterações", async () => {
  const req = new Request(`https://loja.example.test/venda/${token}`, {
    method: "POST",
    headers: { origin: "https://evil.example" },
  });
  expect((await POST(req, params)).status).toBe(403);
  expect((await cancelPost(req, params)).status).toBe(403);
  expect(m.claim).not.toHaveBeenCalled();
  expect(m.cancel).not.toHaveBeenCalled();
});
it("pede login antes de consumir o link", async () => {
  m.user.mockResolvedValue(null);
  const r = await POST(
    new Request(`http://127.0.0.1:3000/venda/${token}`, {
      method: "POST",
      headers: { origin: "https://loja.example.test" },
    }),
    params,
  );
  expect(r.headers.get("location")).toContain(
    "https://loja.example.test/login?callbackUrl=",
  );
  expect(m.claim).not.toHaveBeenCalled();
});
