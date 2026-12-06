import "server-only";
import { randomUUID, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getEnv } from "@/lib/env";
import { encryptSecret, decryptSecret, deriveKey } from "@/lib/crypto";
import { PUBLIC_STOREFRONT_STORE_ID as STORE } from "@/modules/settings/appearance";
import {
  agentWhatsAppCredentials,
  type WhatsAppCredentials,
} from "@/modules/agent-admin/whatsapp-credentials";
import { assertOperator } from "./cash.service";
import { tokenHash, unsubscribeToken } from "./stock-signals";

const key = () =>
  deriveKey(getEnv().PAYMENT_TOKEN_ENCRYPTION_KEY ?? getEnv().AUTH_SECRET);
export function normalizeWhatsApp(value: string) {
  const p = value.replace(/\D/g, "");
  const n = p.length === 10 || p.length === 11 ? `55${p}` : p;
  if (!/^[1-9]\d{10,14}$/.test(n))
    throw new Error("Informe o WhatsApp com DDI e DDD (ex.: +55 11 99999-9999).");
  return n;
}
export const notificationSettingsSchema = z.object({
  enabled: z.boolean(),
  useAgent: z.boolean().optional(),
  phoneId: z
    .string()
    .regex(/^\d{6,25}$/)
    .or(z.literal("")),
  template: z
    .string()
    .regex(/^[a-z0-9_]{1,100}$/)
    .or(z.literal("")),
  language: z.string().regex(/^[a-z]{2}(?:_[A-Z]{2})?$/),
  apiVersion: z.string().regex(/^v\d{2}\.0$/),
  token: z.string().max(4096).default(""),
  appSecret: z.string().max(512).default(""),
  verifyToken: z.string().max(256).default(""),
});
type StoredCredentials = {
  whatsappPhoneId: string;
  whatsappToken: string | null;
  whatsappAppSecret: string | null;
  whatsappVerifyToken: string | null;
  whatsappApiVersion: string;
};
async function resolveCredentials(
  s: StoredCredentials,
  db?: Pick<Prisma.TransactionClient, "$queryRaw">,
): Promise<WhatsAppCredentials> {
  if (!s.whatsappPhoneId) return agentWhatsAppCredentials(db);
  if (!s.whatsappToken || !s.whatsappAppSecret || !s.whatsappVerifyToken)
    throw new Error(
      "Configure as credenciais da conexão manual ou selecione a conexão do agente.",
    );
  try {
    return {
      phoneId: s.whatsappPhoneId,
      token: decryptSecret(s.whatsappToken, key()),
      appSecret: decryptSecret(s.whatsappAppSecret, key()),
      verifyToken: decryptSecret(s.whatsappVerifyToken, key()),
      apiVersion: s.whatsappApiVersion,
    };
  } catch {
    throw new Error(
      "Não foi possível ler as credenciais manuais do WhatsApp. Confira a chave de criptografia do servidor.",
    );
  }
}
export async function notificationState() {
  const s = await prisma.notificationSettings.findUnique({ where: { storeId: STORE } });
  let effective: WhatsAppCredentials | null = null,
    problem = "";
  try {
    effective = await resolveCredentials(
      s ?? {
        whatsappPhoneId: "",
        whatsappToken: null,
        whatsappAppSecret: null,
        whatsappVerifyToken: null,
        whatsappApiVersion: "v27.0",
      },
    );
  } catch (e) {
    problem = e instanceof Error ? e.message : "Conexão indisponível.";
  }
  return {
    enabled: s?.whatsappEnabled ?? false,
    source: s?.whatsappPhoneId ? ("manual" as const) : ("agent" as const),
    ready: Boolean(effective),
    problem,
    effectivePhoneId: effective?.phoneId ?? "",
    effectiveApiVersion: effective?.apiVersion ?? "",
    phoneId: s?.whatsappPhoneId ?? "",
    template: s?.whatsappTemplate ?? "",
    language: s?.whatsappLanguage ?? "pt_BR",
    apiVersion: s?.whatsappApiVersion ?? "v27.0",
    hasToken: Boolean(s?.whatsappToken),
    hasAppSecret: Boolean(s?.whatsappAppSecret),
    hasVerifyToken: Boolean(s?.whatsappVerifyToken),
  };
}
export async function saveNotificationSettings(actor: string, value: unknown) {
  const p = notificationSettingsSchema.parse(value);
  return prisma.$transaction(async (tx) => {
    await assertOperator(tx, actor);
    const old = await tx.notificationSettings.findUnique({ where: { storeId: STORE } });
    const useAgent = p.useAgent ?? !p.phoneId;
    const token = p.token ? encryptSecret(p.token, key()) : old?.whatsappToken,
      appSecret = p.appSecret
        ? encryptSecret(p.appSecret, key())
        : old?.whatsappAppSecret,
      verifyToken = p.verifyToken
        ? encryptSecret(p.verifyToken, key())
        : old?.whatsappVerifyToken;
    if (p.enabled) {
      if (!p.template)
        throw new Error(
          "Informe o modelo de reposição aprovado na Meta antes de ativar os avisos.",
        );
      if (!useAgent && !p.phoneId)
        throw new Error("Informe o Phone Number ID da conexão manual.");
      await resolveCredentials(
        {
          whatsappPhoneId: useAgent ? "" : p.phoneId,
          whatsappToken: token ?? null,
          whatsappAppSecret: appSecret ?? null,
          whatsappVerifyToken: verifyToken ?? null,
          whatsappApiVersion: p.apiVersion,
        },
        tx,
      );
    }
    await tx.notificationSettings.upsert({
      where: { storeId: STORE },
      create: {
        storeId: STORE,
        whatsappEnabled: p.enabled,
        whatsappPhoneId: useAgent ? "" : p.phoneId,
        whatsappTemplate: p.template,
        whatsappLanguage: p.language,
        whatsappApiVersion: p.apiVersion,
        whatsappToken: token,
        whatsappAppSecret: appSecret,
        whatsappVerifyToken: verifyToken,
      },
      update: {
        whatsappEnabled: p.enabled,
        whatsappPhoneId: useAgent ? "" : p.phoneId,
        whatsappTemplate: p.template,
        whatsappLanguage: p.language,
        whatsappApiVersion: p.apiVersion,
        whatsappToken: token,
        whatsappAppSecret: appSecret,
        whatsappVerifyToken: verifyToken,
      },
    });
    await tx.auditEvent.create({
      data: {
        event: "RESTOCK_CHANNEL_CONFIGURED",
        entity: "Store",
        entityId: STORE,
        actorUserId: actor,
        metadata: {
          enabled: p.enabled,
          source: useAgent ? "agent" : "manual",
          phoneId: useAgent ? "" : p.phoneId,
          template: p.template,
        },
      },
    });
  });
}
export async function subscribeRestock(
  userId: string,
  variantId: string,
  phone: string,
  consent: boolean,
) {
  if (!consent) throw new Error("Confirme que deseja receber este aviso no WhatsApp.");
  const recipient = normalizeWhatsApp(phone);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR UPDATE`;
    await tx.user.findUniqueOrThrow({ where: { id: userId } });
    const settings = await tx.notificationSettings.findUnique({
      where: { storeId: STORE },
    });
    if (!settings?.whatsappEnabled)
      throw new Error(
        "Os avisos por WhatsApp ainda não estão ativados. Tente novamente mais tarde.",
      );
    await tx.$queryRaw`SELECT "variantId" FROM inventory WHERE "variantId"=${variantId} FOR UPDATE`;
    const v = await tx.productVariant.findFirstOrThrow({
      where: {
        id: variantId,
        isActive: true,
        product: { storeId: STORE, status: "ACTIVE" },
      },
      include: { inventory: true },
    });
    if (
      v.inventory &&
      v.inventory.quantityOnHand -
        v.inventory.quantityReserved -
        v.inventory.quantityQuarantined >
        0
    )
      throw new Error("Esta opção já está disponível para compra.");
    const previous = await tx.restockSubscription.findUnique({
      where: { userId_variantId_channel: { userId, variantId, channel: "WHATSAPP" } },
    });
    if (previous && ["WAITING", "QUEUED"].includes(previous.status)) {
      if (previous.recipient !== recipient)
        throw new Error("Cancele o aviso atual na sua conta antes de alterar o número.");
      return previous;
    }
    const active = await tx.restockSubscription.count({
      where: { userId, status: { in: ["WAITING", "QUEUED"] } },
    });
    if (active >= 20)
      throw new Error(
        "Você já possui 20 avisos ativos. Cancele algum antes de criar outro.",
      );
    const id = previous?.id ?? randomUUID(),
      generation = (previous?.generation ?? 0) + 1,
      unsubscribeHash = tokenHash(unsubscribeToken(id, generation));
    const data = {
      status: "WAITING" as const,
      recipient,
      generation,
      unsubscribeHash,
      consentAt: new Date(),
      notifiedAt: null,
    };
    return tx.restockSubscription.upsert({
      where: { userId_variantId_channel: { userId, variantId, channel: "WHATSAPP" } },
      create: { id, userId, variantId, channel: "WHATSAPP", ...data },
      update: data,
    });
  });
}
export async function cancelRestock(userId: string, id: string) {
  return prisma.$transaction(async (tx) => {
    await tx.restockSubscription.findFirstOrThrow({ where: { id, userId } });
    await tx.restockSubscription.update({ where: { id }, data: { status: "CANCELED" } });
  });
}
export async function cancelRestockByToken(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("Link inválido.");
  const changed = await prisma.restockSubscription.updateMany({
    where: { unsubscribeHash: tokenHash(token) },
    data: { status: "CANCELED" },
  });
  if (!changed.count)
    throw new Error("Link inválido ou substituído por uma nova inscrição.");
}

export async function processNotificationJobs(
  options: { limit?: number; fetchImpl?: typeof fetch } = {},
) {
  const settings = await prisma.notificationSettings.findUnique({
    where: { storeId: STORE },
  });
  if (!settings?.whatsappEnabled) return { processed: 0 };
  let credentials: WhatsAppCredentials;
  try {
    credentials = await resolveCredentials(settings);
  } catch {
    return { processed: 0 };
  }
  // A crashed sender may have reached Meta. Never automatically resend an ambiguous request.
  await prisma.notificationJob.updateMany({
    where: { status: "PROCESSING", lockedUntil: { lt: new Date() } },
    data: {
      status: "UNKNOWN",
      error:
        "Processamento interrompido; aguarde confirmação da Meta ou confira a entrega.",
      lockedUntil: null,
    },
  });
  let processed = 0;
  for (let i = 0; i < Math.min(options.limit ?? 10, 50); i++) {
    const job = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM notification_jobs WHERE status='PENDING' AND "nextAttemptAt"<=NOW() ORDER BY "createdAt" FOR UPDATE SKIP LOCKED LIMIT 1`;
      if (!rows[0]) return null;
      return tx.notificationJob.update({
        where: { id: rows[0].id },
        data: {
          status: "PROCESSING",
          attemptKey: randomUUID(),
          lockedUntil: new Date(Date.now() + 120000),
        },
        include: {
          subscription: {
            include: { variant: { include: { inventory: true, product: true } } },
          },
        },
      });
    });
    if (!job) break;
    const s = job.subscription,
      v = s.variant,
      available = v.inventory
        ? v.inventory.quantityOnHand -
          v.inventory.quantityReserved -
          v.inventory.quantityQuarantined
        : 0;
    if (
      s.generation !== job.generation ||
      s.status !== "QUEUED" ||
      !v.isActive ||
      v.product.status !== "ACTIVE"
    ) {
      await prisma.notificationJob.update({
        where: { id: job.id },
        data: { status: "CANCELED", lockedUntil: null },
      });
      continue;
    }
    if (available <= 0) {
      await prisma.notificationJob.update({
        where: { id: job.id },
        data: {
          status: "PENDING",
          nextAttemptAt: new Date(Date.now() + 300000),
          lockedUntil: null,
        },
      });
      continue;
    }
    const payload = job.payload as {
      product: string;
      url: string;
      unsubscribeUrl: string;
    };
    const currentSubscription = await prisma.restockSubscription.findUniqueOrThrow({
      where: { id: s.id },
    });
    if (
      currentSubscription.generation !== job.generation ||
      currentSubscription.status !== "QUEUED"
    ) {
      await prisma.notificationJob.updateMany({
        where: { id: job.id, attemptKey: job.attemptKey },
        data: { status: "CANCELED", lockedUntil: null },
      });
      continue;
    }
    const attemptNumber = job.attempts + 1;
    const sending = await prisma.notificationJob.updateMany({
      where: { id: job.id, status: "PROCESSING", attemptKey: job.attemptKey },
      data: {
        attempts: { increment: 1 },
        firstAttemptAt: job.firstAttemptAt ?? new Date(),
      },
    });
    if (sending.count !== 1) continue;
    try {
      const response = await (options.fetchImpl ?? fetch)(
        `https://graph.facebook.com/${credentials.apiVersion}/${credentials.phoneId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${credentials.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: s.recipient,
            type: "template",
            biz_opaque_callback_data: `${job.id}:${job.attemptKey}`,
            template: {
              name: settings.whatsappTemplate,
              language: { code: settings.whatsappLanguage },
              components: [
                {
                  type: "body",
                  parameters: [payload.product, payload.url, payload.unsubscribeUrl].map(
                    (text) => ({ type: "text", text }),
                  ),
                },
              ],
            },
          }),
          signal: AbortSignal.timeout(15000),
        },
      );
      const result = (await response.json().catch(() => null)) as {
        messages?: { id?: string }[];
      } | null;
      if (response.ok && result?.messages?.[0]?.id) {
        await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM notification_jobs WHERE id=${job.id} FOR UPDATE`;
          const current = await tx.notificationJob.findUniqueOrThrow({
            where: { id: job.id },
          });
          if (
            current.attemptKey !== job.attemptKey ||
            current.status === "CANCELED" ||
            (current.payload as { deliveryStatus?: string })?.deliveryStatus === "failed"
          )
            return;
          await tx.notificationJob.update({
            where: { id: job.id },
            data: {
              status: "SENT",
              providerId: result.messages![0].id!,
              sentAt: new Date(),
              lockedUntil: null,
              error: null,
              firstAttemptAt: current.firstAttemptAt ?? new Date(),
            },
          });
          await tx.restockSubscription.updateMany({
            where: { id: s.id, generation: job.generation, status: "QUEUED" },
            data: { status: "NOTIFIED", notifiedAt: new Date() },
          });
        });
      } else if (response.status === 429 && attemptNumber < 6)
        await prisma.notificationJob.updateMany({
          where: { id: job.id, status: "PROCESSING", attemptKey: job.attemptKey },
          data: {
            status: "PENDING",
            nextAttemptAt: new Date(Date.now() + 60000 * 2 ** attemptNumber),
            lockedUntil: null,
            error: "Limite da Meta; nova tentativa agendada.",
          },
        });
      else
        await prisma.notificationJob.updateMany({
          where: { id: job.id, status: "PROCESSING", attemptKey: job.attemptKey },
          data: {
            status: response.status >= 500 || response.ok ? "UNKNOWN" : "FAILED",
            lockedUntil: null,
            error: `Meta HTTP ${response.status}. Confira o modelo, credenciais e o painel da operadora.`,
          },
        });
    } catch {
      await prisma.notificationJob.updateMany({
        where: { id: job.id, status: "PROCESSING", attemptKey: job.attemptKey },
        data: {
          status: "UNKNOWN",
          lockedUntil: null,
          error:
            "Resposta da Meta não confirmada. Não há reenvio automático para evitar duplicidade.",
        },
      });
    }
    processed++;
  }
  return { processed };
}

function equal(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export async function verifyNotificationWebhook(url: URL) {
  const s = await prisma.notificationSettings.findUnique({ where: { storeId: STORE } });
  if (!s || url.searchParams.get("hub.mode") !== "subscribe") return null;
  let credentials: WhatsAppCredentials;
  try {
    credentials = await resolveCredentials(s);
  } catch {
    return null;
  }
  const value = url.searchParams.get("hub.verify_token") ?? "";
  if (!equal(value, credentials.verifyToken)) return null;
  const challenge = url.searchParams.get("hub.challenge") ?? "";
  return challenge.length <= 200 ? challenge : null;
}
export async function processNotificationStatuses(
  body: Buffer,
  signature: string | null,
) {
  const s = await prisma.notificationSettings.findUnique({ where: { storeId: STORE } });
  if (!s || !signature) return false;
  let credentials: WhatsAppCredentials;
  try {
    credentials = await resolveCredentials(s);
  } catch {
    return false;
  }
  const expected = `sha256=${createHmac("sha256", credentials.appSecret).update(body).digest("hex")}`;
  if (!equal(signature, expected)) return false;
  const payload = JSON.parse(body.toString("utf8")) as {
    entry?: {
      changes?: {
        value?: {
          metadata?: { phone_number_id?: string };
          statuses?: {
            id: string;
            status: string;
            recipient_id?: string;
            biz_opaque_callback_data?: string;
          }[];
        };
      }[];
    }[];
  };
  for (const entry of payload.entry ?? [])
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (value?.metadata?.phone_number_id !== credentials.phoneId) continue;
      for (const status of value.statuses ?? []) {
        if (!["sent", "delivered", "read", "failed"].includes(status.status)) continue;
        const [callbackId, callbackAttempt] =
          status.biz_opaque_callback_data?.split(":") ?? [];
        const job = await prisma.notificationJob.findFirst({
          where: {
            OR: [{ providerId: status.id }, ...(callbackId ? [{ id: callbackId }] : [])],
          },
          include: { subscription: true },
        });
        if (!job || job.subscription.recipient !== status.recipient_id) continue;
        if (callbackAttempt && callbackAttempt !== job.attemptKey) continue;
        // Delivery updates are monotonic; an old sent/failed event never overwrites a delivered/read receipt.
        const current = (job.payload as Record<string, Prisma.JsonValue>).deliveryStatus;
        const rank: Record<string, number> = {
          accepted: 0,
          sent: 1,
          failed: 2,
          delivered: 3,
          read: 4,
        };
        if ((rank[String(current)] ?? -1) > (rank[status.status] ?? 0)) continue;
        await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM notification_jobs WHERE id=${job.id} FOR UPDATE`;
          const latest = await tx.notificationJob.findUniqueOrThrow({
            where: { id: job.id },
          });
          if (callbackAttempt && callbackAttempt !== latest.attemptKey) return;
          const latestDelivery = (latest.payload as Record<string, Prisma.JsonValue>)
            .deliveryStatus;
          if ((rank[String(latestDelivery)] ?? -1) > (rank[status.status] ?? 0)) return;
          await tx.notificationJob.update({
            where: { id: job.id },
            data: {
              status:
                latest.status === "CANCELED"
                  ? "CANCELED"
                  : status.status === "failed"
                    ? "FAILED"
                    : "SENT",
              providerId: status.id,
              sentAt: latest.sentAt ?? new Date(),
              lockedUntil: null,
              error:
                status.status === "failed"
                  ? "A Meta informou falha na entrega. Confira o status da mensagem na operadora."
                  : null,
              payload: {
                ...(latest.payload as Prisma.JsonObject),
                deliveryStatus: status.status,
              },
            },
          });
          if (status.status !== "failed")
            await tx.restockSubscription.updateMany({
              where: {
                id: job.subscriptionId,
                generation: job.generation,
                status: "QUEUED",
              },
              data: { status: "NOTIFIED", notifiedAt: new Date() },
            });
        });
      }
    }
  return true;
}
