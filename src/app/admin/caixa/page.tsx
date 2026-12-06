import Link from "next/link";
import { requireAdmin } from "@/lib/auth/dal";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { cashOverview } from "@/modules/operations/cash.service";
import { methods, methodLabels, type MoneyMethod } from "@/modules/operations/money";
import {
  OperationForm,
  OperationField as Field,
} from "@/components/admin/operation-form";
export const dynamic = "force-dynamic";
export const metadata = { title: "Caixa presencial" };
export default async function CashPage() {
  await requireAdmin();
  const { open, history, totals } = await cashOverview();
  return (
    <div className="mx-auto max-w-6xl min-w-0 space-y-6">
      <h1 className="text-2xl font-bold">Caixa presencial</h1>
      <p className="text-muted-foreground text-sm">
        Uma sessão aberta por loja. Vendas, cancelamentos e acertos de trocas são lançados
        automaticamente. Dinheiro considera o troco; Pix e cartão consideram valores
        líquidos de devoluções, antes das tarifas.
      </p>
      {!open ? (
        <section className="bg-background max-w-xl space-y-3 rounded-lg border p-5">
          <h2 className="text-lg font-semibold">Abrir caixa</h2>
          <OperationForm operation="openCash" label="Abrir caixa" success="Caixa aberto.">
            <Field
              name="openingAmount"
              label="Fundo inicial em dinheiro (R$)"
              type="number"
              min="0"
              step="0.01"
              value="0"
              required
            />
          </OperationForm>
        </section>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-4">
            {methods.map((m) => (
              <div key={m} className="bg-background rounded-lg border p-4">
                <p className="text-muted-foreground text-sm">{methodLabels[m]}</p>
                <p className="text-xl font-semibold">{formatCurrency(totals![m])}</p>
              </div>
            ))}
          </section>
          <p className="text-sm">
            Aberto em {formatDateTime(open.openedAt)} ·{" "}
            <Link className="underline" href="/admin/vendas">
              Registrar venda
            </Link>
          </p>
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="bg-background rounded-lg border p-5">
              <h2 className="mb-4 text-lg font-semibold">Entrada / saída avulsa</h2>
              <OperationForm operation="cashEntry" label="Registrar lançamento">
                <label className="grid gap-1 text-sm">
                  Tipo
                  <select
                    className="bg-background min-h-10 rounded-md border px-3"
                    name="kind"
                  >
                    <option value="DEPOSIT">Suprimento / entrada</option>
                    <option value="WITHDRAWAL">Sangria / retirada</option>
                    <option value="EXPENSE">Despesa paga</option>
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  Forma
                  <select
                    className="bg-background min-h-10 rounded-md border px-3"
                    name="method"
                  >
                    {methods.map((m) => (
                      <option key={m} value={m}>
                        {methodLabels[m]}
                      </option>
                    ))}
                  </select>
                </label>
                <Field
                  name="amount"
                  label="Valor (R$)"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                />
                <Field name="note" label="Motivo / comprovante" required />
              </OperationForm>
            </section>
            <section className="bg-background rounded-lg border p-5">
              <h2 className="mb-3 text-lg font-semibold">Fechar caixa</h2>
              <OperationForm
                key={open.entries.length}
                operation="closeCash"
                values={{ id: open.id }}
                label="Concluir fechamento"
                success="Caixa fechado e conferência registrada."
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  {methods.map((m) => (
                    <Field
                      key={m}
                      name={`counted_${m}`}
                      label={`${methodLabels[m]} conferido (R$)`}
                      type="number"
                      step="0.01"
                      min={m === "CASH" ? 0 : undefined}
                      value={m === "CASH" ? "" : totals![m]}
                      required
                    />
                  ))}
                </div>
                <Field name="note" label="Observação / justificativa da diferença" />
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="confirmed" required />
                  Conferi os valores por forma de pagamento.
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="acknowledged" />
                  Reconheço a divergência, se houver, e registrei a justificativa.
                </label>
              </OperationForm>
            </section>
          </div>
          <section className="bg-background min-w-0 space-y-3 rounded-lg border p-5">
            <h2 className="text-lg font-semibold">Lançamentos desta sessão</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Tipo / referência</th>
                    <th>Forma</th>
                    <th>Valor</th>
                    <th>Tarifa</th>
                  </tr>
                </thead>
                <tbody>
                  {open.entries.map((e) => (
                    <tr key={e.id} className="border-t">
                      <td className="py-3 pr-3 whitespace-nowrap">
                        {formatDateTime(e.createdAt)}
                      </td>
                      <td className="min-w-40 pr-3">
                        {e.note}
                        {e.order ? (
                          <>
                            <br />
                            <Link
                              className="underline"
                              href={`/admin/pedidos/${e.orderId}`}
                            >
                              {e.order.number}
                            </Link>
                          </>
                        ) : null}
                      </td>
                      <td className="pr-3">{methodLabels[e.method]}</td>
                      <td className="pr-3 whitespace-nowrap">
                        {formatCurrency(Number(e.amount))}
                      </td>
                      <td>
                        {e.feeKnown ? formatCurrency(Number(e.fee)) : "Não informada"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Fechamentos recentes</h2>
        {history.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nenhum fechamento registrado.</p>
        ) : (
          history.map((s) => (
            <details key={s.id} className="bg-background rounded-lg border p-4">
              <summary className="cursor-pointer font-medium">
                {formatDateTime(s.openedAt)} → {formatDateTime(s.closedAt!)}
              </summary>
              <div className="mt-3 space-y-2 text-sm">
                {methods.map((m) => {
                  const expected = s.expectedClose as Record<MoneyMethod, number>,
                    counted = s.countedClose as Record<MoneyMethod, number>,
                    variance = s.variance as Record<MoneyMethod, number>;
                  return (
                    <p key={m}>
                      {methodLabels[m]}: previsto {formatCurrency(expected[m])} ·
                      conferido {formatCurrency(counted[m])} · diferença{" "}
                      {formatCurrency(variance[m])}
                    </p>
                  );
                })}
                <p>{s.notes}</p>
              </div>
            </details>
          ))
        )}
      </section>
    </div>
  );
}
