import "server-only";
import { expireAssistedSales } from "./assisted-sales.service";
import { indexHistoricalCustomers } from "./contacts.service";
import { syncStockSignals } from "./stock-signals";
import { processNotificationJobs } from "./notifications.service";
export async function maintainOperations(options: { fetchImpl?: typeof fetch } = {}) {
  const failures: string[] = [];
  // Customer indexing or expired links must never prevent restock deliveries.
  const housekeeping = await Promise.allSettled([
    expireAssistedSales(),
    indexHistoricalCustomers(50),
  ]);
  const counts = housekeeping.map((result, index) => {
    if (result.status === "fulfilled") return result.value;
    failures.push(index === 0 ? "expiredLinks" : "customerHistory");
    return 0;
  });
  let scannedVariants = 0,
    processed = 0;
  try {
    scannedVariants = await syncStockSignals();
  } catch {
    failures.push("stockSignals");
  }
  try {
    processed = (await processNotificationJobs(options)).processed;
  } catch {
    failures.push("notifications");
  }
  if (failures.length)
    console.error(
      "[operations] Etapas serão repetidas no próximo ciclo:",
      failures.join(", "),
    );
  return {
    expiredLinks: counts[0],
    indexedCustomers: counts[1],
    scannedVariants,
    processed,
    ...(failures.length ? { failures } : {}),
  };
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
