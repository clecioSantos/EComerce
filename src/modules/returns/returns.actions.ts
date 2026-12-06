"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/dal";
import {
  inspectReturnLine,
  receiveReturn,
  quoteReturn,
  refundReturn,
  settleReturnManually,
} from "./returns.service";
import { receiveReturnSchema, returnQuoteSchema } from "./schemas";

function message(error: unknown, fallback: string) {
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? fallback;
  if (error instanceof Error && ["FORBIDDEN", "UNAUTHENTICATED"].includes(error.message))
    return "Acesso restrito a administradores.";
  return error instanceof Error ? error.message : fallback;
}

function refresh() {
  for (const path of [
    "/admin",
    "/admin/devolucoes",
    "/admin/pedidos",
    "/admin/vendas",
    "/admin/estoque",
    "/conta/pedidos",
  ])
    revalidatePath(path);
  revalidatePath("/admin/pedidos/[id]", "page");
  revalidatePath("/conta/pedidos/[id]", "page");
  revalidatePath("/produtos/[slug]", "page");
}
export async function quoteReturnAction(value: unknown) {
  try {
    const admin = await requireAdmin();
    const quote = await quoteReturn(admin.id, returnQuoteSchema.parse(value));
    return { ok: true as const, quote };
  } catch (error) {
    return {
      ok: false as const,
      error: message(error, "Não foi possível conferir os valores."),
    };
  }
}
export async function receiveReturnAction(value: unknown) {
  try {
    const admin = await requireAdmin();
    const record = await receiveReturn(admin.id, receiveReturnSchema.parse(value));
    refresh();
    return {
      ok: true as const,
      id: record.id,
      number: record.number,
      pending: record.settlementStatus !== "SETTLED",
    };
  } catch (error) {
    return {
      ok: false as const,
      error: message(error, "Não foi possível registrar a devolução."),
    };
  }
}
const settleSchema = z.object({
  id: z.string().min(1).max(120),
  confirmed: z.literal(true),
  note: z.string().trim().max(500).default(""),
  manualMethod: z.enum(["CASH", "PIX", "CARD", "OTHER"]).default("OTHER"),
});
export async function settleReturnAction(value: unknown) {
  try {
    const admin = await requireAdmin();
    const input = settleSchema.parse(value);
    await settleReturnManually(admin.id, input.id, input.note, input.manualMethod);
    refresh();
    return { ok: true as const };
  } catch (error) {
    return {
      ok: false as const,
      error: message(error, "Não foi possível registrar o acerto."),
    };
  }
}
export async function refundReturnAction(value: unknown) {
  try {
    const admin = await requireAdmin();
    const input = settleSchema.parse(value);
    await refundReturn(admin.id, input.id);
    refresh();
    return { ok: true as const };
  } catch (error) {
    return {
      ok: false as const,
      error: message(error, "Não foi possível confirmar o estorno."),
    };
  }
}

export async function inspectReturnAction(value: unknown) {
  try {
    const admin = await requireAdmin();
    await inspectReturnLine(admin.id, value);
    refresh();
    return { ok: true as const };
  } catch (error) {
    return {
      ok: false as const,
      error: message(error, "Não foi possível conferir a quarentena."),
    };
  }
}
