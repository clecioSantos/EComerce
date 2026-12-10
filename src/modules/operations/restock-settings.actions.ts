"use server";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/dal";
import {
  saveNotificationSettings,
  processNotificationJobs,
} from "./notifications.service";

export async function setRestockNotificationsAction(enabled: unknown) {
  try {
    const actor = await requireAdmin(),
      value = z.boolean().parse(enabled);
    await saveNotificationSettings(actor.id, { enabled: value });
    revalidatePath("/admin/reposicao");
    revalidatePath("/produtos/[slug]", "page");
    if (value)
      after(async () => {
        try {
          await processNotificationJobs();
        } catch {
          console.error(
            "[restock] Não foi possível preparar os avisos; a rotina tentará novamente.",
          );
        }
      });
    return { ok: true as const };
  } catch (e) {
    return {
      ok: false as const,
      error:
        e instanceof Error && ["UNAUTHENTICATED", "FORBIDDEN"].includes(e.message)
          ? "Acesso restrito a administradores."
          : "Não foi possível alterar os avisos. Confira a conexão do WhatsApp da loja.",
    };
  }
}
