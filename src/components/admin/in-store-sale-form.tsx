"use client";

import Image from "next/image";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency } from "@/lib/format";
import {
  createInStoreSaleAction,
  quoteInStoreSaleAction,
  searchSaleVariantsAction,
} from "@/modules/sales/sales.actions";
import type { InStoreQuote, SaleVariant } from "@/modules/sales/sales.service";

type CartLine = SaleVariant & { quantity: number };

export function InStoreSaleForm({ initialVariants }: { initialVariants: SaleVariant[] }) {
  const router = useRouter();
  const [variants, setVariants] = useState(initialVariants);
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [quote, setQuote] = useState<InStoreQuote | null>(null);
  const [customer, setCustomer] = useState({ name: "", email: "", phone: "", notes: "" });
  const [error, setError] = useState("");
  const [searching, startSearch] = useTransition();
  const [quoting, startQuote] = useTransition();
  const [saving, startSave] = useTransition();
  const [confirmed, setConfirmed] = useState(false);
  const requestVersion = useRef(0);
  const requestKey = useRef<string | null>(null);
  const blocked = saving;

  function updateCart(next: CartLine[]) {
    setCart(next);
    setQuote(null);
    setConfirmed(false);
    setError("");
    const version = ++requestVersion.current;
    if (!next.length) return;
    startQuote(async () => {
      try {
        const result = await quoteInStoreSaleAction({
          items: next.map((item) => ({ variantId: item.id, quantity: item.quantity })),
        });
        if (version !== requestVersion.current) return;
        if (result.ok) {
          setQuote(result.quote);
          setCart(result.quote.lines);
        } else setError(result.error);
      } catch {
        if (version === requestVersion.current)
          setError("Não foi possível atualizar os totais. Tente novamente.");
      }
    });
  }

  function searchProducts() {
    startSearch(async () => {
      try {
        const result = await searchSaleVariantsAction(search.trim());
        if (result.ok) setVariants(result.variants);
        else setError(result.error);
      } catch {
        setError("Não foi possível buscar os produtos.");
      }
    });
  }

  function completeSale() {
    if (!quote || !cart.length || !confirmed || quoting) return;
    requestKey.current ??= crypto.randomUUID();
    setError("");
    startSave(async () => {
      try {
        const result = await createInStoreSaleAction({
          idempotencyKey: requestKey.current,
          expectedTotal: quote.pricing.grandTotal,
          customerName: customer.name.trim(),
          customerEmail: customer.email.trim(),
          customerPhone: customer.phone.trim(),
          notes: customer.notes.trim(),
          items: cart.map((item) => ({ variantId: item.id, quantity: item.quantity })),
        });
        if (result.ok) {
          toast.success(
            result.status === "CANCELED"
              ? "Esta venda já foi cancelada."
              : `Venda ${result.number} registrada.`,
          );
          router.push(`/admin/pedidos/${result.orderId}`);
          router.refresh();
        } else {
          setError(result.error);
        }
      } catch {
        setError(
          "Não foi possível confirmar a resposta. Tente novamente com os mesmos itens para verificar a venda sem duplicá-la.",
        );
      }
    });
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
      <section
        className="bg-background space-y-4 rounded-lg border p-5"
        aria-label="Produtos para venda presencial"
      >
        <h2 className="text-lg font-semibold">Selecionar produtos</h2>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            searchProducts();
          }}
        >
          <Label className="sr-only" htmlFor="sale-search">
            Buscar por nome, SKU ou característica
          </Label>
          <Input
            id="sale-search"
            maxLength={120}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Nome, SKU ou característica"
            disabled={blocked}
          />
          <Button type="submit" variant="outline" disabled={blocked || searching}>
            {searching ? "Buscando..." : "Buscar"}
          </Button>
        </form>
        <p className="text-muted-foreground text-xs">
          Até 40 resultados por busca. O saldo disponível desconta reservas online e itens
          em conferência.
        </p>
        <ul className="max-h-[36rem] divide-y overflow-y-auto">
          {variants.map((variant) => (
            <li key={variant.id} className="flex items-center gap-3 py-3">
              {variant.image ? (
                <Image
                  src={variant.image}
                  alt=""
                  width={48}
                  height={60}
                  unoptimized
                  className="bg-muted h-16 w-12 shrink-0 rounded object-contain"
                />
              ) : null}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{variant.name}</p>
                <p className="text-muted-foreground text-xs">
                  {variant.variantName} · SKU {variant.sku}
                </p>
                <p className="text-sm">
                  {formatCurrency(variant.unitPrice, variant.currency)}{" "}
                  <span className="text-muted-foreground text-xs">
                    · {variant.available} disponíveis
                  </span>
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={
                  blocked ||
                  variant.available < 1 ||
                  (cart.find((item) => item.id === variant.id)?.quantity ?? 0) >=
                    Math.min(variant.available, 999)
                }
                aria-label={`Adicionar ${variant.name} ${variant.variantName}`}
                onClick={() => {
                  const current = cart.find((item) => item.id === variant.id);
                  updateCart(
                    current
                      ? cart.map((item) =>
                          item.id === variant.id
                            ? { ...item, quantity: item.quantity + 1 }
                            : item,
                        )
                      : [...cart, { ...variant, quantity: 1 }],
                  );
                }}
              >
                Adicionar
              </Button>
            </li>
          ))}
        </ul>
        {!variants.length ? (
          <p className="text-muted-foreground text-sm">Nenhum produto encontrado.</p>
        ) : null}
      </section>
      <section
        className="bg-background space-y-5 rounded-lg border p-5"
        aria-label="Resumo da venda presencial"
      >
        <h2 className="text-lg font-semibold">Nova venda</h2>
        {!cart.length ? (
          <p className="text-muted-foreground text-sm">
            Adicione os produtos vendidos presencialmente.
          </p>
        ) : (
          <ul className="divide-y">
            {cart.map((item) => (
              <li key={item.id} className="space-y-2 py-3">
                <div className="flex justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">{item.name}</p>
                    <p className="text-muted-foreground text-xs">
                      {item.variantName} · {item.sku}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={blocked}
                    aria-label={`Remover ${item.name} ${item.variantName}`}
                    onClick={() => updateCart(cart.filter((line) => line.id !== item.id))}
                  >
                    Remover
                  </Button>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Label htmlFor={`sale-quantity-${item.id}`}>Quantidade</Label>
                    <Input
                      id={`sale-quantity-${item.id}`}
                      type="number"
                      min={1}
                      max={999}
                      step={1}
                      className="w-20"
                      value={item.quantity}
                      disabled={blocked}
                      onChange={(event) => {
                        const quantity = Number(event.target.value);
                        if (
                          Number.isInteger(quantity) &&
                          quantity >= 1 &&
                          quantity <= 999
                        )
                          updateCart(
                            cart.map((line) =>
                              line.id === item.id ? { ...line, quantity } : line,
                            ),
                          );
                      }}
                    />
                  </div>
                  <span className="text-sm">
                    {formatCurrency(item.unitPrice, item.currency)} / un.
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="sale-customer">Nome do cliente (opcional)</Label>
            <Input
              id="sale-customer"
              maxLength={160}
              disabled={blocked}
              value={customer.name}
              onChange={(event) => {
                setCustomer({ ...customer, name: event.target.value });
              }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sale-email">E-mail (opcional)</Label>
            <Input
              id="sale-email"
              type="email"
              disabled={blocked}
              value={customer.email}
              onChange={(event) =>
                setCustomer({ ...customer, email: event.target.value })
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sale-phone">Telefone (opcional)</Label>
            <Input
              id="sale-phone"
              maxLength={30}
              disabled={blocked}
              value={customer.phone}
              onChange={(event) =>
                setCustomer({ ...customer, phone: event.target.value })
              }
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="sale-notes">Observações (opcional)</Label>
            <Textarea
              id="sale-notes"
              maxLength={1000}
              disabled={blocked}
              value={customer.notes}
              onChange={(event) =>
                setCustomer({ ...customer, notes: event.target.value })
              }
            />
          </div>
        </div>
        {quote ? (
          <dl className="space-y-2 border-t pt-4 text-sm">
            <div className="flex justify-between">
              <dt>Subtotal</dt>
              <dd>{formatCurrency(quote.pricing.subtotal, quote.currency)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Descontos de promoções</dt>
              <dd>−{formatCurrency(quote.pricing.discountTotal, quote.currency)}</dd>
            </div>
            <div className="flex justify-between text-lg font-semibold">
              <dt>Total recebido presencialmente</dt>
              <dd>{formatCurrency(quote.pricing.grandTotal, quote.currency)}</dd>
            </div>
          </dl>
        ) : null}
        <p className="text-muted-foreground text-sm">
          Sem cobrança online e sem entrega. Ao concluir, o estoque será baixado e a venda
          entrará nos totais da loja.
        </p>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={confirmed}
            disabled={blocked || !quote || quoting}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          Confirmo que o pagamento foi recebido presencialmente e os produtos foram
          entregues ao cliente.
        </label>
        {quoting ? (
          <p className="text-muted-foreground text-sm" aria-live="polite">
            Atualizando preços e disponibilidade...
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={blocked || quoting || !quote || !confirmed}
            onClick={completeSale}
          >
            {saving ? "Registrando..." : "Concluir venda presencial"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={blocked || !cart.length}
            onClick={() => updateCart(cart)}
          >
            Atualizar totais
          </Button>
        </div>
      </section>
    </div>
  );
}
