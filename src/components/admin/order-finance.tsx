import { OperationForm, OperationField as Field } from "./operation-form";
import { formatCurrency } from "@/lib/format";
export function OrderFinance({
  orderId,
  items,
}: {
  orderId: string;
  items: { id: string; productName: string; sku: string; unitCost: unknown }[];
}) {
  return (
    <section className="bg-background space-y-4 rounded-lg border p-5">
      <h2 className="text-lg font-semibold">Custos e tarifas da venda</h2>
      <p className="text-muted-foreground text-sm">
        Informe valores reais para completar o relatório de lucro. “Tarifa total
        confirmada” substitui a tarifa calculada para este pedido, evitando somar a mesma
        cobrança duas vezes.
      </p>
      <OperationForm
        operation="expense"
        values={{ orderId }}
        label="Registrar custo do pedido"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            Tipo
            <select name="kind" className="bg-background min-h-10 rounded-md border px-2">
              <option value="FEE_TOTAL">Tarifa total confirmada</option>
              <option value="SHIPPING">Custo do frete / transporte</option>
              <option value="OTHER">Outra despesa</option>
              <option value="ADJUSTMENT">Ajuste de custo (aceita valor negativo)</option>
            </select>
          </label>
          <Field name="amount" label="Valor (R$)" type="number" step="0.01" required />
        </div>
        <Field name="note" label="Justificativa / comprovante" required />
      </OperationForm>
      <details>
        <summary className="cursor-pointer text-sm font-medium">
          Conferir custos históricos das peças
        </summary>
        <div className="mt-3 space-y-3">
          {items.map((i) => (
            <details className="rounded-md border p-3" key={i.id}>
              <summary className="cursor-pointer text-sm">
                {i.productName} · {i.sku} · Custo registrado:{" "}
                {i.unitCost == null ? "Desconhecido" : formatCurrency(Number(i.unitCost))}
              </summary>
              <OperationForm
                className="mt-3"
                operation="itemCost"
                values={{ id: i.id }}
                label="Corrigir custo desta venda"
              >
                <Field
                  name="cost"
                  label="Custo unitário na data desta venda"
                  type="number"
                  min="0"
                  step="0.0001"
                  value={i.unitCost == null ? "" : Number(i.unitCost)}
                  required
                />
                <Field name="note" label="Motivo da correção histórica" required />
              </OperationForm>
            </details>
          ))}
        </div>
      </details>
    </section>
  );
}
