"use client";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/format";
import { purchaseAction } from "@/modules/operations/operations.actions";
import Decimal from "decimal.js";
import { amount } from "@/modules/operations/money";
import { ProductBasket, type BasketLine } from "./product-basket";
export function PurchaseReceiptForm({
  suppliers,
}: {
  suppliers: { id: string; name: string }[];
}) {
  const router = useRouter(),
    key = useRef<string | null>(null);
  const [lines, setLines] = useState<BasketLine[]>([]),
    [supplier, setSupplier] = useState(""),
    [invoice, setInvoice] = useState(""),
    [freight, setFreight] = useState("0"),
    [notes, setNotes] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [pending, start] = useTransition(),
    [error, setError] = useState("");
  const total = amount(
    lines
      .reduce(
        (sum, l) =>
          sum.plus(amount(new Decimal(l.purchaseCost || 0).mul(l.quantity).toString())),
        new Decimal(freight || 0),
      )
      .toString(),
  );
  function reset() {
    key.current = null;
    setConfirmed(false);
  }
  return (
    <form
      className="bg-background min-w-0 space-y-4 rounded-lg border p-5"
      onSubmit={(e) => {
        e.preventDefault();
        key.current ??= crypto.randomUUID();
        start(async () => {
          setError("");
          const r = await purchaseAction({
            supplierId: supplier,
            invoice,
            freight: Number(freight),
            notes,
            idempotencyKey: key.current,
            items: lines.map((l) => ({
              variantId: l.id,
              quantity: l.quantity,
              unitCost: Number(l.purchaseCost),
            })),
          });
          if (!r.ok) {
            setError(r.error);
            toast.error(r.error);
          } else {
            toast.success(`Entrada ${r.number} registrada.`);
            setLines([]);
            setConfirmed(false);
            key.current = null;
            router.refresh();
          }
        });
      }}
    >
      <h2 className="text-lg font-semibold">Receber mercadorias</h2>
      <fieldset disabled={pending} className="min-w-0 space-y-4">
        <details className="rounded-md border p-3">
          <summary className="cursor-pointer text-sm">
            Vincular fornecedor (opcional)
          </summary>
          <div className="mt-3 space-y-3">
            <label className="grid min-w-0 gap-1 text-sm">
              Fornecedor (opcional)
              <select
                aria-label="Fornecedor (opcional)"
                className="bg-background min-h-10 w-full min-w-0 rounded-md border px-3"
                value={supplier}
                onChange={(e) => {
                  setSupplier(e.target.value);
                  reset();
                }}
              >
                <option value="">Não vincular fornecedor</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <Link href="/admin/fornecedores" className="text-sm underline">
              Gerenciar fornecedores
            </Link>
          </div>
        </details>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1 text-sm">
            Nota / referência
            <Input
              value={invoice}
              maxLength={100}
              onChange={(e) => {
                setInvoice(e.target.value);
                reset();
              }}
            />
          </label>
        </div>
        <ProductBasket
          lines={lines}
          receiving
          disabled={pending}
          onChange={(next) => {
            setLines(next);
            reset();
          }}
        />
        <label className="grid max-w-xs gap-1 text-sm">
          Frete da compra (R$)
          <Input
            type="number"
            min="0"
            step="0.01"
            value={freight}
            required
            onChange={(e) => {
              setFreight(e.target.value);
              reset();
            }}
          />
        </label>
        <label className="grid min-w-0 gap-1 text-sm">
          Observações
          <Input
            value={notes}
            maxLength={1000}
            onChange={(e) => {
              setNotes(e.target.value);
              reset();
            }}
          />
        </label>
        <p className="font-semibold">Total recebido: {formatCurrency(total)}</p>
        <p className="text-muted-foreground text-xs">
          O frete é distribuído pela quantidade recebida. Custos não informados ficam
          identificados no relatório financeiro.
        </p>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          Conferi as peças, as quantidades e os custos e autorizo a entrada no estoque.
        </label>
        <Button
          type="submit"
          disabled={
            !confirmed ||
            !lines.length ||
            lines.some((l) => l.purchaseCost === "" || l.purchaseCost == null)
          }
        >
          {pending ? "Recebendo…" : "Concluir recebimento"}
        </Button>
      </fieldset>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </form>
  );
}
