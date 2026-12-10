import Link from "next/link";
import { requireAdmin } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { ReturnForm } from "@/components/admin/return-form";
import { ReturnSettlement } from "@/components/admin/return-settlement";
import { ReturnInspection } from "@/components/admin/return-inspection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { getReturnOrder, listReturns } from "@/modules/returns/returns.service";
import { PUBLIC_STOREFRONT_STORE_ID } from "@/modules/settings/appearance";

export const dynamic = "force-dynamic";
export const metadata = { title: "Devoluções e trocas" };
export default async function ReturnsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const search =
    typeof params.pedido === "string" ? params.pedido.trim().slice(0, 120) : "";
  const found = search
    ? await prisma.order.findFirst({
        where: {
          storeId: PUBLIC_STOREFRONT_STORE_ID,
          OR: [{ number: { equals: search, mode: "insensitive" } }, { id: search }],
        },
        select: { id: true },
      })
    : null;
  const order = found ? await getReturnOrder(found.id) : null;
  const records = await listReturns(order?.id);
  const visible = order ? records.filter((r) => r.orderId === order.id) : records;
  const previous = new Map<string, number>();
  for (const record of order?.returns ?? [])
    for (const line of record.lines)
      previous.set(
        line.orderItemId,
        (previous.get(line.orderItemId) ?? 0) + line.quantity,
      );
  const eligible =
    order &&
    order.type === "NORMAL" &&
    !order.conditionalCaseId &&
    !order.refundPending &&
    order.paymentStatus === "PAID" &&
    ["PAID", "PROCESSING", "SHIPPED", "DELIVERED"].includes(order.status);
  return (
    <div className="mx-auto max-w-5xl min-w-0 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Devoluções e trocas</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Receba as peças, confira o estoque e acompanhe o acerto financeiro.
        </p>
      </div>
      <form
        className="bg-background flex flex-wrap items-end gap-3 rounded-lg border p-4"
        action="/admin/devolucoes"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <label htmlFor="return-order-search" className="text-sm font-medium">
            Número da venda / pedido
          </label>
          <Input
            id="return-order-search"
            name="pedido"
            defaultValue={search}
            placeholder="Ex.: ORD-…"
            required
            maxLength={120}
          />
        </div>
        <Button type="submit">Buscar venda</Button>
        <Button variant="outline" render={<Link href="/admin/pedidos" />}>
          Ver pedidos
        </Button>
      </form>
      {search && !order ? (
        <p role="alert" className="text-destructive text-sm">
          Venda não encontrada. Confira o número completo.
        </p>
      ) : null}
      {order ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">
              {order.number} · {order.customerName}
            </h2>
            <Link className="text-sm underline" href={`/admin/pedidos/${order.id}`}>
              Abrir pedido
            </Link>
          </div>
          <p className="text-muted-foreground text-sm">
            Total original: {formatCurrency(Number(order.grandTotal))} · Devoluções
            registradas: {formatCurrency(Number(order.returnedTotal))}
          </p>
          {order.exchangeFor ? (
            <p className="text-muted-foreground text-sm">
              Esta venda foi gerada pela troca {order.exchangeFor.number}. Uma nova
              devolução será registrada sobre estas peças.
            </p>
          ) : null}
          {eligible &&
          order.items.some(
            (i) => i.variantId && i.quantity > (previous.get(i.id) ?? 0),
          ) ? (
            <ReturnForm
              key={`${order.id}:${order.returns.length}`}
              orderId={order.id}
              gatewayAvailable={order.payments.some(
                (p) =>
                  p.provider === "mercadopago" &&
                  p.status === "PAID" &&
                  Boolean(p.providerPaymentId),
              )}
              extraAvailable={Math.max(
                0,
                Number(order.shippingTotal) +
                  Number(order.taxTotal) +
                  Number(order.financingTotal) -
                  order.returns.reduce((sum, r) => sum + Number(r.extraRefundAmount), 0),
              )}
              items={order.items.map((i) => ({
                id: i.id,
                name: `${i.productName}${i.variantName ? ` · ${i.variantName}` : ""}`,
                sku: i.sku,
                remaining: i.variantId
                  ? Math.max(0, i.quantity - (previous.get(i.id) ?? 0))
                  : 0,
                quantity: i.quantity,
                netTotal: Number(i.total) - Number(i.discountTotal),
              }))}
            />
          ) : (
            <p className="bg-muted rounded-md p-4 text-sm">
              {order.conditionalCaseId || order.type !== "NORMAL"
                ? "Confira peças de condicional no módulo Condicionais."
                : order.refundPending
                  ? "Há um estorno integral em processamento."
                  : "Não há peças disponíveis para devolução neste estado da venda."}
            </p>
          )}
        </section>
      ) : null}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">
          {order ? "Histórico desta venda" : "Últimas devoluções e trocas"}
        </h2>
        {visible.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nenhum registro encontrado.</p>
        ) : (
          visible.map((record) => (
            <article
              id={record.id}
              key={record.id}
              className="bg-background min-w-0 space-y-2 rounded-lg border p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">
                  {record.number} · {record.kind === "EXCHANGE" ? "Troca" : "Devolução"}
                </h3>
                <Badge
                  variant={
                    record.settlementStatus === "SETTLED" ? "secondary" : "outline"
                  }
                >
                  {record.settlementStatus === "SETTLED"
                    ? "Acerto concluído"
                    : "Acerto pendente"}
                </Badge>
              </div>
              <p className="text-muted-foreground text-xs">
                {formatDateTime(record.createdAt)} · Operador:{" "}
                {record.actor?.name ?? "Administrador"}
              </p>
              <p className="text-sm">
                <Link
                  className="underline"
                  href={`/admin/devolucoes?pedido=${encodeURIComponent(record.order.number)}`}
                >
                  {record.order.number}
                </Link>{" "}
                · {record.order.customerName}
              </p>
              <p className="text-sm whitespace-pre-wrap">Motivo: {record.reason}</p>
              <ul className="text-sm">
                {record.lines.map((line) => (
                  <li key={line.id}>
                    {line.quantity}× {line.orderItem.productName} ·{" "}
                    {line.orderItem.variantName ?? line.orderItem.sku} ·{" "}
                    {line.destination === "QUARANTINE"
                      ? `Quarentena: ${line.quantity - line.approvedQuantity - line.discardedQuantity} pendente(s), ${line.approvedQuantity} liberada(s), ${line.discardedQuantity} baixada(s)`
                      : "Disponível para venda"}{" "}
                    · {formatCurrency(Number(line.amount))}
                  </li>
                ))}
              </ul>
              <p className="text-sm">
                Valor da devolução: {formatCurrency(Number(record.creditTotal))}
                {Number(record.extraRefundAmount) > 0
                  ? ` (inclui ${formatCurrency(Number(record.extraRefundAmount))} de frete / encargos)`
                  : ""}
              </p>
              {record.replacementOrder ? (
                <p className="text-sm">
                  Nova venda da troca:{" "}
                  <Link
                    className="underline"
                    href={`/admin/pedidos/${record.replacementOrder.id}`}
                  >
                    {record.replacementOrder.number}
                  </Link>
                </p>
              ) : null}
              <p className="text-sm">
                {Number(record.balance) > 0
                  ? "Diferença recebida do cliente"
                  : Number(record.balance) < 0
                    ? "Valor a devolver ao cliente"
                    : "Sem diferença"}
                : {formatCurrency(Math.abs(Number(record.balance)))}
              </p>
              {record.settlementNote ? (
                <p className="text-muted-foreground text-xs whitespace-pre-wrap">
                  Acerto: {record.settlementNote}
                </p>
              ) : null}
              {record.providerRefundId ? (
                <p className="text-muted-foreground text-xs break-all">
                  Estorno da operadora: {record.providerRefundId}
                </p>
              ) : null}
              {record.settlementStatus !== "SETTLED" ? (
                <ReturnSettlement
                  id={record.id}
                  method={record.settlementMethod}
                  balance={Number(record.balance)}
                />
              ) : null}
              {record.lines
                .filter(
                  (line) =>
                    line.destination === "QUARANTINE" &&
                    line.quantity > line.approvedQuantity + line.discardedQuantity,
                )
                .map((line) => (
                  <ReturnInspection
                    key={`${line.id}:${line.approvedQuantity}:${line.discardedQuantity}`}
                    lineId={line.id}
                    name={`${line.orderItem.productName} (${line.orderItem.sku})`}
                    remaining={
                      line.quantity - line.approvedQuantity - line.discardedQuantity
                    }
                  />
                ))}
            </article>
          ))
        )}
      </section>
    </div>
  );
}
