import "server-only";
import type { Prisma } from "@/generated/prisma/client";

export async function assertNoReturnMovements(
  tx: Prisma.TransactionClient,
  orderId: string,
  allowRefundPending = false,
) {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      refundPending: true,
      returns: { take: 1, select: { id: true } },
      exchangeFor: { select: { id: true } },
    },
  });
  if (order.returns.length || order.exchangeFor)
    throw new Error(
      "Este pedido tem devolução ou troca vinculada. Use o módulo Devoluções e trocas para evitar duplicar estoque e reembolso.",
    );
  if (order.refundPending && !allowRefundPending)
    throw new Error("Há um estorno integral em processamento neste pedido.");
}
