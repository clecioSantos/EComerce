// @vitest-environment node
import { beforeEach, afterEach, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  verify: vi.fn(),
  statuses: vi.fn(),
  agent: vi.fn(),
  worker: vi.fn(),
}));
vi.mock("@/modules/operations/notifications.service", () => ({
  verifyNotificationWebhook: m.verify,
  processNotificationStatuses: m.statuses,
}));
vi.mock("../../agent-service/src/server", () => ({
  handleAgentRequest: m.agent,
  startAgentWorker: m.worker,
}));
import { GET, POST } from "@/app/api/webhooks/whatsapp/route";
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("AGENT_EMBEDDED", "false");
  m.statuses.mockResolvedValue(false);
});
afterEach(() => vi.unstubAllEnvs());
it("valida o desafio da reposição mesmo sem agente configurado", async () => {
  m.verify.mockResolvedValue("challenge");
  expect(
    await (await GET(new Request("https://shop.test/api/webhooks/whatsapp"))).text(),
  ).toBe("challenge");
  expect(m.agent).not.toHaveBeenCalled();
});
it("aceita status assinado da reposição sem depender das credenciais do agente", async () => {
  vi.stubEnv("AGENT_EMBEDDED", "true");
  m.statuses.mockResolvedValue(true);
  expect(
    (
      await POST(
        new Request("https://shop.test/api/webhooks/whatsapp", {
          method: "POST",
          body: JSON.stringify({
            entry: [
              { changes: [{ value: { statuses: [{ id: "x", status: "delivered" }] } }] },
            ],
          }),
        }),
      )
    ).status,
  ).toBe(200);
  expect(m.agent).not.toHaveBeenCalled();
});
it("rejeita chamadas não assinadas quando o agente está desativado", async () => {
  expect(
    (
      await POST(
        new Request("https://shop.test/api/webhooks/whatsapp", {
          method: "POST",
          body: "{}",
        }),
      )
    ).status,
  ).toBe(401);
});
it("preserva o corpo e assinatura para as mensagens do agente", async () => {
  vi.stubEnv("AGENT_EMBEDDED", "true");
  vi.stubEnv("AGENT_WORKER_STARTED_IN_CUSTOM_SERVER", "true");
  const body = '{"entry":[{"changes":[{"value":{"messages":[{"id":"inbound"}]}}]}]}';
  m.agent.mockImplementation(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c.toString();
    expect(raw).toBe(body);
    expect(req.headers["x-hub-signature-256"]).toBe("signature");
    res.writeHead(200, { "content-type": "application/json" });
    res.end('{"ok":true}');
  });
  const response = await POST(
    new Request("https://shop.test/api/webhooks/whatsapp", {
      method: "POST",
      body,
      headers: { "x-hub-signature-256": "signature" },
    }),
  );
  expect(response.status).toBe(200);
  expect(m.agent).toHaveBeenCalledOnce();
  expect(m.worker).not.toHaveBeenCalled();
});
