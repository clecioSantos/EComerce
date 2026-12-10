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
import {
  groupSaleProducts,
  variantRoom,
  type SaleProduct,
} from "@/modules/sales/products";
import { InStoreProductPicker } from "./in-store-product-picker";
import Link from "next/link";
import { CustomerSelector } from "./customer-selector";
import {
  methods,
  methodLabels,
  cents,
  type MoneyMethod,
} from "@/modules/operations/money";

type CartLine = SaleVariant & { quantity: number };

export function InStoreSaleForm({
  initialVariants,
  cashOpen = true,
}: {
  initialVariants: SaleVariant[];
  cashOpen?: boolean;
}) {
  const router = useRouter();
  const [variants, setVariants] = useState(initialVariants);
  const [search, setSearch] = useState("");
  const [choosing, setChoosing] = useState<SaleProduct | null>(null);
  const summaryRef = useRef<HTMLElement>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [quote, setQuote] = useState<InStoreQuote | null>(null);
  const [customer, setCustomer] = useState({ name: "", email: "", phone: "", notes: "" });
  const [error, setError] = useState("");
  const [searching, startSearch] = useTransition();
  const [quoting, startQuote] = useTransition();
  const [saving, startSave] = useTransition();
  const [confirmed, setConfirmed] = useState(false);
  const [contactId, setContactId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<MoneyMethod | "">("");
  const [split, setSplit] = useState(false);
  const [parts, setParts] = useState<Partial<Record<MoneyMethod, string>>>({});
  const [cashGiven, setCashGiven] = useState("");
  const [cardFee, setCardFee] = useState("");
  const requestVersion = useRef(0);
  const requestKey = useRef<string | null>(null);
  const blocked = saving;

  const products = groupSaleProducts(variants);
  const quantities = new Map(cart.map((item) => [item.id, item.quantity]));
  const itemCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const paymentTotal = quote?.pricing.grandTotal ?? 0;
  const paymentLines = split
    ? methods
        .filter((m) => Number(parts[m] ?? 0) > 0)
        .map((method) => ({
          method,
          amount: Number(parts[method]),
          ...(method === "CARD" && cardFee !== "" ? { fee: Number(cardFee) } : {}),
        }))
    : paymentMethod && paymentTotal > 0
      ? [
          {
            method: paymentMethod,
            amount: paymentTotal,
            ...(paymentMethod === "CARD" && cardFee !== ""
              ? { fee: Number(cardFee) }
              : {}),
          },
        ]
      : [];
  const cashPart = paymentLines.find((p) => p.method === "CASH")?.amount ?? 0;
  const paymentsValid =
    paymentTotal === 0 ||
    (paymentLines.length > 0 &&
      paymentLines.reduce((sum, l) => sum + cents(l.amount), 0) === cents(paymentTotal) &&
      (cashPart === 0 ||
        (cashGiven !== "" && cents(Number(cashGiven)) >= cents(cashPart))));

  function showSale() {
    summaryRef.current?.scrollIntoView({
      behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "start",
    });
    summaryRef.current?.focus({ preventScroll: true });
  }

  function updateCart(
    next: CartLine[],
    added?: { variant: SaleVariant; quantity: number },
  ): Promise<boolean> {
    const previousCart = cart;
    const previousQuote = quote;
    setCart(next);
    setQuote(null);
    setConfirmed(false);
    setError("");
    const version = ++requestVersion.current;
    if (!next.length) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      startQuote(async () => {
        try {
          const result = await quoteInStoreSaleAction({
            items: next.map((item) => ({ variantId: item.id, quantity: item.quantity })),
          });
          if (version !== requestVersion.current) {
            resolve(false);
            return;
          }
          if (result.ok) {
            setQuote(result.quote);
            setCart(result.quote.lines);
            if (added) {
              const item =
                result.quote.lines.find((line) => line.id === added.variant.id) ??
                added.variant;
              toast.success("Adicionado à venda", {
                description: `${added.quantity}× ${item.name} · ${item.variantName}`,
                action: { label: "Ver venda", onClick: showSale },
              });
            }
            resolve(true);
          } else {
            setError(result.error);
            if (added) {
              setCart(previousCart);
              setQuote(previousQuote);
              toast.error(result.error);
            }
            resolve(false);
          }
        } catch {
          const message = "Não foi possível atualizar os totais. Tente novamente.";
          if (version === requestVersion.current) {
            setError(message);
            if (added) {
              setCart(previousCart);
              setQuote(previousQuote);
              toast.error(message);
            }
          }
          resolve(false);
        }
      });
    });
  }

  async function addVariant(variant: SaleVariant, quantity: number) {
    if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > variantRoom(variant, quantities)
    )
      return false;
    const current = cart.find((item) => item.id === variant.id);
    if (!current && cart.length >= 50) {
      toast.error("A venda pode conter até 50 opções de produtos.");
      return false;
    }
    return updateCart(
      current
        ? cart.map((item) =>
            item.id === variant.id
              ? { ...item, quantity: item.quantity + quantity }
              : item,
          )
        : [...cart, { ...variant, quantity }],
      { variant, quantity },
    );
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
    if (!quote || !cart.length || !confirmed || quoting || !cashOpen || !paymentsValid)
      return;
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
          customerContactId: contactId || undefined,
          payments: paymentTotal > 0 ? paymentLines : undefined,
          cashTendered: cashPart > 0 ? Number(cashGiven) : undefined,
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
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      {!cashOpen ? (
        <p className="rounded-md border border-amber-500/50 p-4 text-sm xl:col-span-2">
          Abra o{" "}
          <Link className="underline" href="/admin/caixa">
            caixa presencial
          </Link>{" "}
          antes de concluir uma venda.
        </p>
      ) : null}
      <div className="bg-background/95 sticky top-2 z-20 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 shadow-sm backdrop-blur xl:col-span-2">
        <div>
          <p className="font-medium" aria-live="polite">
            Venda: {itemCount} {itemCount === 1 ? "item" : "itens"}
          </p>
          <p className="text-muted-foreground text-sm">
            {quote
              ? formatCurrency(quote.pricing.grandTotal, quote.currency)
              : quoting
                ? "Atualizando total..."
                : cart.length
                  ? "Confira os itens da venda"
                  : "Nenhum item adicionado"}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={!cart.length}
          onClick={showSale}
        >
          Ver venda
        </Button>
      </div>
      {choosing ? (
        <InStoreProductPicker
          key={choosing.id}
          product={choosing}
          quantities={quantities}
          pending={quoting || saving}
          onClose={() => setChoosing(null)}
          onAdd={addVariant}
        />
      ) : null}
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
          Até 40 produtos por busca. O saldo disponível desconta reservas online e itens
          em conferência.
        </p>
        <ul className="max-h-[36rem] divide-y overflow-y-auto">
          {products.map((product) => {
            const available = product.variants.reduce(
              (sum, variant) => sum + variantRoom(variant, quantities),
              0,
            );
            return (
              <li key={product.id} className="flex items-center gap-3 py-3">
                {product.image ? (
                  <Image
                    src={product.image}
                    alt=""
                    width={48}
                    height={60}
                    unoptimized
                    className="bg-muted h-16 w-12 shrink-0 rounded object-contain"
                  />
                ) : null}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{product.name}</p>
                  <p className="text-muted-foreground text-xs">
                    {product.variants.length}{" "}
                    {product.variants.length === 1 ? "opção" : "opções"} · {available}{" "}
                    disponíveis
                  </p>
                  <p className="text-sm">
                    {product.minPrice !== product.maxPrice ? "A partir de " : ""}
                    {formatCurrency(product.minPrice, product.currency)}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={blocked || available < 1}
                  aria-label={`Escolher opções de ${product.name}`}
                  onClick={() => setChoosing(product)}
                >
                  Adicionar
                </Button>
              </li>
            );
          })}
        </ul>
        {!products.length ? (
          <p className="text-muted-foreground text-sm">Nenhum produto encontrado.</p>
        ) : null}
      </section>
      <section
        ref={summaryRef}
        tabIndex={-1}
        className="bg-background scroll-mt-4 space-y-5 rounded-lg border p-5 outline-none"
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
        <CustomerSelector
          disabled={blocked}
          onSelect={(c) => {
            setContactId(c.id);
            setCustomer((current) => ({
              ...current,
              name: c.name,
              email: c.email ?? "",
              phone: c.phone ?? "",
            }));
          }}
        />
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
                setContactId("");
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
              onChange={(event) => {
                setCustomer({ ...customer, email: event.target.value });
                setContactId("");
              }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sale-phone">Telefone (opcional)</Label>
            <Input
              id="sale-phone"
              maxLength={30}
              disabled={blocked}
              value={customer.phone}
              onChange={(event) => {
                setCustomer({ ...customer, phone: event.target.value });
                setContactId("");
              }}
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
        {quote ? (
          <section className="space-y-3 rounded-md border p-4">
            <h3 className="font-semibold">Formas de pagamento recebidas</h3>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={split}
                disabled={blocked}
                onChange={(e) => {
                  setSplit(e.target.checked);
                  setConfirmed(false);
                  requestKey.current = null;
                }}
              />
              Dividir entre formas de pagamento
            </label>
            {split ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {methods.map((m) => (
                  <label className="grid gap-1 text-sm" key={m}>
                    {methodLabels[m]} (R$)
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={parts[m] ?? ""}
                      disabled={blocked}
                      onChange={(e) => {
                        setParts((p) => ({ ...p, [m]: e.target.value }));
                        setConfirmed(false);
                        requestKey.current = null;
                      }}
                    />
                  </label>
                ))}
              </div>
            ) : (
              <label className="grid gap-1 text-sm">
                Forma de pagamento
                <select
                  aria-label="Forma de pagamento"
                  className="bg-background min-h-10 rounded-md border px-2"
                  value={paymentMethod}
                  disabled={blocked}
                  onChange={(e) => {
                    setPaymentMethod(e.target.value as MoneyMethod);
                    setConfirmed(false);
                    requestKey.current = null;
                  }}
                >
                  <option value="">Selecione</option>
                  {methods.map((m) => (
                    <option key={m} value={m}>
                      {methodLabels[m]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {cashPart > 0 ? (
              <>
                <label className="grid gap-1 text-sm">
                  Dinheiro entregue pelo cliente (R$)
                  <Input
                    aria-label="Dinheiro entregue pelo cliente"
                    type="number"
                    min={cashPart}
                    step="0.01"
                    value={cashGiven}
                    disabled={blocked}
                    onChange={(e) => {
                      setCashGiven(e.target.value);
                      setConfirmed(false);
                      requestKey.current = null;
                    }}
                  />
                </label>
                <p className="text-sm font-medium">
                  Troco: {formatCurrency(Math.max(0, Number(cashGiven || 0) - cashPart))}
                </p>
              </>
            ) : null}
            {paymentLines.some((p) => p.method === "CARD") ? (
              <label className="grid gap-1 text-sm">
                Tarifa total do cartão (opcional, R$)
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={cardFee}
                  disabled={blocked}
                  onChange={(e) => {
                    setCardFee(e.target.value);
                    setConfirmed(false);
                    requestKey.current = null;
                  }}
                />
                <span className="text-muted-foreground text-xs">
                  Deixe vazio se ainda não conhece a tarifa. O lucro ficará pendente até a
                  conferência.
                </span>
              </label>
            ) : null}
            {!paymentsValid ? (
              <p className="text-muted-foreground text-xs">
                Selecione as formas recebidas, confira a soma e informe o dinheiro
                entregue quando houver troco.
              </p>
            ) : null}
          </section>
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
            disabled={
              blocked || quoting || !quote || !confirmed || !cashOpen || !paymentsValid
            }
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
