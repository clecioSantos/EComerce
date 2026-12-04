import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { calculatePricing } from "@/modules/pricing/engine";
import { InStoreSaleForm } from "./in-store-sale-form";
import type { SaleVariant } from "@/modules/sales/sales.service";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  quote: vi.fn(),
  search: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock("@/modules/sales/sales.actions", () => ({
  createInStoreSaleAction: mocks.create,
  quoteInStoreSaleAction: mocks.quote,
  searchSaleVariantsAction: mocks.search,
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const item: SaleVariant = {
  id: "blue-m",
  productId: "shirt",
  name: "Blusa",
  variantName: "Cor: Azul · Tamanho: M",
  sku: "BLUE-M",
  unitPrice: 100,
  currency: "BRL",
  categoryId: null,
  available: 3,
  image: null,
  attributes: [],
};

describe("formulário de venda presencial", () => {
  it("exige os totais e a confirmação presencial e mantém a mesma chave ao repetir após falha de rede", async () => {
    mocks.quote.mockResolvedValue({
      ok: true,
      quote: {
        lines: [{ ...item, quantity: 1 }],
        currency: "BRL",
        pricing: calculatePricing({
          lines: [
            { id: item.id, productId: item.productId, unitPrice: 100, quantity: 1 },
          ],
        }),
      },
    });
    mocks.create
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({
        ok: true,
        orderId: "sale-1",
        number: "ORD-1",
        status: "DELIVERED",
      });
    render(<InStoreSaleForm initialVariants={[item]} />);
    const complete = screen.getByRole("button", { name: "Concluir venda presencial" });
    expect(complete).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Adicionar Blusa/ }));
    await screen.findByText("Total recebido presencialmente");
    expect(complete).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(complete);
    await screen.findByRole("alert");
    fireEvent.click(
      await screen.findByRole("button", { name: "Concluir venda presencial" }),
    );
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/admin/pedidos/sale-1"));
    expect(mocks.create).toHaveBeenCalledTimes(2);
    expect(mocks.create.mock.calls[0][0].idempotencyKey).toBe(
      mocks.create.mock.calls[1][0].idempotencyKey,
    );
    expect(mocks.create.mock.calls[1][0]).toMatchObject({
      expectedTotal: 100,
      items: [{ variantId: "blue-m", quantity: 1 }],
    });
  });
});
