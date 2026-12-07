// @vitest-environment node
import { beforeEach, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  admin: vi.fn(),
  save: vi.fn(),
  jobs: vi.fn(),
  after: vi.fn(),
}));
vi.mock("next/server", () => ({ after: m.after }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ requireAdmin: m.admin }));
vi.mock("@/modules/operations/notifications.service", () => ({
  saveNotificationSettings: m.save,
  processNotificationJobs: m.jobs,
}));
import { setRestockNotificationsAction } from "@/modules/operations/restock-settings.actions";
beforeEach(() => {
  vi.resetAllMocks();
  m.admin.mockResolvedValue({ id: "admin" });
});
it("protege a ativação e não aceita configurações arbitrárias", async () => {
  m.admin.mockRejectedValueOnce(Error("FORBIDDEN"));
  expect((await setRestockNotificationsAction(true)).ok).toBe(false);
  expect(m.save).not.toHaveBeenCalled();
  expect(
    (await setRestockNotificationsAction({ enabled: true, language: "en_US" })).ok,
  ).toBe(false);
  expect(m.save).not.toHaveBeenCalled();
});
it("grava apenas ativação e prepara os envios após a resposta", async () => {
  expect((await setRestockNotificationsAction(true)).ok).toBe(true);
  expect(m.save).toHaveBeenCalledWith("admin", { enabled: true });
  expect(m.jobs).not.toHaveBeenCalled();
  await m.after.mock.calls[0][0]();
  expect(m.jobs).toHaveBeenCalledOnce();
});
it("desativa sem iniciar preparação ou envio", async () => {
  expect((await setRestockNotificationsAction(false)).ok).toBe(true);
  expect(m.after).not.toHaveBeenCalled();
});
