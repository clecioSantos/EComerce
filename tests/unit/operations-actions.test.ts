// @vitest-environment node
import { beforeEach, it, expect, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  open: vi.fn(),
  receive: vi.fn(),
  link: vi.fn(),
  query: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ requireAdmin: mocks.admin }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: mocks.query } }));
vi.mock("@/modules/operations/cash.service", () => ({
  openCash: mocks.open,
  manualCash: vi.fn(),
  closeCash: vi.fn(),
}));
vi.mock("@/modules/operations/purchases.service", () => ({
  saveSupplier: vi.fn(),
  receivePurchase: mocks.receive,
  setInitialCost: vi.fn(),
}));
vi.mock("@/modules/operations/assisted-sales.service", () => ({
  createAssistedSale: mocks.link,
  releaseAssistedSale: vi.fn(),
}));
vi.mock("@/modules/operations/contacts.service", () => ({
  listContacts: vi.fn(),
  indexHistoricalCustomers: vi.fn(),
}));
vi.mock("@/modules/operations/finance.service", () => ({
  recordOrderExpense: vi.fn(),
  setSoldItemCost: vi.fn(),
}));
vi.mock("@/modules/operations/notifications.service", () => ({
  saveNotificationSettings: vi.fn(),
}));
vi.mock("@/modules/operations/stock-signals", () => ({ refreshStockSignals: vi.fn() }));
import {
  operationAction,
  purchaseAction,
  assistedSaleAction,
  searchContactsAction,
} from "@/modules/operations/operations.actions";
beforeEach(() => {
  vi.resetAllMocks();
  mocks.admin.mockResolvedValue({ id: "real-admin" });
});
it("protege todos os novos comandos e a busca de dados de clientes", async () => {
  mocks.admin.mockRejectedValue(new Error("FORBIDDEN"));
  for (const op of [
    "openCash",
    "cashEntry",
    "closeCash",
    "supplier",
    "variantCost",
    "itemCost",
    "expense",
    "threshold",
    "ackAlert",
    "cancelLink",
    "syncContacts",
    "assignCustomer",
    "contact",
    "notifications",
    "retryNotification",
  ]) {
    expect((await operationAction(op, {})).ok).toBe(false);
  }
  for (const result of await Promise.all([
    purchaseAction({}),
    assistedSaleAction({}),
    searchContactsAction("Maria"),
  ]))
    expect(result.ok).toBe(false);
  for (const m of [mocks.open, mocks.receive, mocks.link, mocks.query])
    expect(m).not.toHaveBeenCalled();
});
it("usa o ator da sessão e valida o valor de abertura", async () => {
  const requestKey = "c0bd6d76-4cc2-4057-b489-b4c3540cffbd";
  expect(
    (await operationAction("openCash", { requestKey, openingAmount: "-1" })).ok,
  ).toBe(false);
  expect(
    (
      await operationAction("openCash", {
        requestKey,
        openingAmount: "10.01",
        actor: "forged",
      })
    ).ok,
  ).toBe(true);
  expect(mocks.open).toHaveBeenCalledWith("real-admin", 10.01, requestKey);
});
