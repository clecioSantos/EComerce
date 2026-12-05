// @vitest-environment node
import { beforeEach, it, expect, vi } from "vitest";
const calls = vi.hoisted(() => ({
  admin: vi.fn(),
  user: vi.fn(),
  update: vi.fn(),
  saved: vi.fn(),
  summary: vi.fn(),
  quotes: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({
  requireAdmin: calls.admin,
  getCurrentUser: calls.user,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { store: { update: calls.update }, savedCard: { findFirst: calls.saved } },
}));
vi.mock("@/modules/settings/appearance", () => ({
  PUBLIC_STOREFRONT_STORE_ID: "legacy-store",
}));
vi.mock("@/modules/checkout/checkout.service", () => ({
  getCheckoutSummary: calls.summary,
}));
vi.mock("@/modules/payments/installments.service", () => ({
  getCardInstallmentQuotes: calls.quotes,
}));
import {
  saveInstallmentSettingsAction,
  quoteInstallmentsAction,
} from "@/modules/payments/installments.actions";
import { defaultInstallmentSettings } from "@/modules/payments/installments";
import { checkoutOrderSchema } from "@/modules/orders/schemas";

it("checkout rejeita métodos não oferecidos, impedindo contornar as regras pelo débito", () => {
  const order = { customer: { name: "Local", email: "local@example.test" }, shippingAddress: { recipient: "Local", line1: "Rua Teste 123", city: "São Paulo", state: "SP", postalCode: "01000000", country: "BR" }, shippingOptionId: "fixed-standard", paymentMethod: "CREDIT_CARD" };
  expect(checkoutOrderSchema.safeParse(order).success).toBe(true);
  for (const paymentMethod of ["DEBIT_CARD", "WALLET", "OTHER"]) expect(checkoutOrderSchema.safeParse({ ...order, paymentMethod }).success).toBe(false);
});
beforeEach(() => {
  vi.resetAllMocks();
  calls.admin.mockResolvedValue({ id: "admin" });
  calls.user.mockResolvedValue({ id: "owner" });
});
it("somente administradores podem gravar regras", async () => {
  calls.admin.mockRejectedValue(new Error("FORBIDDEN"));
  expect((await saveInstallmentSettingsAction(defaultInstallmentSettings)).ok).toBe(
    false,
  );
  expect(calls.update).not.toHaveBeenCalled();
});
it("valida todas as regras antes de persistir", async () => {
  expect(
    (
      await saveInstallmentSettingsAction({
        ...defaultInstallmentSettings,
        maxInstallments: 100,
      })
    ).ok,
  ).toBe(false);
  expect(calls.update).not.toHaveBeenCalled();
  expect((await saveInstallmentSettingsAction(defaultInstallmentSettings)).ok).toBe(true);
  expect(calls.update).toHaveBeenCalledWith({
    where: { id: "legacy-store" },
    data: { installmentSettings: defaultInstallmentSettings },
  });
});
const input = {
  savedCardId: "another-users-card",
  shippingOptionId: "fixed-standard",
  postalCode: "01000000",
  couponCode: null,
};
it("não permite consultar cartão salvo pertencente a outra pessoa", async () => {
  calls.saved.mockResolvedValue(null);
  expect((await quoteInstallmentsAction(input)).ok).toBe(false);
  expect(calls.saved).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { id: input.savedCardId, userId: "owner", provider: "mercadopago" },
    }),
  );
  expect(calls.quotes).not.toHaveBeenCalled();
});
it("cotação usa o preço recalculado no servidor e não um valor enviado pelo navegador", async () => {
  calls.saved.mockResolvedValue({ firstSixDigits: "411111" });
  calls.summary.mockResolvedValue({
    selectedShipping: { id: "fixed-standard" },
    pricing: { grandTotal: 149.9 },
  });
  calls.quotes.mockResolvedValue([]);
  await quoteInstallmentsAction({ ...input, amount: 1 });
  expect(calls.quotes).toHaveBeenCalledWith(149.9, "411111");
});
