// @vitest-environment node
import { beforeEach, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({ user: vi.fn(), place: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ getCurrentUser: m.user }));
vi.mock("@/modules/checkout/checkout.service", () => ({ placeOrder: m.place }));
import { placeOrderAction } from "@/modules/checkout/checkout.actions";
import { MercadoPagoError } from "@/modules/payments/providers/mercadopago/errors";
const request = () => ({
  customer: { name: "Nome do formulário", phone: "51999999999" },
  shippingAddress: {
    recipient: "Destinatário",
    line1: "Rua Teste 123",
    city: "Porto Alegre",
    state: "RS",
    postalCode: "90010000",
    country: "BR",
  },
  shippingOptionId: "fixed-standard",
  paymentMethod: "PIX",
  idempotencyKey: "checkout-email-test",
});
beforeEach(() => {
  vi.resetAllMocks();
  m.user.mockResolvedValue({
    id: "owner",
    name: "Carolina Simões",
    email: "carolina@example.com",
    phone: "51988888888",
  });
  m.place.mockResolvedValue({
    orderId: "order",
    orderNumber: "ORD-1",
    paymentStatus: "PENDING",
    payment: null,
  });
});
it("conclui sem e-mail no formulário usando o cadastro autenticado", async () => {
  expect((await placeOrderAction(request())).ok).toBe(true);
  expect(m.place).toHaveBeenCalledWith(
    "owner",
    expect.objectContaining({
      customer: {
        name: "Carolina Simões",
        email: "carolina@example.com",
        phone: "51999999999",
      },
    }),
  );
});
it("explica a recusa do cadastro sem pedir um campo ausente no checkout", async () => {
  m.place.mockRejectedValue(
    new MercadoPagoError({
      kind: "validation",
      code: "invalid_payer_email",
      message: "payer.email must be a valid email",
    }),
  );
  const result = await placeOrderAction(request());
  expect(result.ok).toBe(false);
  expect(result.error).toContain("e-mail cadastrado na sua conta");
  expect(result.error).not.toContain("Informe um e-mail");
});
it("orienta o visitante a corrigir o e-mail do formulário se o provedor recusar", async () => {
  m.user.mockResolvedValue(null);
  m.place.mockRejectedValue(
    new MercadoPagoError({
      kind: "validation",
      message: "payer.email must be a valid email",
    }),
  );
  const result = await placeOrderAction({
    ...request(),
    customer: { ...request().customer, email: "guest@example.com" },
  });
  expect(result.ok).toBe(false);
  expect(result.error).toContain("Informe um e-mail válido");
});
it.each(["", "not-an-email", "admin@ecommerce.local", "another-buyer@example.com"])(
  "ignora e-mail recebido do navegador (%s) antes da validação",
  async (email) => {
    const input = request();
    expect(
      (await placeOrderAction({ ...input, customer: { ...input.customer, email } })).ok,
    ).toBe(true);
    expect(m.place.mock.calls[0][1].customer.email).toBe("carolina@example.com");
  },
);
it("valida endereço e frete mesmo com cliente cadastrado", async () => {
  expect((await placeOrderAction({ ...request(), shippingOptionId: "" })).ok).toBe(false);
  expect(m.place).not.toHaveBeenCalled();
});
it("continua exigindo e-mail válido somente para compra sem login", async () => {
  m.user.mockResolvedValue(null);
  expect((await placeOrderAction(request())).ok).toBe(false);
  expect(
    (
      await placeOrderAction({
        ...request(),
        customer: { ...request().customer, email: "invalid" },
      })
    ).ok,
  ).toBe(false);
  expect(m.place).not.toHaveBeenCalled();
  expect(
    (
      await placeOrderAction({
        ...request(),
        customer: { ...request().customer, email: "guest@example.com" },
      })
    ).ok,
  ).toBe(true);
  expect(m.place.mock.calls[0][0]).toBeNull();
});
