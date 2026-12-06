import "server-only";
import Decimal from "decimal.js";
import type { Prisma } from "@/generated/prisma/client";
import { weightedCost } from "./money";
/** The inventory row is locked and already includes the returned units. */
export async function restoreStockCost(
  tx: Prisma.TransactionClient,
  variantId: string,
  quantity: number,
  unitCost: Prisma.Decimal | null,
) {
  const v = await tx.productVariant.findUniqueOrThrow({
    where: { id: variantId },
    include: { inventory: true },
  });
  if (!v.inventory) throw new Error("Estoque não encontrado para recompor custo.");
  const cost =
    unitCost == null
      ? null
      : weightedCost(
          v.averageCost == null ? null : Number(v.averageCost),
          v.inventory.quantityOnHand - quantity,
          quantity,
          new Decimal(unitCost.toString()).mul(quantity).toNumber(),
        );
  await tx.productVariant.update({
    where: { id: variantId },
    data: { averageCost: cost },
  });
}
