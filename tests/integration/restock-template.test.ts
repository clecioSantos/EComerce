import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, afterAll, it, expect, vi } from "vitest";
const c = vi.hoisted(() => ({
  phoneId: "1234567890123",
  wabaId: "4444444444444",
  token: "local-template-token",
  appSecret: "local-template-secret",
  verifyToken: "local-template-verify",
  apiVersion: "v23.0",
}));
vi.mock("@/modules/agent-admin/whatsapp-credentials", () => ({
  agentWhatsAppCredentials: async () => c,
}));
import { prisma } from "@/lib/db/prisma";
import {
  prepareRestockTemplate,
  RESTOCK_TEMPLATE,
  RESTOCK_LANGUAGE,
  RESTOCK_BODY,
} from "@/modules/operations/restock-template.service";
import { processNotificationJobs } from "@/modules/operations/notifications.service";
const database = new URL(process.env.DATABASE_URL ?? "postgresql://invalid/invalid");
if (
  !["localhost", "127.0.0.1"].includes(database.hostname) ||
  database.pathname !== "/pos_test"
)
  throw new Error("Use o banco local pos_test.");
const prefix = `template-${randomUUID()}`;
let user: string, type: string;
beforeAll(async () => {
  await prisma.store.upsert({
    where: { id: "legacy-store" },
    update: {},
    create: { id: "legacy-store", name: "Local", slug: "local" },
  });
  user = (await prisma.user.create({ data: { email: `${prefix}@example.test` } })).id;
  type = (await prisma.productType.create({ data: { name: prefix, slug: prefix } })).id;
});
beforeEach(async () => {
  await prisma.notificationSettings.upsert({
    where: { storeId: "legacy-store" },
    create: { storeId: "legacy-store", whatsappEnabled: true },
    update: {
      whatsappEnabled: true,
      whatsappTemplate: "",
      whatsappTemplateStatus: "UNCONFIGURED",
      whatsappTemplateCheckedAt: null,
      whatsappTemplateConnection: null,
    },
  });
});
afterAll(async () => {
  await prisma.notificationSettings.update({
    where: { storeId: "legacy-store" },
    data: { whatsappEnabled: false },
  });
  await prisma.$disconnect();
});
function provider() {
  let exists = false,
    status = "PENDING",
    creates = 0,
    sends = 0,
    lose = false,
    body = RESTOCK_BODY;
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    expect(url.hostname).toBe("graph.facebook.com");
    expect(init!.redirect).toBe("error");
    if (url.pathname.endsWith("/phone_numbers"))
      return Response.json({ data: [{ id: c.phoneId }] });
    if (url.pathname.endsWith("/message_templates") && init?.method === "POST") {
      creates++;
      const p = JSON.parse(String(init.body));
      expect(p).toMatchObject({
        name: RESTOCK_TEMPLATE,
        language: "pt_BR",
        category: "MARKETING",
        components: [{ type: "BODY", text: RESTOCK_BODY }],
      });
      expect(p.components[0].example.body_text[0]).toHaveLength(3);
      exists = true;
      if (lose) throw Error("lost response");
      return Response.json({ id: "5555555555555", status });
    }
    if (url.pathname.endsWith("/message_templates"))
      return Response.json({
        data: exists
          ? [
              {
                name: RESTOCK_TEMPLATE,
                language: "pt_BR",
                status,
                components: [{ type: "BODY", text: body }],
              },
            ]
          : [],
      });
    if (url.pathname.endsWith("/messages")) {
      sends++;
      const p = JSON.parse(String(init!.body));
      expect(p.template).toMatchObject({
        name: RESTOCK_TEMPLATE,
        language: { code: RESTOCK_LANGUAGE },
      });
      return Response.json({ messages: [{ id: `${prefix}-${randomUUID()}` }] });
    }
    throw Error("Unexpected request");
  };
  return {
    fetchImpl,
    get creates() {
      return creates;
    },
    get sends() {
      return sends;
    },
    set status(v: string) {
      status = v;
    },
    set exists(v: boolean) {
      exists = v;
    },
    set lose(v: boolean) {
      lose = v;
    },
    set body(v: string) {
      body = v;
    },
  };
}
async function stale() {
  await prisma.notificationSettings.update({
    where: { storeId: "legacy-store" },
    data: { whatsappTemplateCheckedAt: new Date(0) },
  });
}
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
      inventory: { create: { quantityOnHand: 1 } },
    },
  });
  const sub = await prisma.restockSubscription.create({
    data: {
      userId: user,
      variantId: v.id,
      channel: "WHATSAPP",
      status: "QUEUED",
      recipient: "5511999999999",
      unsubscribeHash: randomUUID(),
      consentAt: new Date(),
    },
  });
  return prisma.notificationJob.create({
    data: {
      subscriptionId: sub.id,
      generation: sub.generation,
      payload: {
        product: "Blusa",
        url: "https://local.test/produtos/blusa",
        unsubscribeUrl: "https://local.test/cancelar",
      },
    },
  });
}
it("cria a mensagem em português uma vez e acompanha a liberação", async () => {
  const p = provider();
  expect(await prepareRestockTemplate(c, p)).toBe(false);
  expect(p.creates).toBe(1);
  expect(await prepareRestockTemplate(c, p)).toBe(false);
  expect(p.creates).toBe(1);
  expect(
    await prisma.notificationSettings.findUniqueOrThrow({
      where: { storeId: "legacy-store" },
    }),
  ).toMatchObject({
    whatsappTemplateStatus: "PENDING",
    whatsappLanguage: "pt_BR",
    whatsappTemplate: RESTOCK_TEMPLATE,
  });
  p.status = "APPROVED";
  await stale();
  expect(await prepareRestockTemplate(c, p)).toBe(true);
  expect(p.creates).toBe(1);
});
it("guarda a fila sem consumir tentativas e envia automaticamente após aprovação", async () => {
  const p = provider(),
    job = await queue();
  expect(await processNotificationJobs(p)).toEqual({ processed: 0 });
  expect(p.sends).toBe(0);
  expect(
    await prisma.notificationJob.findUniqueOrThrow({ where: { id: job.id } }),
  ).toMatchObject({ status: "PENDING", attempts: 0 });
  p.status = "APPROVED";
  await stale();
  await prisma.notificationSettings.update({
    where: { storeId: "legacy-store" },
    data: { whatsappLanguage: "en_US", whatsappTemplate: "old_manual_template" },
  });
  await processNotificationJobs(p);
  expect(p.sends).toBe(1);
  expect(
    await prisma.notificationJob.findUniqueOrThrow({ where: { id: job.id } }),
  ).toMatchObject({ status: "SENT", attempts: 1 });
});
it("resolve nome duplicado ou resposta perdida consultando o mesmo modelo", async () => {
  const p = provider();
  p.lose = true;
  expect(await prepareRestockTemplate(c, p)).toBe(false);
  expect(p.creates).toBe(1);
  expect(
    (
      await prisma.notificationSettings.findUniqueOrThrow({
        where: { storeId: "legacy-store" },
      })
    ).whatsappTemplateStatus,
  ).toBe("PENDING");
});
it("não usa um modelo de conteúdo incompatível mesmo aprovado", async () => {
  const p = provider();
  p.exists = true;
  p.status = "APPROVED";
  p.body = "Texto diferente {{1}}";
  expect(await prepareRestockTemplate(c, p)).toBe(false);
  expect(p.creates).toBe(0);
  expect(
    (
      await prisma.notificationSettings.findUniqueOrThrow({
        where: { storeId: "legacy-store" },
      })
    ).whatsappTemplateStatus,
  ).toBe("INCOMPATIBLE");
});
it("coordena a preparação entre dois processos sem duplicar criação", async () => {
  const p = provider();
  await Promise.all([prepareRestockTemplate(c, p), prepareRestockTemplate(c, p)]);
  expect(p.creates).toBe(1);
});
it("revalida a conta ao renovar o token e não reaproveita aprovação de outra conexão", async () => {
  const p = provider();
  p.exists = true;
  p.status = "APPROVED";
  expect(await prepareRestockTemplate(c, p)).toBe(true);
  const rotated = { ...c, token: "rotated-local-token" };
  p.status = "PENDING";
  expect(await prepareRestockTemplate(rotated, p)).toBe(false);
  expect(
    (
      await prisma.notificationSettings.findUniqueOrThrow({
        where: { storeId: "legacy-store" },
      })
    ).whatsappTemplateStatus,
  ).toBe("PENDING");
});
it("identifica contas antigas pelos escopos e confere que o número pertence à conta", async () => {
  let createdOn = "";
  const fetchImpl: typeof fetch = async (input, init) => {
    const u = new URL(String(input));
    if (u.pathname.endsWith("/debug_token"))
      return Response.json({
        data: {
          is_valid: true,
          granular_scopes: [
            {
              scope: "whatsapp_business_management",
              target_ids: ["7777777777777", c.wabaId],
            },
          ],
        },
      });
    if (u.pathname.includes("7777777777777/phone_numbers"))
      return Response.json({ data: [{ id: "9999999999999" }] });
    if (u.pathname.endsWith("/phone_numbers"))
      return Response.json({ data: [{ id: c.phoneId }] });
    if (init?.method === "POST") {
      createdOn = u.pathname;
      return Response.json({ status: "PENDING" });
    }
    return Response.json({ data: [] });
  };
  expect(await prepareRestockTemplate({ ...c, wabaId: null }, { fetchImpl })).toBe(false);
  expect(createdOn).toContain(`${c.wabaId}/message_templates`);
});
it("mantém os avisos pendentes diante de erro de permissão sem expor resposta da Meta", async () => {
  const fetchImpl: typeof fetch = async () =>
    Response.json({ error: { message: "secret-provider-detail" } }, { status: 403 });
  expect(await prepareRestockTemplate(c, { fetchImpl })).toBe(false);
  expect(
    (
      await prisma.notificationSettings.findUniqueOrThrow({
        where: { storeId: "legacy-store" },
      })
    ).whatsappTemplateStatus,
  ).toBe("CONNECTION_ERROR");
});
