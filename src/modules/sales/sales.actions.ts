"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/dal";
import { cancelInStoreSaleSchema, inStoreCartSchema, inStoreSaleSchema } from "./schemas";
import {
  cancelInStoreSale,
  createInStoreSale,
  quoteInStoreSale,
  searchSaleVariants,
  type InStoreQuote,
  type SaleVariant,
} from "./sales.service";

function message(error: unknown) {
  if (error instanceof z.ZodError)
    return error.issues[0]?.message ?? "Confira os dados da venda.";
  if (error instanceof Error && !error.name.startsWith("Prisma")) {
    if (["UNAUTHENTICATED", "FORBIDDEN"].includes(error.message))
      return "Acesso restrito a administradores.";
    return error.message;
  }
  console.error("[in-store-sales] Operação não concluída.", error);
  return "Não foi possível concluir a operação. Atualize os produtos e tente novamente.";
}

function refreshSales() {
  for (const path of [
    "/admin",
    "/admin/vendas",
    "/admin/pedidos",
    "/admin/estoque",
    "/produtos",
    "/carrinho",
  ])
    revalidatePath(path);
  revalidatePath("/produtos/[slug]", "page");
  revalidatePath("/admin/pedidos/[id]", "page");
}

export async function searchSaleVariantsAction(
  search: string,
): Promise<{ ok: true; variants: SaleVariant[] } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    return {
      ok: true,
      variants: await searchSaleVariants(z.string().max(120).parse(search)),
    };
  } catch (error) {
    return { ok: false, error: message(error) };
  }
}

export async function quoteInStoreSaleAction(
  input: unknown,
): Promise<{ ok: true; quote: InStoreQuote } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    return { ok: true, quote: await quoteInStoreSale(inStoreCartSchema.parse(input)) };
  } catch (error) {
    return { ok: false, error: message(error) };
  }
}

export async function createInStoreSaleAction(
  input: unknown,
): Promise<
  | { ok: true; orderId: string; number: string; status: string }
  | { ok: false; error: string }
> {
  try {
    const actor = await requireAdmin();
    const order = await createInStoreSale(actor.id, inStoreSaleSchema.parse(input));
    refreshSales();
    return { ok: true, orderId: order.id, number: order.number, status: order.status };
  } catch (error) {
    return { ok: false, error: message(error) };
  }
}

export async function cancelInStoreSaleAction(
  input: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const actor = await requireAdmin();
    const parsed = cancelInStoreSaleSchema.parse(input);
    await cancelInStoreSale(actor.id, parsed.orderId, parsed.reason);
    refreshSales();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: message(error) };
  }
}
