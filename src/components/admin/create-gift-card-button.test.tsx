import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ issue: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/modules/gift-cards/gift-card.actions", () => ({
  issueManualGiftCardAction: mocks.issue,
}));
import { CreateGiftCardButton } from "./create-gift-card-button";

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("opens the top-level issuance button, creates the selected amount and opens the PDF-ready card", async () => {
  mocks.issue.mockResolvedValue({ ok: true, token: "a".repeat(64) });
  render(<CreateGiftCardButton amounts={[5000, 10000]} />);
  fireEvent.click(screen.getByRole("button", { name: "Criar cartão de presente" }));
  await screen.findByRole("dialog");
  fireEvent.click(screen.getByRole("button", { name: /100,00/ }));
  fireEvent.change(
    screen.getByLabelText("Referência do pagamento presencial (opcional)"),
    { target: { value: "Recibo 123" } },
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Criar cartão sem cobrança online" }),
  );
  await waitFor(() =>
    expect(mocks.issue).toHaveBeenCalledWith({
      amount: 10000,
      paymentReference: "Recibo 123",
      issueKey: expect.any(String),
    }),
  );
  await waitFor(() =>
    expect(mocks.push).toHaveBeenCalledWith(`/admin/cartoes-presente/${"a".repeat(64)}`),
  );
});
it("accepts a manually entered value when no online denominations are configured", async () => {
  mocks.issue.mockResolvedValue({ ok: true, token: "b".repeat(64) });
  render(<CreateGiftCardButton amounts={[]} />);
  fireEvent.click(screen.getByRole("button", { name: "Criar cartão de presente" }));
  await screen.findByRole("dialog");
  fireEvent.change(screen.getByLabelText("Valor do cartão (R$)"), {
    target: { value: "75,50" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Criar cartão sem cobrança online" }),
  );
  await waitFor(() =>
    expect(mocks.issue).toHaveBeenCalledWith(expect.objectContaining({ amount: 7550 })),
  );
});
