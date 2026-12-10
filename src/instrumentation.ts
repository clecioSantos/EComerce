export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startOperationsWorker } = await import("@/modules/operations/maintenance");
  startOperationsWorker();
  const { cleanupProductImages } =
    await import("@/modules/products/product-image.service");
  const state = globalThis as typeof globalThis & {
    productImageCleanupTimer?: NodeJS.Timeout;
  };
  if (state.productImageCleanupTimer) return;
  let running = false;
  const clean = async () => {
    if (running) return;
    running = true;
    try {
      await cleanupProductImages();
    } catch (error) {
      console.error("[product-images] Falha na limpeza periódica.", error);
    } finally {
      running = false;
    }
  };
  state.productImageCleanupTimer = setInterval(
    () => {
      void clean();
    },
    60 * 60 * 1000,
  );
  state.productImageCleanupTimer.unref();
  void clean();
}
