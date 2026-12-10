import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import { calculatePricing } from "@/modules/pricing/engine";
const m = vi.hoisted(() => ({ place: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: m.push, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/modules/checkout/checkout.actions", () => ({ placeOrderAction: m.place }));
vi.mock("@/modules/customers/address.actions", () => ({ createAddressAction: vi.fn() }));
vi.mock("@/modules/payments/cards.actions", () => ({ saveCardAction: vi.fn() }));
vi.mock("@/modules/gift-cards/gift-card.actions", () => ({ validateCheckoutGiftCardAction: vi.fn() }));
vi.mock("./use-installments", () => ({
  useInstallments: () => ({ quotes: [], loading: false, hint: "", refresh: vi.fn() }),
}));
import { CheckoutForm } from "./checkout-form";
const props = {
  cart: { id: "cart", currency: "BRL", items: [], itemCount: 1, subtotal: 100 },
  pricing: calculatePricing({
    lines: [{ id: "line", productId: "product", unitPrice: 100, quantity: 1 }],
  }),
  couponCode: null,
  addresses: [],
  savedCards: [],
  canSaveAddress: true,
  defaultCustomer: {
    name: "Carolina Simões",
    email: "admin@ecommerce.local",
    phone: "51999999999",
  },
  paymentProvider: "mock",
  mercadoPagoEnvironment: "sandbox" as const,
  mercadoPagoPublicKey: null,
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
it("cliente autenticado não recebe campo de e-mail nem validação do preenchimento automático", () => {
  const { container } = render(<CheckoutForm {...props} />);
  expect(screen.queryByLabelText("E-mail", { exact: true })).not.toBeInTheDocument();
  expect(container.querySelector('input[type="email"]')).toBeNull();
  expect(screen.getByLabelText("Nome completo")).toHaveValue("Carolina Simões");
  expect(screen.getByLabelText("Telefone")).toHaveValue("51999999999");
});
it("compra sem login mantém o campo de e-mail editável e obrigatório", () => {
  render(<CheckoutForm {...props} canSaveAddress={false} />);
  const email = screen.getByLabelText("E-mail", { exact: true });
  expect(email).toBeRequired();
  expect(email).not.toHaveAttribute("readonly");
});
it("envia checkout autenticado sem e-mail no payload", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue({
        ok: true,
        json: async () => ({
          ok: true,
          options: [
            {
              id: "fixed-standard",
              provider: "fixed",
              label: "Entrega padrão",
              price: 10,
              currency: "BRL",
            },
          ],
        }),
      }),
  );
  m.place.mockResolvedValue({
    ok: true,
    orderId: "order",
    orderNumber: "ORD-1",
    paymentStatus: "PAID",
    payment: null,
  });
  const { container } = render(<CheckoutForm {...props} />);
  for (const [name, value] of [
    ["Destinatário", "Carolina"],
    ["Endereço", "Rua Teste 123"],
    ["Cidade", "Porto Alegre"],
    ["Estado", "RS"],
    ["CEP", "90010000"],
  ])
    fireEvent.change(screen.getByLabelText(name, { exact: true }), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Calcular frete" }));
  await screen.findByText(/Entrega padrão/);
  fireEvent.click(screen.getByRole("button", { name: /Entrega padrão/ }));
  fireEvent.submit(container.querySelector("form")!);
  await waitFor(() => expect(m.place).toHaveBeenCalledOnce());
  expect(m.place.mock.calls[0][0].customer).toEqual({
    name: "Carolina Simões",
    phone: "51999999999",
  });
});
