"use client";

import Image from "next/image";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/format";
import { variantRoom, type SaleProduct } from "@/modules/sales/products";
import type { SaleVariant } from "@/modules/sales/sales.service";

export function InStoreProductPicker({
  product,
  quantities,
  pending,
  onClose,
  onAdd,
  context = "venda",
  allowUnavailable = false,
}: {
  product: SaleProduct;
  quantities: ReadonlyMap<string, number>;
  pending: boolean;
  onClose: () => void;
  onAdd: (variant: SaleVariant, quantity: number) => Promise<boolean>;
  context?: "venda" | "troca" | "recebimento" | "link";
  allowUnavailable?: boolean;
}) {
  const attributes = [
    ...new Map(
      product.variants.flatMap((variant) =>
        variant.attributes.map(
          (attribute) =>
            [
              attribute.attributeId,
              { id: attribute.attributeId, name: attribute.attributeName },
            ] as const,
        ),
      ),
    ).values(),
  ];
  const first = product.variants.length === 1 ? product.variants[0] : null;
  const [selection, setSelection] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      first?.attributes.map((attribute) => [attribute.attributeId, attribute.valueId]) ??
        [],
    ),
  );
  const [simpleVariantId, setSimpleVariantId] = useState(first?.id ?? "");
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState("");
  const selected = attributes.length
    ? product.variants.find(
        (variant) =>
          variant.attributes.length === attributes.length &&
          variant.attributes.every(
            (attribute) => selection[attribute.attributeId] === attribute.valueId,
          ),
      )
    : product.variants.find((variant) => variant.id === simpleVariantId);
  const room = selected
    ? allowUnavailable
      ? 100000
      : variantRoom(selected, quantities)
    : 0;
  const image =
    selected?.image ??
    product.variants.find(
      (variant) =>
        variant.image &&
        variant.attributes.every(
          (attribute) =>
            !selection[attribute.attributeId] ||
            selection[attribute.attributeId] === attribute.valueId,
        ),
    )?.image ??
    product.image;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogTitle className="pr-8">Adicionar {product.name}</DialogTitle>
        <DialogDescription>
          Escolha as características e a quantidade antes de adicionar à {context}.
        </DialogDescription>
        {image ? (
          <div className="bg-muted relative h-40 rounded-md">
            <Image
              src={image}
              alt={product.name}
              fill
              sizes="400px"
              unoptimized
              className="object-contain"
            />
          </div>
        ) : null}
        {attributes.map((attribute, index) => {
          const preceding = attributes.slice(0, index);
          const ready = preceding.every((item) => selection[item.id]);
          const values = [
            ...new Map(
              product.variants.flatMap((variant) =>
                variant.attributes
                  .filter((item) => item.attributeId === attribute.id)
                  .map((item) => [item.valueId, item.value] as const),
              ),
            ).entries(),
          ];
          return (
            <fieldset key={attribute.id} className="space-y-2">
              <legend className="mb-2 font-medium">{attribute.name}</legend>
              <div className="flex flex-wrap gap-2">
                {values.map(([id, label]) => {
                  const available = product.variants.some(
                    (variant) =>
                      (allowUnavailable || variantRoom(variant, quantities) > 0) &&
                      variant.attributes.some(
                        (item) =>
                          item.attributeId === attribute.id && item.valueId === id,
                      ) &&
                      preceding.every((item) =>
                        variant.attributes.some(
                          (value) =>
                            value.attributeId === item.id &&
                            value.valueId === selection[item.id],
                        ),
                      ),
                  );
                  return (
                    <Button
                      key={id}
                      type="button"
                      variant={selection[attribute.id] === id ? "default" : "outline"}
                      aria-pressed={selection[attribute.id] === id}
                      disabled={pending || !ready || !available}
                      onClick={() => {
                        setSelection({
                          ...Object.fromEntries(
                            preceding.map((item) => [item.id, selection[item.id]]),
                          ),
                          [attribute.id]: id,
                        });
                        setQuantity(1);
                        setError("");
                      }}
                    >
                      {label}
                    </Button>
                  );
                })}
              </div>
              {!ready ? (
                <p className="text-muted-foreground text-xs">
                  Escolha {preceding.find((item) => !selection[item.id])?.name} primeiro.
                </p>
              ) : null}
            </fieldset>
          );
        })}
        {!attributes.length && product.variants.length > 1 ? (
          <div className="space-y-2">
            <Label htmlFor="sale-variation">Variação</Label>
            <select
              id="sale-variation"
              className="bg-background h-10 w-full rounded-md border px-2"
              value={simpleVariantId}
              disabled={pending}
              onChange={(event) => {
                setSimpleVariantId(event.target.value);
                setQuantity(1);
                setError("");
              }}
            >
              <option value="">Selecione uma opção</option>
              {product.variants.map((variant) => (
                <option
                  key={variant.id}
                  value={variant.id}
                  disabled={!allowUnavailable && variantRoom(variant, quantities) < 1}
                >
                  {variant.variantName} · {variant.sku}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        {selected ? (
          <div className="bg-muted/50 space-y-1 rounded-md p-3 text-sm">
            <p className="font-medium">{selected.variantName}</p>
            <p>
              {allowUnavailable
                ? "Informe o custo de compra após selecionar a variante."
                : `${formatCurrency(selected.unitPrice, selected.currency)} / un. · ${room} disponíveis para adicionar`}
            </p>
            <p className="text-muted-foreground text-xs">
              SKU {selected.sku}
              {quantities.get(selected.id)
                ? ` · ${quantities.get(selected.id)} já nesta ${context}`
                : ""}
            </p>
          </div>
        ) : null}
        <div className="space-y-2">
          <Label htmlFor="sale-picker-quantity">Quantidade para adicionar</Label>
          <Input
            id="sale-picker-quantity"
            type="number"
            min={1}
            max={room || 1}
            step={1}
            value={quantity}
            disabled={pending || !selected || room < 1}
            onChange={(event) => {
              setQuantity(Number(event.target.value));
              setError("");
            }}
          />
        </div>
        <p className="text-muted-foreground text-xs">
          {allowUnavailable
            ? "O recebimento adicionará as quantidades conferidas ao estoque."
            : `As opções sem saldo disponível ficam desativadas. O estoque é conferido novamente ao adicionar e ao concluir a ${context}.`}
        </p>
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={
              pending ||
              !selected ||
              !Number.isInteger(quantity) ||
              quantity < 1 ||
              quantity > room
            }
            onClick={async () => {
              if (!selected) return;
              const added = await onAdd(selected, quantity);
              if (added) onClose();
              else
                setError(
                  "A opção não foi adicionada. Confira o aviso e tente novamente.",
                );
            }}
          >
            {pending
              ? "Adicionando..."
              : `Adicionar ${context === "recebimento" || context === "link" ? "ao" : "à"} ${context}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
