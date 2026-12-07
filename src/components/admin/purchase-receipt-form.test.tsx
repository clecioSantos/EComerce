import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import type { BasketLine } from "./product-basket";
const m = vi.hoisted(() => ({ purchase: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/modules/operations/operations.actions", () => ({
  purchaseAction: m.purchase,
}));
vi.mock("./product-basket", () => ({
  ProductBasket: ({ onChange }: { onChange: (v: BasketLine[]) => void }) => (
    <button
      type="button"
      onClick={() =>
        onChange([
          {
            id: "variant",
            productId: "product",
            name: "Blusa",
            variantName: "Única",
            sku: "B-1",
            unitPrice: 100,
            currency: "BRL",
            categoryId: null,
            available: 0,
            image: null,
            attributes: [],
            quantity: 2,
            purchaseCost: "20",
          },
        ])
      }
    >
      Adicionar peça de teste
    </button>
  ),
}));
import { PurchaseReceiptForm } from "./purchase-receipt-form";
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("recebe mercadorias sem fornecedores cadastrados", async () => {
  m.purchase.mockResolvedValue({ ok: true, id: "receipt", number: "ENT-TEST" });
  render(<PurchaseReceiptForm suppliers={[]} />);
  fireEvent.click(screen.getByText("Vincular fornecedor (opcional)"));
  expect(screen.getByLabelText("Fornecedor (opcional)")).not.toBeRequired();
  fireEvent.click(screen.getByRole("button", { name: "Adicionar peça de teste" }));
  fireEvent.click(screen.getByRole("checkbox", { name: /Conferi as peças/ }));
  expect(screen.getByRole("button", { name: "Concluir recebimento" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Concluir recebimento" }));
  await waitFor(() =>
    expect(m.purchase).toHaveBeenCalledWith(
      expect.objectContaining({
        supplierId: "",
        items: [{ variantId: "variant", quantity: 2, unitCost: 20 }],
      }),
    ),
  );
});
it("não vincula automaticamente um fornecedor quando existem cadastros", () => {
  render(
    <PurchaseReceiptForm
      suppliers={[{ id: "supplier", name: "Fornecedor cadastrado" }]}
    />,
  );
  fireEvent.click(screen.getByText("Vincular fornecedor (opcional)"));
  expect(screen.getByLabelText("Fornecedor (opcional)")).toHaveValue("");
});
