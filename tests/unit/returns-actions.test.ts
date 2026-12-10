// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const calls = vi.hoisted(() => ({
  admin: vi.fn(),
  quote: vi.fn(),
  receive: vi.fn(),
  refund: vi.fn(),
  settle: vi.fn(),
  inspect: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ requireAdmin: calls.admin }));
vi.mock("@/modules/returns/returns.service", () => ({
  quoteReturn: calls.quote,
  receiveReturn: calls.receive,
  refundReturn: calls.refund,
  settleReturnManually: calls.settle,
  inspectReturnLine: calls.inspect,
}));
import {
  quoteReturnAction,
  receiveReturnAction,
  refundReturnAction,
  settleReturnAction,
  inspectReturnAction,
} from "@/modules/returns/returns.actions";
beforeEach(() => {
  vi.resetAllMocks();
  calls.admin.mockResolvedValue({ id: "actual-admin" });
});
it("protege todas as operações contra acesso não administrativo", async () => {
  calls.admin.mockRejectedValue(new Error("FORBIDDEN"));
  for (const result of await Promise.all([
    quoteReturnAction({}),
    receiveReturnAction({}),
    refundReturnAction({}),
    settleReturnAction({}),
    inspectReturnAction({}),
  ]))
    expect(result).toEqual({ ok: false, error: "Acesso restrito a administradores." });
  for (const call of [
    calls.quote,
    calls.receive,
    calls.refund,
    calls.settle,
    calls.inspect,
  ])
    expect(call).not.toHaveBeenCalled();
});
it("exige confirmação explícita para solicitar estorno ou marcar acerto presencial", async () => {
  expect((await refundReturnAction({ id: "case", confirmed: false })).ok).toBe(false);
  expect(
    (await settleReturnAction({ id: "case", confirmed: false, note: "Pix" })).ok,
  ).toBe(false);
  expect(calls.refund).not.toHaveBeenCalled();
  expect(calls.settle).not.toHaveBeenCalled();
  expect(
    (await refundReturnAction({ id: "case", confirmed: true, actorId: "forged" })).ok,
  ).toBe(true);
  expect(calls.refund).toHaveBeenCalledWith("actual-admin", "case");
});
it("recebimento usa o administrador autenticado e valida os itens antes de gravar", async () => {
  calls.receive.mockResolvedValue({
    id: "case",
    number: "DEV",
    settlementStatus: "PENDING",
  });
  const input = {
    orderId: "order",
    kind: "RETURN",
    reason: "Tamanho não serviu",
    items: [{ orderItemId: "item", quantity: 1, destination: "AVAILABLE" }],
    replacements: [],
    settlementMethod: "MANUAL",
    idempotencyKey: "3ef2da82-c296-4a37-bf34-cc4fce6131e5",
    expectedCredit: 10,
    expectedReplacementTotal: 0,
    actorId: "forged",
  };
  expect((await receiveReturnAction(input)).ok).toBe(false);
  expect(calls.receive).not.toHaveBeenCalled();
  expect((await receiveReturnAction({ ...input, receivedConfirmed: true })).ok).toBe(
    true,
  );
  expect(calls.receive).toHaveBeenCalledWith(
    "actual-admin",
    expect.not.objectContaining({ actorId: "forged" }),
  );
});
