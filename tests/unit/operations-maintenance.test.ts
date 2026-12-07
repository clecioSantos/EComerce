// @vitest-environment node
import { beforeEach, afterEach, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  expire: vi.fn(),
  contacts: vi.fn(),
  stock: vi.fn(),
  send: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/modules/operations/assisted-sales.service", () => ({
  expireAssistedSales: m.expire,
}));
vi.mock("@/modules/operations/contacts.service", () => ({
  indexHistoricalCustomers: m.contacts,
}));
vi.mock("@/modules/operations/stock-signals", () => ({ syncStockSignals: m.stock }));
vi.mock("@/modules/operations/notifications.service", () => ({
  processNotificationJobs: m.send,
}));
import {
  maintainOperations,
  startOperationsWorker,
} from "@/modules/operations/maintenance";
const state = globalThis as typeof globalThis & {
  operationsTimer?: NodeJS.Timeout;
  operationsRunning?: boolean;
};
beforeEach(() => {
  vi.resetAllMocks();
  m.expire.mockResolvedValue(0);
  m.contacts.mockResolvedValue(0);
  m.stock.mockResolvedValue(1);
  m.send.mockResolvedValue({ processed: 1 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  if (state.operationsTimer) clearInterval(state.operationsTimer);
  delete state.operationsTimer;
  delete state.operationsRunning;
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
it("executa os envios mesmo com falha em tarefas de clientes ou links", async () => {
  m.expire.mockRejectedValue(Error("link failure"));
  m.contacts.mockRejectedValue(Error("CRM failure"));
  expect(await maintainOperations()).toMatchObject({
    processed: 1,
    failures: ["expiredLinks", "customerHistory"],
  });
  expect(m.send).toHaveBeenCalledOnce();
});
it("processa os avisos já enfileirados mesmo se a varredura de estoque falhar", async () => {
  m.stock.mockRejectedValue(Error("scan failure"));
  expect(await maintainOperations()).toMatchObject({
    processed: 1,
    failures: ["stockSignals"],
  });
  expect(m.send).toHaveBeenCalledOnce();
});
it("inicia com o servidor e repete automaticamente sem abrir telas administrativas", async () => {
  vi.useFakeTimers();
  vi.stubEnv("DATABASE_URL", "postgresql://local/test");
  vi.stubEnv("OPERATIONS_WORKER_DISABLED", "false");
  vi.stubEnv("NEXT_PHASE", "");
  startOperationsWorker();
  startOperationsWorker();
  await vi.advanceTimersByTimeAsync(0);
  expect(m.send).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(60000);
  expect(m.send).toHaveBeenCalledTimes(2);
});
