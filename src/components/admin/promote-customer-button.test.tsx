import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ promote: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/modules/customers/security.actions", () => ({
  promoteCustomerAction: m.promote,
}));
import { PromoteCustomerButton } from "./promote-customer-button";
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});
it("não concede acesso quando o administrador cancela a confirmação", () => {
  vi.spyOn(window, "confirm").mockReturnValue(false);
  render(<PromoteCustomerButton userId="target" name="Cliente" />);
  fireEvent.click(screen.getByRole("button", { name: "Tornar administrador" }));
  expect(m.promote).not.toHaveBeenCalled();
});
it("promove a conta confirmada e atualiza a tela", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  m.promote.mockResolvedValue({ ok: true });
  render(<PromoteCustomerButton userId="target" name="Cliente" />);
  fireEvent.click(screen.getByRole("button", { name: "Tornar administrador" }));
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining("acesso completo"));
  await waitFor(() => expect(m.refresh).toHaveBeenCalledOnce());
  expect(m.promote).toHaveBeenCalledWith({ userId: "target" });
});
