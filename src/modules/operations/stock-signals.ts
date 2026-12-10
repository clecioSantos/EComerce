import "server-only";
import { createHash, createHmac } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getEnv } from "@/lib/env";
import { PUBLIC_STOREFRONT_STORE_ID as STORE } from "@/modules/settings/appearance";

export function unsubscribeToken(id: string, generation: number) {
  return createHmac("sha256", getEnv().AUTH_SECRET)
    .update(`restock:${id}:${generation}`)
    .digest("hex");
}
export function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
export async function refreshStockSignals(tx: Prisma.TransactionClient, ids: string[]) {
  if (!ids.length) return;
  const variants = await tx.productVariant.findMany({
    where: { id: { in: [...new Set(ids)] }, product: { storeId: STORE } },
    include: {
      inventory: true,
      product: { select: { name: true, slug: true, status: true } },
      stockAlert: true,
      attributes: { include: { attribute: true, attributeValue: true } },
    },
  });
  for (const v of variants) {
    if (!v.inventory) continue;
    const available =
        v.inventory.quantityOnHand -
        v.inventory.quantityReserved -
        v.inventory.quantityQuarantined,
      threshold = v.inventory.reorderLevel,
      active = v.isActive && v.product.status === "ACTIVE" && available <= threshold;
    const old = v.stockAlert;
    if (!old)
      await tx.stockAlert.upsert({
        where: { variantId: v.id },
        create: { variantId: v.id, available, threshold, active },
        update: { available, threshold, active },
      });
    else if (
      old.available !== available ||
      old.threshold !== threshold ||
      old.active !== active
    )
      await tx.stockAlert.update({
        where: { id: old.id },
        data: {
          available,
          threshold,
          active,
          ...(!old.active && active
            ? { acknowledgedAt: null, acknowledgedBy: null, createdAt: new Date() }
            : {}),
        },
      });
    if (available <= 0 || !v.isActive || v.product.status !== "ACTIVE") continue;
    const waiting = await tx.restockSubscription.findMany({
      where: { variantId: v.id, status: "WAITING" },
      take: 200,
      orderBy: { createdAt: "asc" },
    });
    for (const s of waiting) {
      const url = getEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
      const label =
        v.attributes
          .map((a) => `${a.attribute.name}: ${a.attributeValue.value}`)
          .join(" · ") ||
        v.name ||
        v.sku;
      await tx.notificationJob.upsert({
        where: {
          subscriptionId_generation: { subscriptionId: s.id, generation: s.generation },
        },
        create: {
          subscriptionId: s.id,
          generation: s.generation,
          payload: {
            product: `${v.product.name} · ${label}`,
            url: `${url}/produtos/${encodeURIComponent(v.product.slug)}`,
            unsubscribeUrl: `${url}/avisos/cancelar/${unsubscribeToken(s.id, s.generation)}`,
          },
        },
        update: {},
      });
      await tx.restockSubscription.updateMany({
        where: { id: s.id, generation: s.generation, status: "WAITING" },
        data: {
          status: "QUEUED",
          unsubscribeHash: tokenHash(unsubscribeToken(s.id, s.generation)),
        },
      });
    }
  }
}
export async function syncStockSignals() {
  const rows = await prisma.productVariant.findMany({
    where: { product: { storeId: STORE } },
    select: { id: true },
  });
  for (const r of rows)
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "variantId" FROM inventory WHERE "variantId"=${r.id} FOR UPDATE`;
      await refreshStockSignals(tx, [r.id]);
    });
  return rows.length;
}
