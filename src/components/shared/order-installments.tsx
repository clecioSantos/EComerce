import { z } from "zod";
import { formatCurrency } from "@/lib/format";

const termsSchema = z.object({
  installments: z.number().int().positive(),
  installmentAmount: z.number().positive(),
  totalAmount: z.number().positive(),
  gatewayInterestAmount: z.number().min(0),
});

export function OrderInstallments({ terms }: { terms: unknown }) {
  const parsed = termsSchema.safeParse(terms);
  if (!parsed.success) return null;
  const plan = parsed.data;
  return (
    <div className="bg-muted mt-3 space-y-1 rounded-md p-3 text-sm">
      <p>
        Cartão: {plan.installments}x de {formatCurrency(plan.installmentAmount)}
      </p>
      <p>Total a pagar no cartão: {formatCurrency(plan.totalAmount)}</p>
      {plan.gatewayInterestAmount > 0 ? (
        <p className="text-muted-foreground text-xs">
          Inclui {formatCurrency(plan.gatewayInterestAmount)} de juros cobrados pelo
          Mercado Pago, que não fazem parte do recebimento da loja.
        </p>
      ) : null}
    </div>
  );
}
