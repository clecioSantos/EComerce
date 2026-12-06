"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import { PUBLIC_STOREFRONT_STORE_ID as STORE } from "@/modules/settings/appearance";
import { openCash, manualCash, closeCash } from "./cash.service";
import { methods, money, signedMoney } from "./money";
import { saveSupplier, receivePurchase, setInitialCost } from "./purchases.service";
import { recordOrderExpense, setSoldItemCost } from "./finance.service";
import { createAssistedSale, releaseAssistedSale } from "./assisted-sales.service";
import { listContacts, indexHistoricalCustomers } from "./contacts.service";
import { saveNotificationSettings } from "./notifications.service";
import { refreshStockSignals } from "./stock-signals";

function message(error: unknown) {
  if (error instanceof z.ZodError)
    return error.issues[0]?.message ?? "Confira os campos.";
  if (error instanceof Error && ["FORBIDDEN", "UNAUTHENTICATED"].includes(error.message))
    return "Acesso restrito a administradores.";
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}
function refresh() {
  for (const path of [
    "/admin",
    "/admin/caixa",
    "/admin/entradas",
    "/admin/fornecedores",
    "/admin/financeiro",
    "/admin/reposicao",
    "/admin/links",
    "/admin/clientes",
    "/admin/vendas",
    "/admin/estoque",
    "/admin/devolucoes",
  ])
    revalidatePath(path);
  revalidatePath("/admin/pedidos/[id]", "page");
  revalidatePath("/admin/clientes/historico/[id]", "page");
  revalidatePath("/produtos/[slug]", "page");
}
export async function operationAction(operation: string, input: unknown) {
  try {
    const actor = (await requireAdmin()).id,
      p = z.record(z.string(), z.string().max(20000)).parse(input),
      key = z.uuid().parse(p.requestKey);
    switch (operation) {
      case "openCash":
        await openCash(actor, money.parse(Number(p.openingAmount)), key);
        break;
      case "cashEntry":
        await manualCash(actor, {
          kind: z.enum(["DEPOSIT", "WITHDRAWAL", "EXPENSE"]).parse(p.kind),
          method: z.enum(methods).parse(p.method),
          amount: money.positive().parse(Number(p.amount)),
          note: z.string().trim().min(5).max(500).parse(p.note),
          key,
        });
        break;
      case "closeCash": {
        if (p.confirmed !== "on") throw new Error("Confirme a conferência dos valores.");
        const counted = Object.fromEntries(
          methods.map((m) => [m, signedMoney.parse(Number(p[`counted_${m}`]))]),
        ) as Record<(typeof methods)[number], number>;
        if (counted.CASH < 0)
          throw new Error("O dinheiro contado não pode ser negativo.");
        await closeCash(actor, p.id, counted, p.note ?? "", p.acknowledged === "on");
        break;
      }
      case "supplier":
        await saveSupplier(actor, { ...p, active: p.active === "on" });
        break;
      case "variantCost":
        await setInitialCost(actor, p.id, Number(p.cost), p.note ?? "");
        break;
      case "itemCost":
        await setSoldItemCost(actor, p.id, Number(p.cost), p.note ?? "");
        break;
      case "expense":
        await recordOrderExpense(actor, {
          ...p,
          amount: Number(p.amount),
          idempotencyKey: key,
        });
        break;
      case "threshold": {
        const level = z.number().int().min(0).max(1000000).parse(Number(p.level));
        await prisma.$transaction(async (tx) => {
          const v = await tx.productVariant.findFirstOrThrow({
            where: { id: p.id, product: { storeId: STORE } },
          });
          await tx.inventory.update({
            where: { variantId: v.id },
            data: { reorderLevel: level },
          });
          await refreshStockSignals(tx, [v.id]);
          await tx.auditEvent.create({
            data: {
              event: "REORDER_LEVEL_CHANGED",
              entity: "ProductVariant",
              entityId: v.id,
              actorUserId: actor,
              metadata: { level },
            },
          });
        });
        break;
      }
      case "ackAlert":
        await prisma.stockAlert.updateMany({
          where: { id: p.id, variant: { product: { storeId: STORE } } },
          data: { acknowledgedAt: new Date(), acknowledgedBy: actor },
        });
        break;
      case "cancelLink":
        await releaseAssistedSale(p.id, "CANCELED", actor);
        break;
      case "syncContacts":
        await indexHistoricalCustomers(200);
        break;
      case "assignCustomer": {
        await prisma.$transaction(async (tx) => {
          const contact = await tx.customerContact.findFirstOrThrow({
            where: { id: p.contactId, storeId: STORE },
          });
          await tx.order.findFirstOrThrow({ where: { id: p.id, storeId: STORE } });
          await tx.order.update({
            where: { id: p.id },
            data: { customerContactId: contact.id, crmIndexedAt: new Date() },
          });
          await tx.auditEvent.create({
            data: {
              event: "ORDER_CUSTOMER_LINKED",
              entity: "Order",
              entityId: p.id,
              actorUserId: actor,
              metadata: { contactId: contact.id },
            },
          });
        });
        break;
      }
      case "contact": {
        const data = z
          .object({
            name: z.string().trim().min(2).max(160),
            phone: z.string().max(30),
            email: z.union([z.email(), z.literal("")]),
            preferences: z.string().max(2000),
            notes: z.string().max(2000),
          })
          .parse(p);
        await prisma.$transaction(async (tx) => {
          await tx.customerContact.findFirstOrThrow({
            where: { id: p.id, storeId: STORE },
          });
          await tx.customerContact.update({
            where: { id: p.id },
            data: {
              name: data.name,
              phone: data.phone || null,
              preferences: data.preferences,
              notes: data.notes,
            },
          });
          await tx.auditEvent.create({
            data: {
              event: "CUSTOMER_PREFERENCES_UPDATED",
              entity: "CustomerContact",
              entityId: p.id,
              actorUserId: actor,
            },
          });
        });
        break;
      }
      case "notifications":
        await saveNotificationSettings(actor, {
          enabled: p.enabled === "on",
          useAgent:
            p.source === "agent" ? true : p.source === "manual" ? false : undefined,
          phoneId: p.phoneId ?? "",
          template: p.template ?? "",
          language: p.language ?? "pt_BR",
          apiVersion: p.apiVersion ?? "v27.0",
          token: p.token ?? "",
          appSecret: p.appSecret ?? "",
          verifyToken: p.verifyToken ?? "",
        });
        break;
      case "retryNotification": {
        if (p.confirmed !== "on" || p.note?.trim().length < 10)
          throw new Error("Confira a entrega na Meta e justifique antes de reprocessar.");
        await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM notification_jobs WHERE id=${p.id} FOR UPDATE`;
          const job = await tx.notificationJob.findFirstOrThrow({
            where: {
              id: p.id,
              subscription: { variant: { product: { storeId: STORE } } },
            },
            include: { subscription: true },
          });
          if (!["FAILED", "UNKNOWN"].includes(job.status))
            throw new Error("Esta mensagem não está disponível para reprocessamento.");
          if (
            job.subscription.status === "CANCELED" ||
            job.generation !== job.subscription.generation
          )
            throw new Error("A inscrição foi cancelada ou substituída.");
          await tx.notificationJob.update({
            where: { id: job.id },
            data: {
              status: "PENDING",
              nextAttemptAt: new Date(),
              lockedUntil: null,
              error: null,
              providerId: null,
              attemptKey: null,
              payload: {
                ...(job.payload as Record<string, string>),
                deliveryStatus: "retry_pending",
              },
            },
          });
          await tx.restockSubscription.update({
            where: { id: job.subscriptionId },
            data: { status: "QUEUED" },
          });
          await tx.auditEvent.create({
            data: {
              event: "RESTOCK_MESSAGE_RETRY_APPROVED",
              entity: "NotificationJob",
              entityId: job.id,
              actorUserId: actor,
              metadata: { previous: job.status, note: p.note },
            },
          });
        });
        break;
      }
      default:
        throw new Error("Operação inválida.");
    }
    refresh();
    return { ok: true as const };
  } catch (error) {
    return { ok: false as const, error: message(error) };
  }
}
export async function purchaseAction(value: unknown) {
  try {
    const actor = (await requireAdmin()).id;
    const receipt = await receivePurchase(actor, value);
    refresh();
    return { ok: true as const, id: receipt.id, number: receipt.number };
  } catch (error) {
    return { ok: false as const, error: message(error) };
  }
}
export async function assistedSaleAction(value: unknown) {
  try {
    const actor = (await requireAdmin()).id;
    const sale = await createAssistedSale(actor, value);
    refresh();
    return { ok: true as const, ...sale };
  } catch (error) {
    return { ok: false as const, error: message(error) };
  }
}
export async function searchContactsAction(query: string) {
  try {
    await requireAdmin();
    return { ok: true as const, contacts: await listContacts(query) };
  } catch (error) {
    return { ok: false as const, error: message(error) };
  }
}
