import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/modules/gift-cards/gift-card.actions", () => ({
  saveGiftCardSettingsAction: m.save,
}));
import { GiftCardSettingsForm } from "./gift-card-settings-form";
import { defaultGiftCardSettings } from "@/modules/gift-cards/rules";
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const input = () => screen.getByLabelText("Adicionar valor (R$)");
it("adds individual amounts, removes an existing value and saves integer cents", async () => {
  m.save.mockResolvedValue({ ok: true });
  render(<GiftCardSettingsForm initial={defaultGiftCardSettings} />);
  fireEvent.change(input(), { target: { value: "75,50" } });
  fireEvent.click(screen.getByRole("button", { name: "Adicionar valor" }));
  expect(input()).toHaveValue("");
  expect(
    screen.getByRole("button", { name: /Remover valor de.*75,50/ }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Remover valor de.*50,00/ }));
  fireEvent.click(screen.getByRole("button", { name: "Salvar configurações" }));
  await waitFor(() =>
    expect(m.save).toHaveBeenCalledWith({
      ...defaultGiftCardSettings,
      amounts: [7550, 10000, 20000],
    }),
  );
});
it("includes a valid typed value when saving without first clicking add", async () => {
  m.save.mockResolvedValue({ ok: true });
  render(<GiftCardSettingsForm initial={defaultGiftCardSettings} />);
  fireEvent.change(input(), { target: { value: "125.25" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar configurações" }));
  await waitFor(() =>
    expect(m.save).toHaveBeenCalledWith(
      expect.objectContaining({ amounts: [5000, 10000, 12525, 20000] }),
    ),
  );
});
it("rejects duplicates and invalid values before saving", () => {
  render(<GiftCardSettingsForm initial={defaultGiftCardSettings} />);
  fireEvent.change(input(), { target: { value: "50" } });
  fireEvent.click(screen.getByRole("button", { name: "Adicionar valor" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Este valor já está na lista.");
  fireEvent.change(input(), { target: { value: "0,50" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar configurações" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Informe um valor entre");
  expect(m.save).not.toHaveBeenCalled();
});
it("adds with Enter without submitting the settings and enforces the list limit", () => {
  render(
    <GiftCardSettingsForm
      initial={{
        ...defaultGiftCardSettings,
        amounts: Array.from({ length: 29 }, (_, i) => (i + 1) * 100),
      }}
    />,
  );
  fireEvent.change(input(), { target: { value: "30" } });
  fireEvent.keyDown(input(), { key: "Enter" });
  expect(
    screen.getByRole("button", { name: /Remover valor de.*30,00/ }),
  ).toBeInTheDocument();
  expect(m.save).not.toHaveBeenCalled();
  fireEvent.change(input(), { target: { value: "31" } });
  fireEvent.keyDown(input(), { key: "Enter" });
  expect(screen.getByRole("alert")).toHaveTextContent("até 30 valores");
});
