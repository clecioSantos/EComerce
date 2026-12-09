import "server-only";
import { randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@/generated/prisma/client";
import { computeRequestHash } from "@/modules/checkout/idempotency";
import { PUBLIC_STOREFRONT_STORE_ID as STORE } from "@/modules/settings/appearance";
import { assertOperator } from "./cash.service";
import { allocateCents, money, weightedCost } from "./money";
import { refreshStockSignals } from "./stock-signals";

export const supplierSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2).max(160),
  document: z.string().trim().max(30).default(""),
  email: z.union([z.email(), z.literal("")]).default(""),
  phone: z.string().trim().max(30).default(""),
  notes: z.string().trim().max(1000).default(""),
  active: z.boolean().default(true),
});
export const receiptSchema = z
  .object({
    supplierId: z
      .string()
      .trim()
      .max(120)
      .nullish()
      .transform((v) => v || null),
    invoice: z.string().trim().max(100).default(""),
    notes: z.string().trim().max(1000).default(""),
    freight: money.default(0),
    idempotencyKey: z.uuid(),
    items: z
      .array(
        z.object({
          variantId: z.string().min(1),
          quantity: z.number().int().min(0).max(100000),
          unitCost: z
            .number()
            .finite()
            .min(0)
            .max(9999999)
            .multipleOf(0.0001)
            .nullish()
            .transform((cost) => cost ?? null),
        }),
      )
      .min(1)
      .max(100)
      .transform((items) => items.filter((item) => item.quantity > 0))
      .refine(
        (items) => items.length > 0,
        "Adicione pelo menos um produto com quantidade maior que zero.",
      ),
  })
  .refine(
    (v) => new Set(v.items.map((i) => i.variantId)).size === v.items.length,
    "Agrupe as quantidades de cada variante.",
  );
export async function saveSupplier(actor: string, value: unknown) {
  const p = supplierSchema.parse(value);
  return prisma.$transaction(async (tx) => {
    await assertOperator(tx, actor);
    const data = {
      name: p.name,
      document: p.document || null,
      email: p.email || null,
      phone: p.phone || null,
      notes: p.notes || null,
      active: p.active,
    };
    if (p.id) {
      await tx.supplier.findFirstOrThrow({ where: { id: p.id, storeId: STORE } });
      return tx.supplier.update({ where: { id: p.id }, data });
    }
    return tx.supplier.create({ data: { ...data, storeId: STORE } });
  });
}
export async function receivePurchase(actor: string, value: unknown) {
  const p = receiptSchema.parse(value),
    key = `purchase:${actor}:${p.idempotencyKey}`,
    hash = computeRequestHash({
      ...p,
      items: [...p.items].sort((a, b) => a.variantId.localeCompare(b.variantId)),
    });
  return prisma.$transaction(
    async (tx) => {
      await assertOperator(tx, actor);
      // A store-scoped purchase advisory lock serializes retries before inventory and cost changes.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))::text`;
      const repeated = await tx.purchaseReceipt.findUnique({
        where: { idempotencyKey: key },
      });
      if (repeated) {
        if (repeated.requestHash !== hash)
          throw new Error("Chave de recebimento reutilizada com outros dados.");
        return repeated;
      }
      if (p.supplierId)
        await tx.supplier.findFirstOrThrow({
          where: { id: p.supplierId, storeId: STORE, active: true },
        });
      const ids = p.items.map((i) => i.variantId).sort();
      await tx.$queryRaw(
        Prisma.sql`SELECT "variantId" FROM inventory WHERE "variantId" IN (${Prisma.join(ids)}) ORDER BY "variantId" FOR UPDATE`,
      );
      const variants = await tx.productVariant.findMany({
          where: { id: { in: ids }, product: { storeId: STORE } },
          include: { inventory: true, product: { select: { currency: true } } },
        }),
        byId = new Map(variants.map((v) => [v.id, v]));
      const freight = allocateCents(
          p.freight,
          p.items.map((i) => i.quantity),
        ),
        lines = p.items.map((i, n) => {
          const v = byId.get(i.variantId);
          if (!v?.inventory) throw new Error("Variante ou estoque não encontrado.");
          if (v.product.currency !== "BRL")
            throw new Error("Recebimentos e custos de fornecedor operam em BRL.");
          const total = new Decimal(i.unitCost ?? 0)
            .mul(i.quantity)
            .plus(freight[n])
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
            .toNumber();
          return {
            ...i,
            freightShare: freight[n],
            totalCost: total,
            previousCost: v.averageCost == null ? null : Number(v.averageCost),
            averageCost:
              i.unitCost == null
                ? null
                : weightedCost(
                    v.averageCost == null ? null : Number(v.averageCost),
                    v.inventory.quantityOnHand,
                    i.quantity,
                    total,
                  ),
          };
        });
      const total = lines
        .reduce((sum, l) => sum.plus(l.totalCost), new Decimal(0))
        .toNumber();
      if (total > 99999999.99) throw new Error("Valor do recebimento excedeu o limite.");
      const receipt = await tx.purchaseReceipt.create({
        data: {
          storeId: STORE,
          supplierId: p.supplierId,
          actorUserId: actor,
          number: `ENT-${new Date().getUTCFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`,
          invoice: p.invoice || null,
          notes: p.notes || null,
          freight: p.freight,
          total,
          idempotencyKey: key,
          requestHash: hash,
          lines: { create: lines },
        },
      });
      for (const line of lines) {
        await tx.productVariant.update({
          where: { id: line.variantId },
          data: { averageCost: line.averageCost },
        });
        const inventory = await tx.inventory.update({
          where: { variantId: line.variantId },
          data: { quantityOnHand: { increment: line.quantity } },
        });
        await tx.inventoryMovement.create({
          data: {
            inventoryId: inventory.id,
            variantId: line.variantId,
            type: "IN",
            quantity: line.quantity,
            referenceId: receipt.id,
            userId: actor,
            reason: "Entrada de mercadorias recebida de fornecedor",
          },
        });
      }
      await refreshStockSignals(tx, ids);
      await tx.auditEvent.create({
        data: {
          event: "PURCHASE_RECEIVED",
          entity: "PurchaseReceipt",
          entityId: receipt.id,
          actorUserId: actor,
          metadata: { total, supplierId: p.supplierId },
        },
      });
      return receipt;
    },
    { timeout: 20000 },
  );
}
export async function setInitialCost(
  actor: string,
  variantId: string,
  cost: number,
  note: string,
) {
  if (!Number.isFinite(cost) || cost < 0 || cost > 9999999 || note.trim().length < 5)
    throw new Error("Informe custo válido e justificativa.");
  return prisma.$transaction(async (tx) => {
    await assertOperator(tx, actor);
    await tx.$queryRaw`SELECT "variantId" FROM inventory WHERE "variantId"=${variantId} FOR UPDATE`;
    const before = await tx.productVariant.findFirstOrThrow({
      where: { id: variantId, product: { storeId: STORE } },
    });
    const updated = await tx.productVariant.update({
      where: { id: variantId },
      data: { averageCost: new Decimal(cost).toDecimalPlaces(4).toNumber() },
    });
    await tx.auditEvent.create({
      data: {
        event: "VARIANT_COST_CHANGED",
        entity: "ProductVariant",
        entityId: variantId,
        actorUserId: actor,
        metadata: { previous: before.averageCost?.toString() ?? null, cost, note },
      },
    });
    return updated;
  });
}
