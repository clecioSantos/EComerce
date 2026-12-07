import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
const mocks = vi.hoisted(() => ({ set: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/modules/operations/restock-settings.actions", () => ({
  setRestockNotificationsAction: mocks.set,
}));
import { RestockSettingsForm } from "./restock-settings-form";
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("habilita com um único interruptor sem campos técnicos ou botão de salvar", async () => {
  mocks.set.mockResolvedValue({ ok: true });
  const { container } = render(
    <RestockSettingsForm
      settings={{ enabled: false, ready: true, problem: "", status: "UNCONFIGURED" }}
    />,
  );
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  expect(container.querySelector('input[type="password"]')).toBeNull();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("switch", { name: "Habilitar avisos de reposição" }));
  await waitFor(() => expect(mocks.set).toHaveBeenCalledWith(true));
  await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
});
it("explica preparação sem pedir configurações ao lojista", () => {
  render(
    <RestockSettingsForm
      settings={{ enabled: true, ready: true, problem: "", status: "PENDING" }}
    />,
  );
  expect(screen.getByText(/Os pedidos de aviso ficam guardados/)).toBeVisible();
  expect(screen.queryByText(/modelo|pt_BR|template|idioma/i)).not.toBeInTheDocument();
});
it("mostra falha de conexão com um caminho para reconectar", () => {
  render(
    <RestockSettingsForm
      settings={{
        enabled: false,
        ready: false,
        problem: "Conecte o WhatsApp da loja.",
        status: "UNCONFIGURED",
      }}
    />,
  );
  expect(screen.getByRole("link", { name: "Verificar conexão" })).toHaveAttribute(
    "href",
    "/admin/agente",
  );
});
