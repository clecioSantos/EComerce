"use server";
import { requireUser } from "@/lib/auth/dal";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { subscribeRestock, cancelRestock } from "./notifications.service";
export async function subscribeRestockAction(value: unknown) {
  try {
    const user = await requireUser();
    const p = z
      .object({
        variantId: z.string().min(1).max(120),
        phone: z.string().max(30),
        consent: z.literal(true),
      })
      .parse(value);
    await subscribeRestock(user.id, p.variantId, p.phone, p.consent);
    revalidatePath("/conta/avisos");
    return { ok: true as const };
  } catch (e) {
    return {
      ok: false as const,
      login: e instanceof Error && e.message === "UNAUTHENTICATED",
      error:
        e instanceof z.ZodError
          ? "Confira o número e confirme o aceite do aviso."
          : e instanceof Error
            ? e.message
            : "Não foi possível cadastrar o aviso.",
    };
  }
}
export async function cancelRestockAction(id: string) {
  try {
    const user = await requireUser();
    await cancelRestock(user.id, z.string().min(1).max(120).parse(id));
    revalidatePath("/conta/avisos");
    return { ok: true as const };
  } catch {
    return { ok: false as const, error: "Não foi possível cancelar o aviso." };
  }
}
