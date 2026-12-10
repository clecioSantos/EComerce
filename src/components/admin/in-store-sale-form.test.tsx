import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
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
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("@/modules/operations/operations.actions", () => ({
  searchContactsAction: vi.fn().mockResolvedValue({ ok: true, contacts: [] }),
}));
vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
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
    mocks.create.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce({
      ok: true,
      orderId: "sale-1",
      number: "ORD-1",
      status: "DELIVERED",
    });
    render(<InStoreSaleForm initialVariants={[item]} />);
    const complete = screen.getByRole("button", { name: "Concluir venda presencial" });
    expect(complete).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Escolher opções de Blusa" }));
    const picker = await screen.findByRole("dialog", { name: "Adicionar Blusa" });
    fireEvent.click(within(picker).getByRole("button", { name: "Adicionar à venda" }));
    await screen.findByText("Total recebido presencialmente");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mocks.toastSuccess).toHaveBeenCalledWith(
      "Adicionado à venda",
      expect.objectContaining({
        description: "1× Blusa · Cor: Azul · Tamanho: M",
        action: expect.objectContaining({ label: "Ver venda" }),
      }),
    );
    expect(complete).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Forma de pagamento"), {
      target: { value: "PIX" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /Confirmo que/ }));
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
  it("mostra o produto uma vez e adiciona apenas a cor e tamanho escolhidos com a quantidade informada", async () => {
    const option = (
      id: string,
      colorId: string,
      color: string,
      size: string,
      available: number,
    ): SaleVariant => ({
      ...item,
      id,
      name: "Vestido",
      variantName: `Cor: ${color} · Tamanho: ${size}`,
      available,
      attributes: [
        { attributeId: "color", attributeName: "Cor", valueId: colorId, value: color },
        { attributeId: "size", attributeName: "Tamanho", valueId: size, value: size },
      ],
    });
    const variants = [
      option("black-p", "black", "Preto", "P", 0),
      option("black-m", "black", "Preto", "M", 3),
      option("white-p", "white", "Branco", "P", 2),
      option("white-m", "white", "Branco", "M", 0),
    ];
    mocks.quote.mockImplementation(async ({ items }) => {
      const lines = items.map((line: { variantId: string; quantity: number }) => ({
        ...variants.find((variant) => variant.id === line.variantId)!,
        quantity: line.quantity,
      }));
      return {
        ok: true,
        quote: {
          lines,
          currency: "BRL",
          pricing: calculatePricing({
            lines: lines.map((line: SaleVariant & { quantity: number }) => ({
              id: line.id,
              productId: line.productId,
              unitPrice: line.unitPrice,
              quantity: line.quantity,
            })),
          }),
        },
      };
    });
    render(<InStoreSaleForm initialVariants={variants} />);
    expect(
      screen.getAllByRole("button", { name: "Escolher opções de Vestido" }),
    ).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Escolher opções de Vestido" }));
    const dialog = await screen.findByRole("dialog", { name: "Adicionar Vestido" });
    expect(within(dialog).getByRole("button", { name: "M" })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Preto" }));
    expect(within(dialog).getByRole("button", { name: "P" })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "M" }));
    fireEvent.change(within(dialog).getByLabelText("Quantidade para adicionar"), {
      target: { value: "2" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Adicionar à venda" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mocks.quote).toHaveBeenLastCalledWith({
      items: [{ variantId: "black-m", quantity: 2 }],
    });
    expect(screen.getByText("Venda: 2 itens")).toBeVisible();
    expect(mocks.toastSuccess).toHaveBeenCalledWith(
      "Adicionado à venda",
      expect.objectContaining({ description: "2× Vestido · Cor: Preto · Tamanho: M" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Escolher opções de Vestido" }));
    const second = await screen.findByRole("dialog");
    fireEvent.click(within(second).getByRole("button", { name: "Preto" }));
    fireEvent.click(within(second).getByRole("button", { name: "M" }));
    expect(within(second).getByLabelText("Quantidade para adicionar")).toHaveAttribute(
      "max",
      "1",
    );
    fireEvent.click(within(second).getByRole("button", { name: "Branco" }));
    expect(
      within(second).getByRole("button", { name: "Adicionar à venda" }),
    ).toBeDisabled();
    expect(within(second).getByRole("button", { name: "M" })).toBeDisabled();
    fireEvent.click(within(second).getByRole("button", { name: "P" }));
    fireEvent.click(within(second).getByRole("button", { name: "Adicionar à venda" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mocks.quote).toHaveBeenLastCalledWith({
      items: [
        { variantId: "black-m", quantity: 2 },
        { variantId: "white-p", quantity: 1 },
      ],
    });
    expect(screen.getByText("Venda: 3 itens")).toBeVisible();
  });
  it("não confirma a adição se o servidor informar que o estoque foi utilizado", async () => {
    mocks.quote.mockResolvedValue({ ok: false, error: "Estoque insuficiente" });
    render(<InStoreSaleForm initialVariants={[item]} />);
    fireEvent.click(screen.getByRole("button", { name: "Escolher opções de Blusa" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Adicionar à venda" }));
    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith("Estoque insuficiente"),
    );
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeVisible();
    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Cancelar" })).toBeEnabled(),
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("Venda: 0 itens")).toBeVisible();
  });
});
