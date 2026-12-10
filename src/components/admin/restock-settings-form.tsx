"use client";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import type { notificationState } from "@/modules/operations/notifications.service";
import { setRestockNotificationsAction } from "@/modules/operations/restock-settings.actions";

export function RestockSettingsForm({
  settings,
}: {
  settings: Awaited<ReturnType<typeof notificationState>>;
}) {
  const router = useRouter(),
    [pending, start] = useTransition(),
    [error, setError] = useState("");
  const preparing =
    settings.enabled &&
    settings.ready &&
    ["UNCONFIGURED", "PREPARING", "PENDING", "IN_APPEAL"].includes(settings.status);
  useEffect(() => {
    if (!preparing) return;
    const timer = setInterval(() => router.refresh(), 10000);
    return () => clearInterval(timer);
  }, [preparing, router]);
  const blocked =
    settings.enabled && settings.ready && !preparing && settings.status !== "APPROVED";
  return (
    <section
      className="bg-background space-y-3 rounded-lg border p-5"
      aria-labelledby="restock-title"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h2 id="restock-title" className="text-lg font-semibold">
            Avisos de reposição
          </h2>
          <p className="text-muted-foreground text-sm">
            Avise pelo WhatsApp quando um produto voltar ao estoque.
          </p>
        </div>
        <Switch
          aria-label="Habilitar avisos de reposição"
          checked={settings.enabled}
          disabled={pending}
          onCheckedChange={(value) =>
            start(async () => {
              setError("");
              const result = await setRestockNotificationsAction(value);
              if (!result.ok) {
                setError(result.error);
                toast.error(result.error);
              } else {
                toast.success(value ? "Avisos habilitados." : "Avisos desativados.");
                router.refresh();
              }
            })
          }
        />
      </div>
      <p className="text-muted-foreground text-sm" aria-live="polite">
        {pending
          ? "Salvando…"
          : !settings.enabled
            ? "Desativados. Habilite para que os clientes possam pedir um aviso no produto."
            : preparing
              ? "Ativados. O WhatsApp está preparando a liberação dos envios. Os pedidos de aviso ficam guardados."
              : blocked
                ? "O WhatsApp ainda não liberou os envios. Seus pedidos de aviso continuam guardados."
                : "Ativados. O cliente pede o aviso no produto e recebe a mensagem quando houver reposição."}
      </p>
      {!settings.ready || blocked ? (
        <p className="text-sm">
          {!settings.ready
            ? settings.problem
            : "Verifique a conexão do WhatsApp da loja."}{" "}
          <Link href="/admin/agente" className="underline">
            Verificar conexão
          </Link>
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </section>
  );
}
