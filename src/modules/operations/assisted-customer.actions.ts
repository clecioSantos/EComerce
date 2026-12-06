"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import { CART_COOKIE, readCartToken } from "@/modules/cart/cart.service";
import { releaseAssistedSale } from "./assisted-sales.service";
export async function leaveAssistedSaleAction(id: string) {
  try {
    const user = await requireUser(),
      token = await readCartToken();
    const sale = await prisma.assistedSale.findFirst({
      where: { id, claimedById: user.id, cart: { sessionToken: token ?? "" } },
    });
    if (!sale || sale.status !== "ACTIVE")
      throw new Error("Esta reserva já foi encerrada ou gerou um pedido.");
    await releaseAssistedSale(sale.id, "CANCELED");
    (await cookies()).delete(CART_COOKIE);
    revalidatePath("/checkout");
    revalidatePath("/carrinho");
    return { ok: true as const };
  } catch {
    return {
      ok: false as const,
      error:
        "Não foi possível sair da reserva. Consulte seus pedidos ou solicite ajuda à loja.",
    };
  }
}
