import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PurchaseReceiptForm } from "./purchase-receipt-form";
const mocks = vi.hoisted(() => ({ receive: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/modules/operations/operations.actions", () => ({
  purchaseAction: mocks.receive,
}));
vi.mock("./product-basket", () => ({
  ProductBasket: ({ onChange }: { onChange: (lines: unknown[]) => void }) => (
    <button
      type="button"
      onClick={() =>
        onChange([
          { id: "pants", quantity: 2, purchaseCost: "" },
          { id: "ignored", quantity: 0, purchaseCost: "" },
        ])
      }
    >
      Selecionar produto sem custo
    </button>
  ),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("não exige nem seleciona fornecedor automaticamente", () => {
  render(
    <PurchaseReceiptForm
      suppliers={[{ id: "supplier", name: "Fornecedor cadastrado" }]}
    />,
  );
  fireEvent.click(screen.getByText("Vincular fornecedor (opcional)"));
  expect(screen.getByLabelText("Fornecedor (opcional)")).not.toBeRequired();
  expect(screen.getByLabelText("Fornecedor (opcional)")).toHaveValue("");
});
it("conclui com produto e quantidade sem custo, frete, nota, fornecedor ou confirmação adicional", async () => {
  mocks.receive.mockResolvedValue({ ok: true, number: "ENT-TEST" });
  render(<PurchaseReceiptForm suppliers={[]} />);
  expect(screen.getByRole("button", { name: "Concluir recebimento" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Selecionar produto sem custo" }));
  fireEvent.click(screen.getByRole("button", { name: "Concluir recebimento" }));
  await waitFor(() => expect(mocks.receive).toHaveBeenCalledOnce());
  expect(mocks.receive).toHaveBeenCalledWith(
    expect.objectContaining({
      supplierId: "",
      invoice: "",
      notes: "",
      freight: undefined,
      items: [{ variantId: "pants", quantity: 2, unitCost: null }],
    }),
  );
});
