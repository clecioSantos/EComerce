import { randomUUID, randomInt, createHmac } from "node:crypto";
import { beforeAll, afterAll, it, expect, vi } from "vitest";
vi.mock("@/modules/operations/restock-template.service", async (original) => ({
  ...(await original<typeof import("@/modules/operations/restock-template.service")>()),
  prepareRestockTemplate: async () => true,
}));
import { prisma } from "@/lib/db/prisma";
import { encryptAgentToken } from "../../agent-service/src/token-crypto";
import { agentWhatsAppCredentials } from "@/modules/agent-admin/whatsapp-credentials";
import {
  saveNotificationSettings,
  notificationState,
  subscribeRestock,
  processNotificationJobs,
  verifyNotificationWebhook,
  processNotificationStatuses,
} from "@/modules/operations/notifications.service";
import { refreshStockSignals } from "@/modules/operations/stock-signals";
const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid/invalid");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/pos_test")
  throw new Error("Use somente o banco local pos_test.");
const agentId = randomUUID(),
  foreignId = randomUUID(),
  master = "ab".repeat(32),
  phone = String(randomInt(1000000000000, 9999999999999)),
  prefix = `reuse-${randomUUID()}`;
let actor: string, user: string, type: string, originalBinding: string | null;
const encrypt = (value: string) => encryptAgentToken(value, Buffer.from(master, "hex"));
const settings = {
  enabled: true,
  template: "reposicao_teste",
  language: "pt_BR",
};
beforeAll(async () => {
  vi.stubEnv("AGENT_EMBEDDED", "true");
  vi.stubEnv("MASTER_ENCRYPTION_KEY", master);
  vi.stubEnv("META_APP_SECRET", "agent-local-app-secret");
  vi.stubEnv("META_VERIFY_TOKEN", "agent-local-verify");
  vi.stubEnv("META_GRAPH_VERSION", "v23.0");
  const store = await prisma.store.upsert({
    where: { id: "legacy-store" },
    update: {},
    create: { id: "legacy-store", name: "Loja teste", slug: "test" },
  });
  originalBinding = store.agentServiceId;
  await prisma.notificationSettings.deleteMany({ where: { storeId: "legacy-store" } });
  actor = (
    await prisma.user.create({
      data: { email: `${prefix}-admin@example.test`, role: "ADMIN" },
    })
  ).id;
  user = (await prisma.user.create({ data: { email: `${prefix}-user@example.test` } }))
    .id;
  type = (await prisma.productType.create({ data: { name: prefix, slug: prefix } })).id;
  for (const [id, token, num] of [
    [agentId, "agent-local-token", phone],
    [
      foreignId,
      "foreign-token-never-use",
      String(randomInt(1000000000000, 9999999999999)),
    ],
  ])
    await prisma.$executeRaw`INSERT INTO agent_stores (id,name,store_url,whatsapp_phone_id,whatsapp_token_enc,enabled) VALUES (${id}::uuid,${prefix},'https://example.test',${num},${encrypt(token)},false)`;
  await prisma.store.update({
    where: { id: "legacy-store" },
    data: { agentServiceId: agentId },
  });
});
afterAll(async () => {
  await prisma.notificationSettings.updateMany({
    where: { storeId: "legacy-store" },
    data: { whatsappEnabled: false },
  });
  await prisma.store.update({
    where: { id: "legacy-store" },
    data: { agentServiceId: originalBinding },
  });
  await prisma.$executeRaw`DELETE FROM agent_stores WHERE id IN (${agentId}::uuid,${foreignId}::uuid)`;
  vi.unstubAllEnvs();
  await prisma.$disconnect();
});
async function queue() {
  const v = await prisma.productVariant.create({
    data: {
      sku: `${prefix}-${randomUUID()}`,
      signature: randomUUID(),
      product: {
        create: {
          name: prefix,
          slug: randomUUID(),
          basePrice: 10,
          status: "ACTIVE",
          productTypeId: type,
        },
      },
      inventory: { create: { quantityOnHand: 0 } },
    },
  });
  const sub = await subscribeRestock(user, v.id, "11999999999", true);
  await prisma.$transaction(async (tx) => {
    await tx.inventory.update({
      where: { variantId: v.id },
      data: { quantityOnHand: 1 },
    });
    await refreshStockSignals(tx, [v.id]);
  });
  return prisma.notificationJob.findUniqueOrThrow({
    where: {
      subscriptionId_generation: { subscriptionId: sub.id, generation: sub.generation },
    },
  });
}
it("reutiliza somente o agente vinculado, sem copiar ou expor segredos", async () => {
  await saveNotificationSettings(actor, settings);
  const record = await prisma.notificationSettings.findUniqueOrThrow({
    where: { storeId: "legacy-store" },
  });
  expect(record).toMatchObject({
    whatsappPhoneId: "",
    whatsappToken: null,
    whatsappAppSecret: null,
    whatsappVerifyToken: null,
    whatsappTemplate: "bora_reposicao_pt_br_v1",
    whatsappLanguage: "pt_BR",
  });
  expect(await agentWhatsAppCredentials()).toMatchObject({
    phoneId: phone,
    token: "agent-local-token",
    apiVersion: "v23.0",
  });
  const state = await notificationState();
  expect(state).toMatchObject({ ready: true });
  for (const secret of [
    "agent-local-token",
    "agent-local-app-secret",
    "agent-local-verify",
    master,
    "foreign-token-never-use",
  ])
    expect(JSON.stringify(state)).not.toContain(secret);
});
it("usa o token renovado e a versão do agente no próximo envio", async () => {
  await prisma.$executeRaw`UPDATE agent_stores SET whatsapp_token_enc=${encrypt("rotated-local-token")} WHERE id=${agentId}::uuid`;
  const job = await queue();
  let sent = 0;
  await processNotificationJobs({
    fetchImpl: async (url, init) => {
      sent++;
      expect(String(url)).toBe(`https://graph.facebook.com/v23.0/${phone}/messages`);
      expect((init!.headers as Record<string, string>).Authorization).toBe(
        "Bearer rotated-local-token",
      );
      return Response.json({ messages: [{ id: `${prefix}-message` }] });
    },
  });
  expect(sent).toBe(1);
  expect(
    (await prisma.notificationJob.findUniqueOrThrow({ where: { id: job.id } })).status,
  ).toBe("SENT");
  const body = Buffer.from(
    JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: phone },
                statuses: [
                  {
                    id: `${prefix}-message`,
                    status: "delivered",
                    recipient_id: "5511999999999",
                  },
                ],
              },
            },
          ],
        },
      ],
    }),
  );
  expect(await processNotificationStatuses(body, "sha256=invalid")).toBe(false);
  expect(
    await processNotificationStatuses(
      body,
      `sha256=${createHmac("sha256", "agent-local-app-secret").update(body).digest("hex")}`,
    ),
  ).toBe(true);
  expect(
    (await prisma.notificationJob.findUniqueOrThrow({ where: { id: job.id } })).payload,
  ).toMatchObject({ deliveryStatus: "delivered" });
  expect(
    await verifyNotificationWebhook(
      new URL(
        "https://example.test?hub.mode=subscribe&hub.verify_token=agent-local-verify&hub.challenge=abc",
      ),
    ),
  ).toBe("abc");
});
it("pausa a fila quando o agente desconecta e nunca usa outra loja como fallback", async () => {
  const job = await queue();
  await prisma.$executeRaw`UPDATE agent_stores SET whatsapp_token_enc='' WHERE id=${agentId}::uuid`;
  const fake = vi.fn();
  expect(await processNotificationJobs({ fetchImpl: fake })).toEqual({ processed: 0 });
  expect(fake).not.toHaveBeenCalled();
  expect(
    await prisma.notificationJob.findUniqueOrThrow({ where: { id: job.id } }),
  ).toMatchObject({ status: "PENDING", attempts: 0 });
  expect((await notificationState()).ready).toBe(false);
  await expect(saveNotificationSettings(actor, settings)).rejects.toThrow("Conecte");
  await prisma.$executeRaw`UPDATE agent_stores SET whatsapp_token_enc=${encrypt("reconnected-local-token")} WHERE id=${agentId}::uuid`;
  expect((await notificationState()).ready).toBe(true);
  await processNotificationJobs({
    fetchImpl: async (_u, init) => {
      expect((init!.headers as Record<string, string>).Authorization).toBe(
        "Bearer reconnected-local-token",
      );
      return Response.json({ messages: [{ id: `${prefix}-reconnected` }] });
    },
  });
});
it("não envia com vínculo ausente ou token ilegível", async () => {
  await prisma.store.update({
    where: { id: "legacy-store" },
    data: { agentServiceId: null },
  });
  await expect(agentWhatsAppCredentials()).rejects.toThrow("Conecte");
  await prisma.store.update({
    where: { id: "legacy-store" },
    data: { agentServiceId: agentId },
  });
  await prisma.$executeRaw`UPDATE agent_stores SET whatsapp_token_enc='invalid-ciphertext' WHERE id=${agentId}::uuid`;
  const state = await notificationState();
  expect(state.ready).toBe(false);
  expect(state.problem).toContain("Conecte o WhatsApp");
  expect(state.problem).not.toContain("invalid-ciphertext");
});
it("ignora credenciais separadas antigas e alterações de conexão enviadas pelo formulário", async () => {
  await prisma.notificationSettings.update({
    where: { storeId: "legacy-store" },
    data: {
      whatsappPhoneId: "8888888888888",
      whatsappToken: "legacy-token",
      whatsappAppSecret: "legacy-secret",
      whatsappVerifyToken: "legacy-verify",
    },
  });
  // The previous test left the agent token unreadable. Legacy credentials must not provide a fallback.
  const job = await queue(),
    fake = vi.fn();
  expect((await notificationState()).ready).toBe(false);
  expect(await processNotificationJobs({ fetchImpl: fake })).toEqual({ processed: 0 });
  expect(fake).not.toHaveBeenCalled();
  await prisma.$executeRaw`UPDATE agent_stores SET whatsapp_token_enc=${encrypt("only-agent-token")} WHERE id=${agentId}::uuid`;
  await processNotificationJobs({
    fetchImpl: async (url, init) => {
      expect(String(url)).toBe(`https://graph.facebook.com/v23.0/${phone}/messages`);
      expect((init!.headers as Record<string, string>).Authorization).toBe(
        "Bearer only-agent-token",
      );
      return Response.json({ messages: [{ id: `${prefix}-exclusive-agent` }] });
    },
  });
  expect(
    (await prisma.notificationJob.findUniqueOrThrow({ where: { id: job.id } })).status,
  ).toBe("SENT");
  await saveNotificationSettings(actor, {
    ...settings,
    source: "manual",
    useAgent: false,
    phoneId: "7777777777777",
    token: "injected-token",
    appSecret: "injected-secret",
    verifyToken: "injected-verify",
    apiVersion: "v99.0",
  });
  expect(await notificationState()).toMatchObject({ ready: true });
  expect(
    await prisma.notificationSettings.findUniqueOrThrow({
      where: { storeId: "legacy-store" },
    }),
  ).toMatchObject({
    whatsappPhoneId: "",
    whatsappToken: null,
    whatsappAppSecret: null,
    whatsappVerifyToken: null,
    whatsappTemplate: "bora_reposicao_pt_br_v1",
    whatsappLanguage: "pt_BR",
  });
  expect(await agentWhatsAppCredentials()).toMatchObject({
    phoneId: phone,
    token: "only-agent-token",
    apiVersion: "v23.0",
  });
});
