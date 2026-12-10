import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { InventoryError } from "@/modules/inventory/inventory";
import { refreshStockSignals } from "@/modules/operations/stock-signals";

/** Uses the same inventory row lock as online reservations; never sells a reserved unit or a backorder. */
export async function sellInStoreStock(
  tx: Prisma.TransactionClient,
  input: {
    variantId: string;
    quantity: number;
    orderId: string;
    actorId: string;
  },
) {
  if (!Number.isSafeInteger(input.quantity) || input.quantity <= 0)
    throw new InventoryError("Quantidade inválida.");
  const affected = await tx.$executeRaw`
    UPDATE "inventory"
    SET "quantityOnHand" = "quantityOnHand" - ${input.quantity}, "updatedAt" = NOW()
    WHERE "variantId" = ${input.variantId}
      AND "quantityOnHand" - "quantityReserved" - "quantityQuarantined" >= ${input.quantity}`;
  if (affected !== 1)
    throw new InventoryError(
      "Estoque disponível insuficiente. Outra venda ou reserva pode ter utilizado essas unidades. Atualize a venda.",
    );
  const inventory = await tx.inventory.findUniqueOrThrow({
    where: { variantId: input.variantId },
  });
  await tx.inventoryMovement.create({
    data: {
      inventoryId: inventory.id,
      variantId: input.variantId,
      type: "OUT",
      quantity: input.quantity,
      referenceId: input.orderId,
      userId: input.actorId,
      reason: "Venda presencial concluída",
    },
  });
  await refreshStockSignals(tx, [input.variantId]);
}
