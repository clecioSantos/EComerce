import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/modules/operations/operations.actions", () => ({ operationAction: vi.fn() }));
import { RestockSettingsForm } from "./restock-settings-form";
afterEach(cleanup);
it("usa a conexão do agente sem solicitar segredos e permite opção manual", () => {
  render(
    <RestockSettingsForm
      settings={{
        enabled: false,
        source: "agent",
        ready: true,
        problem: "",
        effectivePhoneId: "123456789",
        effectiveApiVersion: "v23.0",
        phoneId: "",
        template: "",
        language: "pt_BR",
        apiVersion: "v27.0",
        hasToken: false,
        hasAppSecret: false,
        hasVerifyToken: false,
      }}
    />,
  );
  expect(screen.getByRole("combobox")).toHaveValue("agent");
  expect(screen.queryByLabelText(/Access token/)).not.toBeInTheDocument();
  expect(screen.getByLabelText("Nome do modelo aprovado (3 variáveis)")).toBeVisible();
  expect(screen.getByText(/Conexão disponível/)).toBeVisible();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "manual" } });
  expect(screen.getByLabelText("Phone Number ID da Meta")).toBeVisible();
  expect(screen.getByLabelText(/Access token/)).toHaveValue("");
});
