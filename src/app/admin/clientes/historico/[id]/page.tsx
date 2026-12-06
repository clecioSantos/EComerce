import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import { customerHistory, contactForUser } from "@/modules/operations/contacts.service";
import { formatCurrency, formatDateTime } from "@/lib/format";
import {
  OperationForm,
  OperationField as Field,
} from "@/components/admin/operation-form";
export const dynamic = "force-dynamic";
export default async function CustomerHistoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  let target = await prisma.customerContact.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!target) {
    const user = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!user) notFound();
    target = await contactForUser(user.id);
  }
  if (!target) notFound();
  const { contact, orders, frequent } = await customerHistory(target.id);
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link className="text-sm underline" href="/admin/clientes/historico">
        Voltar ao histórico de clientes
      </Link>
      <h1 className="text-2xl font-bold">{contact.name}</h1>
      <p className="text-muted-foreground text-sm">
        {contact.email ?? "Sem e-mail"} · {contact.phone ?? "Sem telefone"}
      </p>
      {contact.userId ? (
        <Link className="text-sm underline" href={`/admin/clientes/${contact.userId}`}>
          Abrir cadastro e condicionais
        </Link>
      ) : null}
      <section className="bg-background space-y-3 rounded-lg border p-5">
        <h2 className="text-lg font-semibold">Preferências e atendimento</h2>
        <OperationForm
          operation="contact"
          values={{ id: contact.id, email: contact.email ?? "" }}
          label="Salvar preferências do cliente"
        >
          <Field name="name" label="Nome" value={contact.name} required />
          <Field name="phone" label="Telefone" value={contact.phone ?? ""} />
          <label className="grid gap-1 text-sm">
            Preferências informadas
            <textarea
              className="bg-background min-h-20 rounded-md border p-2"
              name="preferences"
              maxLength={2000}
              defaultValue={contact.preferences}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Observações internas
            <textarea
              className="bg-background min-h-20 rounded-md border p-2"
              name="notes"
              maxLength={2000}
              defaultValue={contact.notes}
            />
          </label>
        </OperationForm>
        {frequent.length ? (
          <p className="text-muted-foreground text-sm">
            Características recorrentes nas compras:{" "}
            {frequent.map(([label, count]) => `${label} (${count})`).join(" · ")}
          </p>
        ) : null}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Compras, trocas e devoluções</h2>
        {orders.length === 200 ? (
          <p className="text-muted-foreground text-xs">
            Exibindo as últimas 200 vendas deste contato.
          </p>
        ) : null}
        {orders.map((o) => (
          <article className="bg-background space-y-2 rounded-lg border p-4" key={o.id}>
            <div className="flex flex-wrap justify-between gap-2">
              <Link className="font-medium underline" href={`/admin/pedidos/${o.id}`}>
                {o.number}
              </Link>
              <span className="text-sm">
                {o.salesChannel === "IN_STORE" ? "Presencial" : "Online"} ·{" "}
                {o.paymentStatus}
              </span>
            </div>
            <p className="text-muted-foreground text-xs">{formatDateTime(o.createdAt)}</p>
            <ul className="text-sm">
              {o.items.map((i) => (
                <li key={i.id}>
                  {i.quantity}× {i.productName} · {i.variantName ?? i.sku}
                </li>
              ))}
            </ul>
            <p className="text-sm">
              Venda: {formatCurrency(Number(o.grandTotal), o.currency)} · Devoluções /
              crédito em troca: {formatCurrency(Number(o.returnedTotal), o.currency)}
            </p>
            {o.returns.map((r) => (
              <p className="text-sm" key={r.id}>
                <Link
                  className="underline"
                  href={`/admin/devolucoes?pedido=${encodeURIComponent(o.number)}#${r.id}`}
                >
                  {r.number}
                </Link>{" "}
                · {r.kind === "EXCHANGE" ? "Troca" : "Devolução"} · {r.reason} ·{" "}
                {r.settlementStatus === "SETTLED"
                  ? "Acerto concluído"
                  : "Acerto pendente"}
              </p>
            ))}
          </article>
        ))}
      </section>
    </div>
  );
}
