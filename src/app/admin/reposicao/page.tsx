import Link from "next/link";
import { requireAdmin } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import { formatDateTime } from "@/lib/format";
import { getEnv } from "@/lib/env";
import { syncStockSignals } from "@/modules/operations/stock-signals";
import { notificationState } from "@/modules/operations/notifications.service";
import {
  OperationForm,
  OperationField as Field,
} from "@/components/admin/operation-form";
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
      <details className="bg-background rounded-lg border p-5">
        <summary className="cursor-pointer text-lg font-semibold">
          Configuração do WhatsApp da reposição ·{" "}
          {settings.enabled ? "Ativado" : "Desativado"}
        </summary>
        <div className="mt-4 space-y-4">
          <p className="text-muted-foreground text-sm">
            Use um modelo aprovado na Meta com três variáveis de texto no corpo:
            produto/variante, URL do produto e URL para cancelar o aviso. Exemplo: “O
            produto {"{{1}}"} voltou. Confira {"{{2}}"}. Cancelar aviso: {"{{3}}"}”. O
            cliente precisa solicitar o aviso e dar aceite no produto.
          </p>
          <OperationForm operation="notifications" label="Salvar WhatsApp da reposição">
            <label className="flex items-center gap-2 text-sm">
              <input name="enabled" type="checkbox" defaultChecked={settings.enabled} />
              Ativar lista de espera e envio de avisos no WhatsApp
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                name="phoneId"
                label="Phone Number ID da Meta"
                value={settings.phoneId}
              />
              <Field
                name="template"
                label="Nome do modelo aprovado (3 variáveis)"
                value={settings.template}
              />
              <Field
                name="language"
                label="Idioma do modelo"
                value={settings.language}
                required
              />
              <Field
                name="apiVersion"
                label="Versão da Graph API"
                value={settings.apiVersion}
                required
              />
              <Field
                name="token"
                label={`Access token ${settings.hasToken ? "(já configurado; deixe vazio para manter)" : ""}`}
                type="password"
              />
              <Field
                name="appSecret"
                label={`App Secret ${settings.hasAppSecret ? "(já configurado)" : ""}`}
                type="password"
              />
              <Field
                name="verifyToken"
                label={`Token de verificação do webhook ${settings.hasVerifyToken ? "(já configurado)" : ""}`}
                type="password"
              />
            </div>
          </OperationForm>
          <p className="text-sm break-all">
            Webhook da Meta:{" "}
            <code>
              {getEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")}/api/webhooks/whatsapp
            </code>
          </p>
          <p className="text-muted-foreground text-xs">
            Esse endpoint também mantém o agente de vendas existente. A rotina de
            manutenção envia a fila e recebe os status da Meta. Credenciais ficam cifradas
            no servidor e não são exibidas novamente.
          </p>
        </div>
      </details>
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
                  {job.subscription.recipient} · {job.status}
                  {status ? ` / Meta: ${status}` : ""}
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
