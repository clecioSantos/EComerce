import { RestockSettingsForm } from "@/components/admin/restock-settings-form";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import { formatDateTime } from "@/lib/format";
import { syncStockSignals } from "@/modules/operations/stock-signals";
import { notificationState } from "@/modules/operations/notifications.service";
import {
  OperationForm,
  OperationField as Field,
} from "@/components/admin/operation-form";
const jobLabels: Record<string, string> = {
  PENDING: "Aguardando envio",
  PROCESSING: "Enviando",
  SENT: "Enviado",
  FAILED: "Falha no envio",
  UNKNOWN: "Aguardando confirmação",
  CANCELED: "Cancelado",
};
const deliveryLabels: Record<string, string> = {
  sent: "Enviado",
  delivered: "Entregue",
  read: "Lido",
  failed: "Falha na entrega",
  retry_pending: "Nova tentativa solicitada",
};
export const dynamic = "force-dynamic";
export const metadata = { title: "Reposição e avisos WhatsApp" };
export default async function ReplenishmentPage() {
  await requireAdmin();
  await syncStockSignals();
  const [alerts, jobs, settings, waiting] = await Promise.all([
    prisma.stockAlert.findMany({
      where: { active: true, variant: { product: { storeId: "legacy-store" } } },
      include: { variant: { include: { product: true } } },
      orderBy: { available: "asc" },
      take: 200,
    }),
    prisma.notificationJob.findMany({
      where: { subscription: { variant: { product: { storeId: "legacy-store" } } } },
      include: {
        subscription: {
          include: {
            user: { select: { name: true } },
            variant: { include: { product: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    notificationState(),
    prisma.restockSubscription.count({
      where: {
        status: { in: ["WAITING", "QUEUED"] },
        variant: { product: { storeId: "legacy-store" } },
      },
    }),
  ]);
  return (
    <div className="mx-auto max-w-6xl min-w-0 space-y-6">
      <h1 className="text-2xl font-bold">Reposição e avisos por WhatsApp</h1>
      <p className="text-muted-foreground text-sm">
        O saldo desconta reservas online, links de venda e quarentena. Alertas reaparecem
        quando uma nova situação de estoque baixo ocorre. Há {waiting} inscrição(ões) de
        clientes aguardando aviso.
      </p>
      <section className="bg-background min-w-0 space-y-3 rounded-lg border p-4">
        <h2 className="text-lg font-semibold">Lista de compra / estoque baixo</h2>
        {alerts.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nenhum alerta ativo.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th>Produto / variante</th>
                  <th>Disponível</th>
                  <th>Mínimo</th>
                  <th>Reposição sugerida</th>
                  <th>Conferência</th>
                </tr>
              </thead>
              <tbody>
                {alerts.map((a) => (
                  <tr className="border-t" key={a.id}>
                    <td className="min-w-44 py-3 pr-3">
                      {a.variant.product.name}
                      <p className="text-muted-foreground text-xs">{a.variant.sku}</p>
                    </td>
                    <td className="pr-3">{a.available}</td>
                    <td className="pr-3">{a.threshold}</td>
                    <td className="pr-3">
                      {Math.max(1, a.threshold - a.available + 1)} un.
                    </td>
                    <td>
                      {a.acknowledgedAt ? (
                        <span className="text-xs">
                          Conferido {formatDateTime(a.acknowledgedAt)}
                        </span>
                      ) : (
                        <OperationForm
                          operation="ackAlert"
                          values={{ id: a.id }}
                          label="Marcar como conferido"
                        />
                      )}
                      <details className="mt-2">
                        <summary className="cursor-pointer text-xs underline">
                          Alterar mínimo
                        </summary>
                        <OperationForm
                          className="mt-2"
                          operation="threshold"
                          values={{ id: a.variantId }}
                          label="Salvar mínimo"
                        >
                          <Field
                            name="level"
                            label="Mínimo por variante"
                            type="number"
                            min="0"
                            max="1000000"
                            step="1"
                            value={a.threshold}
                            required
                          />
                        </OperationForm>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Link className="text-sm underline" href="/admin/entradas">
          Registrar mercadorias recebidas
        </Link>
      </section>
      <RestockSettingsForm settings={settings} />
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Fila e histórico de mensagens</h2>
        {jobs.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Nenhum aviso em fila. As inscrições aparecem quando houver reposição da
            variante.
          </p>
        ) : (
          jobs.map((job) => {
            const status = (job.payload as { deliveryStatus?: string })?.deliveryStatus;
            return (
              <article
                className="bg-background min-w-0 space-y-2 rounded-lg border p-4"
                key={job.id}
              >
                <p className="font-medium">
                  {job.subscription.variant.product.name} · {job.subscription.variant.sku}
                </p>
                <p className="text-sm">
                  {job.subscription.user.name ?? "Cliente"} · +
                  {job.subscription.recipient} ·{" "}
                  {jobLabels[job.status] ?? "Aguardando confirmação"}
                  {status
                    ? ` · ${deliveryLabels[status] ?? "Aguardando confirmação"}`
                    : ""}
                </p>
                <p className="text-muted-foreground text-xs">
                  Criado {formatDateTime(job.createdAt)} · {job.attempts} tentativa(s).{" "}
                  {job.providerId ? `Identificador: ${job.providerId}` : ""}
                </p>
                {job.error ? <p className="text-sm">{job.error}</p> : null}
                {["FAILED", "UNKNOWN"].includes(job.status) ? (
                  <details>
                    <summary className="cursor-pointer text-sm underline">
                      Reprocessar após conferência na Meta
                    </summary>
                    <OperationForm
                      className="mt-3"
                      operation="retryNotification"
                      values={{ id: job.id }}
                      label="Autorizar nova tentativa"
                    >
                      <Field
                        name="note"
                        label="Resultado da conferência na Meta (mínimo 10 caracteres)"
                        required
                      />
                      <label className="flex items-start gap-2 text-sm">
                        <input name="confirmed" type="checkbox" required />
                        Conferi a Meta, confirmei que a mensagem não foi entregue e
                        autorizo reprocessar.
                      </label>
                    </OperationForm>
                  </details>
                ) : null}
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
