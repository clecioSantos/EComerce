"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency } from "@/lib/format";
import {
  quoteReturnAction,
  receiveReturnAction,
} from "@/modules/returns/returns.actions";
import type { ReturnQuote } from "@/modules/returns/returns.service";
import type { ReturnQuoteInput } from "@/modules/returns/schemas";
import { settlementDescription } from "@/modules/returns/rules";
import { searchSaleVariantsAction } from "@/modules/sales/sales.actions";
import type { SaleVariant } from "@/modules/sales/sales.service";
import { groupSaleProducts, type SaleProduct } from "@/modules/sales/products";
import { InStoreProductPicker } from "./in-store-product-picker";
import { methods, methodLabels, type MoneyMethod } from "@/modules/operations/money";

export interface ReturnableItem {
  id: string;
  name: string;
  sku: string;
  remaining: number;
  netTotal: number;
  quantity: number;
}

export function ReturnForm({
  orderId,
  items,
  gatewayAvailable,
  extraAvailable,
}: {
  orderId: string;
  items: ReturnableItem[];
  gatewayAvailable: boolean;
  extraAvailable: number;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<"RETURN" | "EXCHANGE">("RETURN");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [destinations, setDestinations] = useState<
    Record<string, "AVAILABLE" | "QUARANTINE">
  >({});
  const [reason, setReason] = useState("");
  const [extra, setExtra] = useState(0);
  const [method, setMethod] = useState<"MANUAL" | "GATEWAY">("MANUAL");
  const [replacements, setReplacements] = useState<
    Array<SaleVariant & { quantity: number }>
  >([]);
  const [variants, setVariants] = useState<SaleVariant[]>([]);
  const [search, setSearch] = useState("");
  const [choosing, setChoosing] = useState<SaleProduct | null>(null);
  const [quote, setQuote] = useState<ReturnQuote | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [settled, setSettled] = useState(false);
  const [note, setNote] = useState("");
  const [manualMethod, setManualMethod] = useState<MoneyMethod>("PIX");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [searching, startSearch] = useTransition();
  const requestKey = useRef<string | null>(null);
  function invalidate() {
    setQuote(null);
    setConfirmed(false);
    setSettled(false);
    requestKey.current = null;
  }
  function input(): ReturnQuoteInput {
    return {
      orderId,
      kind,
      reason,
      items: items
        .filter((i) => (quantities[i.id] ?? 0) > 0)
        .map((i) => ({
          orderItemId: i.id,
          quantity: quantities[i.id],
          destination: destinations[i.id] ?? "AVAILABLE",
        })),
      replacements:
        kind === "EXCHANGE"
          ? replacements.map((i) => ({ variantId: i.id, quantity: i.quantity }))
          : [],
      extraRefundAmount: extra,
      settlementMethod: method,
    };
  }
  function review() {
    setError("");
    start(async () => {
      const result = await quoteReturnAction(input());
      if (!result.ok) {
        setError(result.error);
        toast.error("Confira os itens e o motivo.");
      } else {
        setQuote(result.quote);
        setConfirmed(false);
        toast.success("Valores conferidos. Revise antes de concluir.");
      }
    });
  }
  return (
    <form
      className="bg-background min-w-0 space-y-5 rounded-lg border p-4 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!quote || !confirmed) return;
        start(async () => {
          setError("");
          requestKey.current ??= crypto.randomUUID();
          const result = await receiveReturnAction({
            ...input(),
            idempotencyKey: requestKey.current,
            expectedCredit: quote.creditTotal,
            expectedReplacementTotal: quote.replacementTotal,
            receivedConfirmed: true,
            settlementConfirmed: method === "MANUAL" && settled,
            settlementNote: note,
            manualMethod,
          });
          if (!result.ok) {
            setError(result.error);
            toast.error(result.error);
          } else {
            toast.success(
              result.pending
                ? "Peças recebidas. O acerto financeiro está pendente abaixo."
                : "Devolução / troca registrada com sucesso.",
              {
                action: {
                  label: "Ver registro",
                  onClick: () =>
                    document
                      .getElementById(result.id)
                      ?.scrollIntoView({ behavior: "smooth", block: "start" }),
                },
              },
            );
            router.refresh();
            setQuantities({});
            setReplacements([]);
            setQuote(null);
            setConfirmed(false);
            requestKey.current = null;
          }
        });
      }}
    >
      <div>
        <h2 className="text-lg font-semibold">Registrar peças recebidas</h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Use após receber e conferir as peças. O valor considera o desconto da venda
          original. Peças com defeito podem ficar em quarentena, sem disponibilidade para
          venda.
        </p>
      </div>
      <fieldset className="min-w-0 space-y-5" disabled={pending}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="return-kind">Operação</Label>
            <select
              id="return-kind"
              className="bg-background h-10 w-full rounded-md border px-2 text-sm"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as typeof kind);
                invalidate();
              }}
            >
              <option value="RETURN">Devolução</option>
              <option value="EXCHANGE">Troca por outros produtos / variantes</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="return-method">Acerto de valor a devolver</Label>
            <select
              id="return-method"
              className="bg-background h-10 w-full rounded-md border px-2 text-sm"
              value={method}
              onChange={(e) => {
                setMethod(e.target.value as typeof method);
                invalidate();
              }}
            >
              <option value="MANUAL">Presencial — registrar devolução do valor</option>
              {gatewayAvailable ? (
                <option value="GATEWAY">Estorno pelo Mercado Pago</option>
              ) : null}
            </select>
          </div>
        </div>
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="grid gap-3 rounded-md border p-3 sm:grid-cols-[1fr_7rem_11rem]"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium">{item.name}</p>
                <p className="text-muted-foreground text-xs">
                  {item.sku} · {item.remaining} de {item.quantity} disponíveis para
                  devolver
                </p>
              </div>
              <div className="space-y-1">
                <Label htmlFor={`return-qty-${item.id}`}>Quantidade</Label>
                <Input
                  id={`return-qty-${item.id}`}
                  type="number"
                  min="0"
                  max={item.remaining}
                  step="1"
                  disabled={item.remaining === 0}
                  value={quantities[item.id] ?? 0}
                  onChange={(e) => {
                    setQuantities((q) => ({ ...q, [item.id]: Number(e.target.value) }));
                    invalidate();
                  }}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`return-dest-${item.id}`}>Destino</Label>
                <select
                  id={`return-dest-${item.id}`}
                  className="bg-background h-8 w-full rounded-md border px-2 text-sm"
                  value={destinations[item.id] ?? "AVAILABLE"}
                  onChange={(e) => {
                    setDestinations((d) => ({
                      ...d,
                      [item.id]: e.target.value as "AVAILABLE" | "QUARANTINE",
                    }));
                    invalidate();
                  }}
                >
                  <option value="AVAILABLE">Voltar à venda</option>
                  <option value="QUARANTINE">Quarentena / defeito</option>
                </select>
              </div>
            </div>
          ))}
        </div>
        <div className="space-y-1">
          <Label htmlFor="return-reason">Motivo da devolução / troca</Label>
          <Textarea
            id="return-reason"
            maxLength={500}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              invalidate();
            }}
            placeholder="Ex.: tamanho não serviu; peças conferidas sem avarias."
          />
        </div>
        {extraAvailable > 0 ? (
          <div className="max-w-sm space-y-1">
            <Label htmlFor="return-extra">Frete e encargos a devolver (R$)</Label>
            <Input
              id="return-extra"
              type="number"
              min="0"
              max={extraAvailable}
              step="0.01"
              value={extra}
              onChange={(e) => {
                setExtra(Number(e.target.value));
                invalidate();
              }}
            />
            <p className="text-muted-foreground text-xs">
              Opcional. Saldo disponível: {formatCurrency(extraAvailable)}. Informe o
              valor aprovado para esta devolução.
            </p>
          </div>
        ) : null}
        {kind === "EXCHANGE" ? (
          <section className="space-y-3 border-t pt-4">
            <h3 className="font-semibold">Novas peças da troca</h3>
            <p className="text-muted-foreground text-xs">
              Os novos produtos usam os preços e promoções atuais. Escolha as
              características antes de adicionar.
            </p>
            <div className="flex gap-2">
              <Input
                aria-label="Buscar produtos para troca"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Nome, SKU ou característica"
              />
              <Button
                type="button"
                variant="outline"
                disabled={searching}
                onClick={() =>
                  startSearch(async () => {
                    const result = await searchSaleVariantsAction(search);
                    if (result.ok) setVariants(result.variants ?? []);
                    else toast.error(result.error);
                  })
                }
              >
                {searching ? "Buscando…" : "Buscar"}
              </Button>
            </div>
            <ul className="max-h-72 divide-y overflow-y-auto">
              {groupSaleProducts(variants).map((product) => (
                <li
                  key={product.id}
                  className="flex items-center justify-between gap-3 py-2 text-sm"
                >
                  <span>{product.name}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setChoosing(product)}
                  >
                    Escolher opções
                  </Button>
                </li>
              ))}
            </ul>
            {replacements.length ? (
              <ul className="divide-y">
                {replacements.map((line) => (
                  <li
                    key={line.id}
                    className="flex items-center justify-between gap-3 py-2 text-sm"
                  >
                    <span>
                      {line.quantity}× {line.name} · {line.variantName}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Remover ${line.sku}`}
                      onClick={() => {
                        setReplacements((r) => r.filter((i) => i.id !== line.id));
                        invalidate();
                      }}
                    >
                      Remover
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">
                Nenhuma peça nova selecionada.
              </p>
            )}
          </section>
        ) : null}
        <Button type="button" variant="secondary" onClick={review}>
          Conferir valores
        </Button>
        {quote ? (
          <section
            className="bg-muted space-y-3 rounded-md p-4"
            aria-label="Resumo da devolução ou troca"
          >
            <h3 className="font-semibold">Conferência</h3>
            {quote.lines.map((line) => (
              <p key={line.orderItemId} className="text-sm">
                {line.quantity}× {line.productName}: {formatCurrency(line.amount)}
              </p>
            ))}
            <p className="text-sm">
              Valor da devolução: <strong>{formatCurrency(quote.creditTotal)}</strong>
            </p>
            {kind === "EXCHANGE" ? (
              <p className="text-sm">
                Novas peças: <strong>{formatCurrency(quote.replacementTotal)}</strong>
              </p>
            ) : null}
            <p className="font-semibold">
              {settlementDescription(quote.balance)}:{" "}
              {formatCurrency(Math.abs(quote.balance))}
            </p>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              Confirmo que recebi e conferi as peças acima e autorizo a movimentação do
              estoque.
            </label>
            {method === "MANUAL" && quote.balance !== 0 ? (
              <div className="space-y-2">
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settled}
                    onChange={(e) => setSettled(e.target.checked)}
                  />
                  {quote.balance > 0
                    ? "Já recebi a diferença do cliente presencialmente (obrigatório para entregar a troca)."
                    : "Já devolvi este valor ao cliente presencialmente."}
                </label>
                {settled ? (
                  <>
                    <label className="grid gap-1 text-sm">
                      Forma do acerto presencial
                      <select
                        aria-label="Forma do acerto presencial"
                        className="bg-background h-10 rounded-md border px-2"
                        value={manualMethod}
                        onChange={(e) => {
                          setManualMethod(e.target.value as MoneyMethod);
                          requestKey.current = null;
                        }}
                      >
                        {methods.map((m) => (
                          <option key={m} value={m}>
                            {methodLabels[m]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="text-muted-foreground text-xs">
                      O valor será lançado no caixa aberto da loja.
                    </p>
                    <Label htmlFor="return-settlement-note">
                      Comprovante / forma de acerto
                    </Label>
                    <Input
                      id="return-settlement-note"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={500}
                      placeholder="Ex.: Pix recebido ou devolvido; referência do comprovante"
                    />
                  </>
                ) : (
                  <p className="text-muted-foreground text-xs">
                    O acerto ficará pendente no histórico até a confirmação.
                  </p>
                )}
              </div>
            ) : null}
            {method === "GATEWAY" ? (
              <p className="text-muted-foreground text-sm">
                Após registrar as peças, use “Estornar no Mercado Pago” no histórico para
                solicitar a devolução do valor.
              </p>
            ) : null}
            <Button
              type="submit"
              disabled={
                !confirmed ||
                (quote.balance > 0 && !settled) ||
                (settled && quote.balance !== 0 && note.trim().length < 3)
              }
            >
              {pending ? "Registrando…" : "Concluir recebimento / troca"}
            </Button>
          </section>
        ) : null}
      </fieldset>
      {error ? (
        <p role="alert" className="text-destructive text-sm whitespace-pre-wrap">
          {error}
        </p>
      ) : null}
      {choosing ? (
        <InStoreProductPicker
          context="troca"
          key={choosing.id}
          product={choosing}
          quantities={new Map(replacements.map((i) => [i.id, i.quantity]))}
          pending={pending}
          onClose={() => setChoosing(null)}
          onAdd={async (variant, quantity) => {
            setReplacements((current) => {
              const found = current.find((i) => i.id === variant.id);
              return found
                ? current.map((i) =>
                    i.id === variant.id ? { ...i, quantity: i.quantity + quantity } : i,
                  )
                : [...current, { ...variant, quantity }];
            });
            invalidate();
            setChoosing(null);
            toast.success("Peça adicionada à troca.");
            return true;
          }}
        />
      ) : null}
    </form>
  );
}
