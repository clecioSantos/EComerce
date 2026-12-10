"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/format";
import { assistedSaleAction } from "@/modules/operations/operations.actions";
import { quoteInStoreSaleAction } from "@/modules/sales/sales.actions";
import { ProductBasket, type BasketLine } from "./product-basket";
export function AssistedSaleForm() {
  const router = useRouter(),
    key = useRef<string | null>(null);
  const [lines, setLines] = useState<BasketLine[]>([]),
    [name, setName] = useState(""),
    [note, setNote] = useState(""),
    [minutes, setMinutes] = useState(30),
    [total, setTotal] = useState<number | null>(null),
    [url, setUrl] = useState(""),
    [pending, start] = useTransition(),
    [error, setError] = useState("");
  function reset() {
    setTotal(null);
    key.current = null;
  }
  return (
    <section className="bg-background min-w-0 space-y-4 rounded-lg border p-5">
      <h2 className="text-lg font-semibold">Montar venda para o cliente pagar online</h2>
      <fieldset disabled={pending} className="min-w-0 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            Cliente / identificação
            <Input
              value={name}
              maxLength={160}
              onChange={(e) => {
                setName(e.target.value);
                reset();
              }}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Reserva em minutos
            <Input
              type="number"
              min="5"
              max="1440"
              step="1"
              value={minutes}
              onChange={(e) => {
                setMinutes(Number(e.target.value));
                reset();
              }}
            />
          </label>
        </div>
        <label className="grid gap-1 text-sm">
          Observação interna
          <Input
            value={note}
            maxLength={500}
            onChange={(e) => {
              setNote(e.target.value);
              reset();
            }}
          />
        </label>
        <ProductBasket
          lines={lines}
          disabled={pending}
          onChange={(next) => {
            setLines(next);
            reset();
          }}
        />
        <Button
          type="button"
          variant="secondary"
          disabled={!lines.length}
          onClick={() =>
            start(async () => {
              const r = await quoteInStoreSaleAction({
                items: lines.map((l) => ({ variantId: l.id, quantity: l.quantity })),
              });
              if (r.ok) {
                setTotal(r.quote.pricing.grandTotal);
                toast.success("Valores conferidos.");
              } else {
                setError(r.error);
                toast.error(r.error);
              }
            })
          }
        >
          Conferir venda
        </Button>
        {total != null ? (
          <div className="bg-muted space-y-3 rounded-md p-4">
            <p className="font-semibold">Produtos: {formatCurrency(total)}</p>
            <p className="text-sm">
              O link reserva o estoque por {minutes} minutos. O cliente entra na própria
              conta, confere os produtos, escolhe o frete e paga no checkout. Preços e
              promoções são conferidos novamente ao finalizar.
            </p>
            <Button
              type="button"
              onClick={() =>
                start(async () => {
                  key.current ??= crypto.randomUUID();
                  const r = await assistedSaleAction({
                    idempotencyKey: key.current,
                    customerName: name,
                    note,
                    expiresMinutes: minutes,
                    expectedTotal: total,
                    items: lines.map((l) => ({ variantId: l.id, quantity: l.quantity })),
                  });
                  if (!r.ok) {
                    setError(r.error);
                    toast.error(r.error);
                  } else {
                    setUrl(r.url);
                    setLines([]);
                    setTotal(null);
                    key.current = null;
                    toast.success("Link criado e estoque reservado.");
                    router.refresh();
                  }
                })
              }
            >
              Gerar link e reservar estoque
            </Button>
          </div>
        ) : null}
      </fieldset>
      {url ? (
        <div className="space-y-2 rounded-md border p-3">
          <label className="grid gap-1 text-sm">
            Link criado
            <Input readOnly value={url} />
          </label>
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(url);
              toast.success("Link copiado.");
            }}
          >
            Copiar link
          </Button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </section>
  );
}
