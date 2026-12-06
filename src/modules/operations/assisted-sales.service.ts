import "server-only";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getEnv } from "@/lib/env";
import { encryptSecret, decryptSecret, deriveKey } from "@/lib/crypto";
import { computeRequestHash } from "@/modules/checkout/idempotency";
import { prepareSale } from "@/modules/sales/sales.service";
import { PUBLIC_STOREFRONT_STORE_ID as STORE } from "@/modules/settings/appearance";
import { assertOperator, type Tx } from "./cash.service";
import { refreshStockSignals } from "./stock-signals";

const key = () =>
  deriveKey(getEnv().PAYMENT_TOKEN_ENCRYPTION_KEY ?? getEnv().AUTH_SECRET);
export const assistedSaleSchema = z
  .object({
    idempotencyKey: z.uuid(),
    customerName: z.string().trim().max(160).default(""),
    note: z.string().trim().max(500).default(""),
    expiresMinutes: z.number().int().min(5).max(1440),
    expectedTotal: z.number().finite().min(0).max(99999999.99),
    items: z
      .array(
        z.object({
          variantId: z.string().min(1),
          quantity: z.number().int().min(1).max(999),
        }),
      )
      .min(1)
      .max(50),
  })
  .refine(
    (p) => new Set(p.items.map((i) => i.variantId)).size === p.items.length,
    "Agrupe as variantes repetidas.",
  );
export function assistedUrl(token: string) {
  return `${getEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")}/venda/${token}`;
}
export function revealAssistedUrl(s: { tokenCipher: string }) {
  return assistedUrl(decryptSecret(s.tokenCipher, key()));
}
export async function createAssistedSale(actor: string, value: unknown) {
  const p = assistedSaleSchema.parse(value),
    idempotencyKey = `assisted:${actor}:${p.idempotencyKey}`,
    hash = computeRequestHash({
      ...p,
      items: [...p.items].sort((a, b) => a.variantId.localeCompare(b.variantId)),
    });
  return prisma.$transaction(
    async (tx) => {
      await assertOperator(tx, actor);
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${idempotencyKey}))::text`;
      const repeated = await tx.assistedSale.findUnique({ where: { idempotencyKey } });
      if (repeated) {
        if (repeated.requestHash !== hash)
          throw new Error("Chave deste link já utilizada com outros dados.");
        return {
          id: repeated.id,
          url: revealAssistedUrl(repeated),
          expiresAt: repeated.expiresAt.toISOString(),
        };
      }
      const ids = p.items.map((i) => i.variantId).sort();
      await tx.$queryRaw(
        Prisma.sql`SELECT "variantId" FROM inventory WHERE "variantId" IN (${Prisma.join(ids)}) ORDER BY "variantId" FOR UPDATE`,
      );
      const quote = await prepareSale(tx, { items: p.items });
      if (
        Math.round(quote.pricing.grandTotal * 100) !== Math.round(p.expectedTotal * 100)
      )
        throw new Error("O preço mudou. Confira a venda antes de gerar o link.");
      const token = randomBytes(32).toString("hex"),
        cart = await tx.cart.create({
          data: {
            storeId: STORE,
            sessionToken: randomUUID(),
            currency: quote.currency,
            items: {
              create: quote.lines.map((l) => ({
                productId: l.productId,
                variantId: l.id,
                quantity: l.quantity,
              })),
            },
          },
        });
      const sale = await tx.assistedSale.create({
        data: {
          storeId: STORE,
          cartId: cart.id,
          tokenHash: createHash("sha256").update(token).digest("hex"),
          tokenCipher: encryptSecret(token, key()),
          idempotencyKey,
          requestHash: hash,
          createdBy: actor,
          customerName: p.customerName || null,
          note: p.note || null,
          expiresAt: new Date(Date.now() + p.expiresMinutes * 60000),
          lines: { create: p.items },
        },
      });
      for (const line of p.items) {
        const changed =
          await tx.$executeRaw`UPDATE inventory SET "quantityReserved"="quantityReserved"+${line.quantity},"updatedAt"=NOW() WHERE "variantId"=${line.variantId} AND "quantityOnHand"-"quantityReserved"-"quantityQuarantined">=${line.quantity}`;
        if (changed !== 1)
          throw new Error("Outra venda utilizou o estoque. Confira novamente.");
        const inv = await tx.inventory.findUniqueOrThrow({
          where: { variantId: line.variantId },
        });
        await tx.inventoryMovement.create({
          data: {
            inventoryId: inv.id,
            variantId: line.variantId,
            type: "RESERVATION",
            quantity: line.quantity,
            referenceId: sale.id,
            userId: actor,
            reason: "Reserva para link de venda assistida",
          },
        });
      }
      await refreshStockSignals(tx, ids);
      await tx.auditEvent.create({
        data: {
          event: "ASSISTED_SALE_CREATED",
          entity: "AssistedSale",
          entityId: sale.id,
          actorUserId: actor,
          metadata: { expiresMinutes: p.expiresMinutes, total: p.expectedTotal },
        },
      });
      return {
        id: sale.id,
        url: assistedUrl(token),
        expiresAt: sale.expiresAt.toISOString(),
      };
    },
    { timeout: 20000 },
  );
}

export async function releaseAssistedSale(
  id: string,
  reason: "EXPIRED" | "CANCELED",
  actor?: string,
) {
  return prisma.$transaction(async (tx) => {
    if (actor) await assertOperator(tx, actor);
    await tx.$queryRaw`SELECT id FROM assisted_sales WHERE id=${id} AND "storeId"=${STORE} FOR UPDATE`;
    const sale = await tx.assistedSale.findFirstOrThrow({
      where: { id, storeId: STORE },
      include: { lines: true },
    });
    if (sale.status !== "ACTIVE") return sale;
    if (reason === "EXPIRED" && sale.expiresAt > new Date()) return sale;
    const ids = sale.lines.map((i) => i.variantId).sort();
    await tx.$queryRaw(
      Prisma.sql`SELECT "variantId" FROM inventory WHERE "variantId" IN (${Prisma.join(ids)}) ORDER BY "variantId" FOR UPDATE`,
    );
    for (const line of sale.lines) {
      const changed =
        await tx.$executeRaw`UPDATE inventory SET "quantityReserved"="quantityReserved"-${line.quantity},"updatedAt"=NOW() WHERE "variantId"=${line.variantId} AND "quantityReserved">=${line.quantity}`;
      if (changed !== 1)
        throw new Error("Reserva do link inconsistente. Confira o estoque.");
      const inv = await tx.inventory.findUniqueOrThrow({
        where: { variantId: line.variantId },
      });
      await tx.inventoryMovement.create({
        data: {
          inventoryId: inv.id,
          variantId: line.variantId,
          type: "RELEASE",
          quantity: line.quantity,
          referenceId: id,
          userId: actor,
          reason:
            reason === "EXPIRED"
              ? "Link de venda expirado"
              : "Link de venda cancelado pelo administrador",
        },
      });
    }
    const updated = await tx.assistedSale.update({
      where: { id },
      data: { status: reason },
    });
    await refreshStockSignals(tx, ids);
    return updated;
  });
}
export async function expireAssistedSales() {
  const rows = await prisma.assistedSale.findMany({
    where: { storeId: STORE, status: "ACTIVE", expiresAt: { lte: new Date() } },
    select: { id: true },
    take: 200,
  });
  for (const r of rows) await releaseAssistedSale(r.id, "EXPIRED");
  return rows.length;
}

export async function claimAssistedSale(token: string, userId: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("Link inválido.");
  const hash = createHash("sha256").update(token).digest("hex");
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM assisted_sales WHERE "tokenHash"=${hash} AND "storeId"=${STORE} FOR UPDATE`;
    const sale = await tx.assistedSale.findFirstOrThrow({
      where: { tokenHash: hash, storeId: STORE },
      include: { cart: true, convertedOrder: { select: { id: true, status: true } } },
    });
    await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (sale.claimedById && sale.claimedById !== userId)
      throw new Error("Este link já foi vinculado a outro cliente.");
    if (
      sale.status === "CONVERTED" &&
      sale.convertedOrder &&
      !["CANCELED", "EXPIRED"].includes(sale.convertedOrder.status)
    )
      return { orderId: sale.convertedOrder.id, sessionToken: null };
    if (
      sale.status !== "ACTIVE" ||
      sale.expiresAt <= new Date() ||
      sale.cart.status !== "ACTIVE"
    )
      throw new Error("O link expirou ou foi encerrado. Solicite outro ao vendedor.");
    await tx.assistedSale.update({
      where: { id: sale.id },
      data: { claimedById: userId },
    });
    return { orderId: null, sessionToken: sale.cart.sessionToken };
  });
}

/** Called before order creation, while the link row and inventory rows are locked. */
export async function transferAssistedReservation(
  tx: Tx,
  id: string,
  userId: string | null,
  items: { variantId: string; quantity: number }[],
) {
  const sale = await tx.assistedSale.findFirstOrThrow({
    where: { id, storeId: STORE },
    include: { lines: true },
  });
  if (
    sale.status !== "ACTIVE" ||
    sale.expiresAt <= new Date() ||
    sale.claimedById !== userId
  )
    throw new Error("Reserva do link expirada, encerrada ou vinculada a outro cliente.");
  const expected = new Map(sale.lines.map((i) => [i.variantId, i.quantity]));
  if (
    items.length !== expected.size ||
    items.some((i) => expected.get(i.variantId) !== i.quantity)
  )
    throw new Error(
      "Os itens do link foram alterados. Solicite um novo link ao vendedor.",
    );
  for (const line of sale.lines) {
    const changed =
      await tx.$executeRaw`UPDATE inventory SET "quantityReserved"="quantityReserved"-${line.quantity} WHERE "variantId"=${line.variantId} AND "quantityReserved">=${line.quantity}`;
    if (changed !== 1) throw new Error("Reserva de estoque inconsistente.");
    const inv = await tx.inventory.findUniqueOrThrow({
      where: { variantId: line.variantId },
    });
    await tx.inventoryMovement.create({
      data: {
        inventoryId: inv.id,
        variantId: line.variantId,
        type: "RELEASE",
        quantity: line.quantity,
        referenceId: id,
        reason: "Transferência da reserva do link para o pedido",
      },
    });
  }
}
