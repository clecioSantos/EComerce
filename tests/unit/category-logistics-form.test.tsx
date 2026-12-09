import { beforeEach, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
const m = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/modules/admin/admin.actions", () => ({
  createCategoryAction: m.create,
  updateCategoryAction: m.update,
  deleteCategoryAction: vi.fn(),
}));
import { CategoryForm } from "@/components/admin/category-form";
const category = {
  id: "root",
  name: "Roupas",
  slug: "roupas",
  parentId: null,
  position: 0,
  depth: 0,
  isActive: true,
  storeId: "legacy-store",
  weight: 0.5,
  height: null,
  width: 25,
  length: null,
};
beforeEach(() => {
  vi.clearAllMocks();
  m.create.mockResolvedValue({ ok: true });
  m.update.mockResolvedValue({ ok: true });
});
afterEach(cleanup);
it("creates with comma decimal and empty fields, showing system defaults", async () => {
  render(<CategoryForm categories={[category]} />);
  expect(screen.getByText("Padrão do sistema — 0,3 kg.")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Calças" } });
  fireEvent.change(screen.getByLabelText("Peso (kg)"), { target: { value: "0,65" } });
  expect(screen.getByText("Próprio da categoria — 0,65 kg.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Criar categoria" }));
  await waitFor(() =>
    expect(m.create).toHaveBeenCalledWith(
      expect.objectContaining({ weight: "0,65", height: "", width: "", length: "" }),
    ),
  );
});
it("edits own values and supports clearing back to inherited defaults", async () => {
  render(<CategoryForm categories={[category]} />);
  fireEvent.click(screen.getByRole("button", { name: "Editar Roupas" }));
  expect(screen.getByLabelText("Peso (kg)")).toHaveValue("0,5");
  fireEvent.change(screen.getByLabelText("Peso (kg)"), { target: { value: "" } });
  expect(screen.getByText("Padrão do sistema — 0,3 kg.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
  await waitFor(() =>
    expect(m.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: "root", weight: "" }),
    ),
  );
});
it("shows the parent origin per field while editing and blocks zero/negative values", () => {
  const child = {
    ...category,
    id: "child",
    slug: "calcas",
    name: "Calças",
    parentId: "root",
    depth: 1,
    weight: null,
    width: null,
  };
  render(<CategoryForm categories={[category, child]} />);
  fireEvent.click(screen.getByRole("button", { name: "Editar Calças" }));
  expect(screen.getByText("Herdado de Roupas — 0,5 kg.")).toBeInTheDocument();
  expect(screen.getByText("Herdado de Roupas — 25 cm.")).toBeInTheDocument();
  for (const value of ["0", "-1"]) {
    fireEvent.change(screen.getByLabelText("Peso (kg)"), { target: { value } });
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toBeDisabled();
    expect(screen.getByLabelText("Peso (kg)")).toHaveAttribute("aria-invalid", "true");
  }
});
