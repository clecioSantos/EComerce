"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { searchSaleVariantsAction } from "@/modules/sales/sales.actions";
import type { SaleVariant } from "@/modules/sales/sales.service";
import { groupSaleProducts, type SaleProduct } from "@/modules/sales/products";
import { InStoreProductPicker } from "./in-store-product-picker";
export type BasketLine = SaleVariant & { quantity: number; purchaseCost?: string };
export function ProductBasket({
  lines,
  onChange,
  receiving = false,
  disabled = false,
}: {
  lines: BasketLine[];
  onChange: (lines: BasketLine[]) => void;
  receiving?: boolean;
  disabled?: boolean;
}) {
  const [search, setSearch] = useState(""),
    [variants, setVariants] = useState<SaleVariant[]>([]),
    [choosing, setChoosing] = useState<SaleProduct | null>(null),
    [pending, start] = useTransition();
  return (
    <section className="min-w-0 space-y-3">
      <div className="flex gap-2">
        <Input
          aria-label={
            receiving ? "Buscar produtos para recebimento" : "Buscar produtos para link"
          }
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          disabled={disabled}
          placeholder="Nome, SKU ou característica"
        />
        <Button
          type="button"
          variant="outline"
          disabled={pending || disabled}
          onClick={() =>
            start(async () => {
              const r = await searchSaleVariantsAction(search);
              if (r.ok) setVariants(r.variants ?? []);
              else toast.error(r.error);
            })
          }
        >
          {pending ? "Buscando…" : "Buscar produtos"}
        </Button>
      </div>
      <ul className="max-h-64 divide-y overflow-y-auto">
        {groupSaleProducts(variants).map((p) => (
          <li className="flex items-center justify-between gap-3 py-2 text-sm" key={p.id}>
            <span>{p.name}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => setChoosing(p)}
            >
              Escolher opções
            </Button>
          </li>
        ))}
      </ul>
      {lines.length ? (
        <ul className="divide-y">
          {lines.map((l) => (
            <li
              className="grid items-end gap-3 py-3 sm:grid-cols-[1fr_7rem_9rem_auto]"
              key={l.id}
            >
              <div className="min-w-0 text-sm">
                <p className="font-medium">{l.name}</p>
                <p className="text-muted-foreground">
                  {l.variantName} · {l.sku}
                </p>
              </div>
              <label className="grid gap-1 text-xs">
                Quantidade
                <Input
                  aria-label={`Quantidade de ${l.sku}`}
                  type="number"
                  min="1"
                  max={receiving ? 100000 : 999}
                  step="1"
                  value={l.quantity}
                  disabled={disabled}
                  onChange={(e) =>
                    onChange(
                      lines.map((v) =>
                        v.id === l.id ? { ...v, quantity: Number(e.target.value) } : v,
                      ),
                    )
                  }
                />
              </label>
              {receiving ? (
                <label className="grid gap-1 text-xs">
                  Custo unitário (R$)
                  <Input
                    aria-label={`Custo de ${l.sku}`}
                    type="number"
                    min="0"
                    max="9999999"
                    step="0.0001"
                    required
                    value={l.purchaseCost ?? ""}
                    disabled={disabled}
                    onChange={(e) =>
                      onChange(
                        lines.map((v) =>
                          v.id === l.id ? { ...v, purchaseCost: e.target.value } : v,
                        ),
                      )
                    }
                  />
                </label>
              ) : (
                <span />
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={disabled}
                aria-label={`Remover ${l.sku}`}
                onClick={() => onChange(lines.filter((v) => v.id !== l.id))}
              >
                Remover
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">Nenhuma variante selecionada.</p>
      )}
      {choosing ? (
        <InStoreProductPicker
          key={choosing.id}
          context={receiving ? "recebimento" : "link"}
          allowUnavailable={receiving}
          product={choosing}
          quantities={new Map(lines.map((l) => [l.id, l.quantity]))}
          pending={disabled}
          onClose={() => setChoosing(null)}
          onAdd={async (v, quantity) => {
            const exists = lines.find((l) => l.id === v.id);
            onChange(
              exists
                ? lines.map((l) =>
                    l.id === v.id ? { ...l, quantity: l.quantity + quantity } : l,
                  )
                : [
                    ...lines,
                    {
                      ...v,
                      quantity,
                      purchaseCost: v.unitCost == null ? "" : String(v.unitCost),
                    },
                  ],
            );
            setChoosing(null);
            toast.success(`${quantity}× ${v.name} adicionado.`);
            return true;
          }}
        />
      ) : null}
    </section>
  );
}
