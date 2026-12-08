import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ change: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/modules/customers/security.actions", () => ({
  changePasswordAction: m.change,
}));
import { ChangePasswordForm } from "./change-password-form";
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
function fill(confirm = "new-password-123") {
  for (const [label, value] of [
    ["Senha atual", "old-password-123"],
    ["Nova senha", "new-password-123"],
    ["Confirmar nova senha", confirm],
  ]) {
    fireEvent.change(screen.getByLabelText(label, { exact: true }), {
      target: { value },
    });
  }
  fireEvent.submit(
    screen.getByRole("button", { name: "Alterar senha" }).closest("form")!,
  );
}
it("valida confirmação antes de enviar senhas", async () => {
  render(<ChangePasswordForm />);
  fill("different-password");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "confirmação não corresponde",
  );
  expect(m.change).not.toHaveBeenCalled();
});
it("limpa os campos e exibe sucesso após alterar", async () => {
  m.change.mockResolvedValue({ ok: true });
  render(<ChangePasswordForm />);
  fill();
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Senha alterada com sucesso",
  );
  expect(screen.getByLabelText("Senha atual", { exact: true })).toHaveValue("");
  expect(screen.getByLabelText("Nova senha", { exact: true })).toHaveValue("");
});
it("exibe erro do servidor e mantém os campos para correção", async () => {
  m.change.mockResolvedValue({ ok: false, error: "A senha atual está incorreta." });
  render(<ChangePasswordForm />);
  fill();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "senha atual está incorreta",
  );
  expect(screen.getByLabelText("Senha atual", { exact: true })).toHaveValue(
    "old-password-123",
  );
});
