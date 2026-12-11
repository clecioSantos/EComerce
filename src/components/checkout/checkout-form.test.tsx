import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import { calculatePricing } from "@/modules/pricing/engine";
const m = vi.hoisted(() => ({ place: vi.fn(), push: vi.fn(), clearGift: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: m.push, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/modules/checkout/checkout.actions", () => ({ placeOrderAction: m.place }));
vi.mock("@/modules/customers/address.actions", () => ({ createAddressAction: vi.fn() }));
vi.mock("@/modules/payments/cards.actions", () => ({ saveCardAction: vi.fn() }));
vi.mock("@/modules/gift-cards/gift-card.actions", () => ({
  validateCheckoutGiftCardAction: vi.fn(),
}));
vi.mock("@/modules/gift-cards/selection.actions", () => ({
  clearGiftCardSelectionAction: m.clearGift,
}));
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
it("aplica o cartão selecionado pelo link e permite removê-lo", async () => {
  render(<CheckoutForm {...props} initialGiftCard={{ token: "a".repeat(64), code: "ABCD2345EF", amount: 15000 }} />);
  expect(screen.getByText(/Cartão de .* aplicado/)).toBeInTheDocument();
  expect(screen.getByDisplayValue("ABCD2345EF")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Remover" }));
  await waitFor(() => expect(m.clearGift).toHaveBeenCalledOnce());
  expect(screen.queryByText(/Cartão de .* aplicado/)).not.toBeInTheDocument();
  expect(screen.queryByDisplayValue("ABCD2345EF")).not.toBeInTheDocument();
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
it("compra só de cartões usa entrega digital e não exige endereço nem cotação de frete", async () => {
  const cart = {
    ...props.cart,
    items: [
      {
        id: "gift-line",
        productId: "",
        variantId: "",
        productName: "Cartão de presente",
        productSlug: "",
        variantName: null,
        sku: "GIFT-CARD",
        unitPrice: 100,
        compareAtPrice: null,
        quantity: 1,
        lineTotal: 100,
        image: null,
        attributes: [],
        availableStock: null,
        allowBackorder: true,
        giftCardAmount: 10000,
      },
    ],
  };
  m.place.mockResolvedValue({
    ok: true,
    orderId: "order",
    paymentStatus: "PAID",
    payment: null,
  });
  const { container } = render(<CheckoutForm {...props} cart={cart} />);
  expect(screen.queryByLabelText("Endereço", { exact: true })).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Calcular frete" }),
  ).not.toBeInTheDocument();
  expect(screen.getByText(/Entrega digital, sem frete/)).toBeInTheDocument();
  fireEvent.submit(container.querySelector("form")!);
  await waitFor(() => expect(m.place).toHaveBeenCalledOnce());
  expect(m.place.mock.calls[0][0]).toMatchObject({
    shippingAddress: null,
    shippingOptionId: "digital",
    paymentMethod: "PIX",
  });
});
it("envia checkout autenticado sem e-mail no payload", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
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
