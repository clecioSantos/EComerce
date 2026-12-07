import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/modules/operations/operations.actions", () => ({ operationAction: vi.fn() }));
import { RestockSettingsForm } from "./restock-settings-form";
afterEach(cleanup);
it("configura somente modelo, idioma e ativação e gerencia a conexão pelo agente", () => {
  const { container } = render(
    <RestockSettingsForm
      settings={{
        enabled: false,
        ready: true,
        problem: "",
        template: "",
        language: "pt_BR",
      }}
    />,
  );
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  expect(container.querySelector('input[type="password"]')).toBeNull();
  expect(screen.getByLabelText("Nome do modelo aprovado (3 variáveis)")).toBeVisible();
  expect(screen.getByLabelText("Idioma do modelo")).toHaveValue("pt_BR");
  expect(screen.getByRole("checkbox", { name: /Ativar lista/ })).not.toBeChecked();
  expect(
    screen.getByRole("link", { name: "Gerenciar WhatsApp no agente de vendas" }),
  ).toHaveAttribute("href", "/admin/agente");
  expect(screen.getByText("Conexão do agente disponível.")).toBeVisible();
  expect(
    [...container.querySelectorAll("[name]")].map((e) => e.getAttribute("name")),
  ).toEqual(["template", "language", "enabled"]);
});
it("direciona a reconexão ao agente quando o WhatsApp está indisponível", () => {
  render(
    <RestockSettingsForm
      settings={{
        enabled: true,
        ready: false,
        problem: "Conecte o WhatsApp no agente.",
        template: "reposicao",
        language: "pt_BR",
      }}
    />,
  );
  expect(screen.getByRole("status")).toHaveTextContent("Conecte o WhatsApp no agente.");
});
