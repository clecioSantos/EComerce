import Link from "next/link";
import { requireAdmin } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import { formatCurrency } from "@/lib/format";
import { financeReport } from "@/modules/operations/finance.service";
import {
  OperationForm,
  OperationField as Field,
} from "@/components/admin/operation-form";
import { PUBLIC_STOREFRONT_STORE_ID as STORE } from "@/modules/settings/appearance";
export const dynamic = "force-dynamic";
export const metadata = { title: "Custos e lucro" };
export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireAdmin();
  const p = await searchParams;
  const date = (s?: string) =>
    s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00-03:00`) : undefined;
  const from = date(p.de),
    to = date(p.ate);
  if (to) to.setUTCDate(to.getUTCDate() + 1);
  const report = await financeReport(from, to),
    q = p.q?.trim().slice(0, 100) ?? "";
  const variants = await prisma.productVariant.findMany({
    where: {
      product: { storeId: STORE },
      ...(q
        ? {
            OR: [
              { sku: { contains: q, mode: "insensitive" as const } },
              { product: { name: { contains: q, mode: "insensitive" as const } } },
            ],
          }
        : {}),
    },
    include: { product: true, inventory: true },
    orderBy: { sku: "asc" },
    take: 50,
  });
  return (
    <div className="mx-auto max-w-6xl min-w-0 space-y-6">
      <h1 className="text-2xl font-bold">Custos e lucro estimado</h1>
      <p className="text-muted-foreground text-sm">
        Relatório em reais (BRL), pela data da venda, considerando devoluções acumuladas.
        Frete cobrado e acréscimos entram na receita; registre o custo de transporte e
        despesas do pedido. Custos ou tarifas desconhecidos não são tratados como zero
        para calcular lucro.
      </p>
      <form className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          De
          <input
            className="bg-background rounded-md border p-2"
            type="date"
            name="de"
            defaultValue={p.de}
          />
        </label>
        <label className="grid gap-1 text-sm">
          Até
          <input
            className="bg-background rounded-md border p-2"
            type="date"
            name="ate"
            defaultValue={p.ate}
          />
        </label>
        <button className="rounded-md border px-4 py-2" type="submit">
          Filtrar período
        </button>
      </form>
      <section className="grid gap-3 sm:grid-cols-3">
        <div className="bg-background rounded-lg border p-4">
          <p className="text-sm">Receita após devoluções</p>
          <strong>
            {formatCurrency(report.rows.reduce((s, r) => s + r.revenue, 0))}
          </strong>
        </div>
        <div className="bg-background rounded-lg border p-4">
          <p className="text-sm">Lucro dos pedidos com custos completos</p>
          <strong>
            {formatCurrency(report.rows.reduce((s, r) => s + (r.profit ?? 0), 0))}
          </strong>
        </div>
        <div className="bg-background rounded-lg border p-4">
          <p className="text-sm">Vendas com custo ou tarifa não informados</p>
          <strong>{report.rows.filter((r) => r.profit == null).length}</strong>
        </div>
      </section>
      {report.truncated ? (
        <p className="text-sm text-amber-700">
          O relatório atingiu 2.000 pedidos. Reduza o período para uma conferência
          completa.
        </p>
      ) : null}
      <section className="bg-background min-w-0 space-y-3 rounded-lg border p-4">
        <h2 className="text-lg font-semibold">Resultado por venda</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th>Venda</th>
                <th>Receita</th>
                <th>Custo das peças</th>
                <th>Tarifas</th>
                <th>Despesas</th>
                <th>Lucro estimado</th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="py-3 pr-3 whitespace-nowrap">
                    <Link className="underline" href={`/admin/pedidos/${r.id}`}>
                      {r.number}
                    </Link>
                    <p className="text-muted-foreground text-xs">{r.customer}</p>
                  </td>
                  <td className="pr-3 whitespace-nowrap">
                    {formatCurrency(r.revenue, r.currency)}
                  </td>
                  <td className="pr-3 whitespace-nowrap">
                    {r.costKnown
                      ? formatCurrency(r.productCost, r.currency)
                      : "Não informado"}
                  </td>
                  <td className="pr-3 whitespace-nowrap">
                    {r.feesKnown ? formatCurrency(r.fees, r.currency) : "Não informado"}
                  </td>
                  <td className="pr-3 whitespace-nowrap">
                    {formatCurrency(r.expenses, r.currency)}
                  </td>
                  <td className="whitespace-nowrap">
                    {r.profit == null
                      ? "Custo ou tarifa não informados"
                      : formatCurrency(r.profit, r.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-muted-foreground text-xs">
          Abra o pedido para informar tarifas confirmadas, frete e correções de custo.
        </p>
      </section>
      <section className="bg-background min-w-0 space-y-3 rounded-lg border p-4">
        <h2 className="text-lg font-semibold">Margem das peças por variante</h2>
        <p className="text-muted-foreground text-xs">
          Antes de tarifas, frete e despesas do pedido.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th>Produto / SKU</th>
                <th>Unidades mantidas</th>
                <th>Venda líquida das peças</th>
                <th>Custo</th>
                <th>Margem bruta</th>
              </tr>
            </thead>
            <tbody>
              {report.products.map((r) => (
                <tr key={r.sku} className="border-t">
                  <td className="min-w-40 py-3 pr-3">
                    {r.name}
                    <p className="text-muted-foreground text-xs">{r.sku}</p>
                  </td>
                  <td className="pr-3">{r.units}</td>
                  <td className="pr-3 whitespace-nowrap">{formatCurrency(r.netSales)}</td>
                  <td className="pr-3 whitespace-nowrap">
                    {r.known ? formatCurrency(r.cost) : "Não informado"}
                  </td>
                  <td className="whitespace-nowrap">
                    {r.grossMargin == null
                      ? "Não informado"
                      : formatCurrency(r.grossMargin)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Custo atual de estoque / regularização</h2>
        <p className="text-muted-foreground text-sm">
          A alteração vale para vendas futuras. Custos já registrados em pedidos só mudam
          por correção explícita no próprio pedido, com justificativa.
        </p>
        <form className="flex gap-2">
          <input
            name="q"
            defaultValue={q}
            className="bg-background min-w-0 flex-1 rounded-md border p-2"
            placeholder="Buscar SKU ou produto"
          />
          <button className="rounded-md border px-3 py-2">Buscar custo</button>
        </form>
        {variants.map((v) => (
          <details key={v.id} className="bg-background rounded-lg border p-4">
            <summary className="cursor-pointer font-medium">
              {v.product.name} · {v.sku} ·{" "}
              {v.averageCost == null
                ? "Custo desconhecido"
                : formatCurrency(Number(v.averageCost), v.product.currency)}
            </summary>
            <p className="text-muted-foreground my-3 text-sm">
              Físico: {v.inventory?.quantityOnHand ?? 0}. Recebimentos futuros calcularão
              o custo médio a partir deste valor.
            </p>
            <OperationForm
              operation="variantCost"
              values={{ id: v.id }}
              label="Regularizar custo atual"
            >
              <Field
                name="cost"
                label="Custo unitário atual"
                type="number"
                min="0"
                step="0.0001"
                value={v.averageCost == null ? "" : Number(v.averageCost)}
                required
              />
              <Field
                name="note"
                label="Justificativa / referência da conferência"
                required
              />
            </OperationForm>
          </details>
        ))}
      </section>
    </div>
  );
}
