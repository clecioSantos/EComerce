import "server-only";
import { expireAssistedSales } from "./assisted-sales.service";
import { indexHistoricalCustomers } from "./contacts.service";
import { syncStockSignals } from "./stock-signals";
import { processNotificationJobs } from "./notifications.service";
export async function maintainOperations() {
  const expiredLinks = await expireAssistedSales(),
    indexedCustomers = await indexHistoricalCustomers(50),
    scannedVariants = await syncStockSignals(),
    notifications = await processNotificationJobs();
  return { expiredLinks, indexedCustomers, scannedVariants, ...notifications };
}
export function startOperationsWorker() {
  if (
    process.env.OPERATIONS_WORKER_DISABLED === "true" ||
    !process.env.DATABASE_URL ||
    process.env.NEXT_PHASE === "phase-production-build"
  )
    return;
  const state = globalThis as typeof globalThis & {
    operationsTimer?: NodeJS.Timeout;
    operationsRunning?: boolean;
  };
  if (state.operationsTimer) return;
  const run = async () => {
    if (state.operationsRunning) return;
    state.operationsRunning = true;
    try {
      await maintainOperations();
    } catch (error) {
      console.error(
        "[operations] Falha na manutenção; nova tentativa no próximo ciclo.",
        error instanceof Error ? error.name : "unknown",
      );
    } finally {
      state.operationsRunning = false;
    }
  };
  state.operationsTimer = setInterval(() => {
    void run();
  }, 60000);
  state.operationsTimer.unref();
  void run();
}
