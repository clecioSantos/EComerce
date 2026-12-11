"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency } from "@/lib/format";
import { purchaseGiftCardAction } from "@/modules/gift-cards/gift-card.actions";
import { parseReais, type GiftCardSettingsInput } from "@/modules/gift-cards/rules";

export function GiftCardPurchaseForm({ settings }: { settings: GiftCardSettingsInput }) {
  const router = useRouter();
  const [selected, setSelected] = useState(String(settings.amounts[0] ?? "custom"));
  const [custom, setCustom] = useState("");
  const [attempt, setAttempt] = useState<{ key: string; amount: number } | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="space-y-5 rounded-xl border p-6"
      onSubmit={(event) => {
        event.preventDefault();
        const amount = selected === "custom" ? parseReais(custom) : Number(selected);
        if (!Number.isSafeInteger(amount) || amount < 100) {
          toast.error("Informe um valor válido.");
          return;
        }
        const currentAttempt =
          attempt?.amount === amount ? attempt : { key: crypto.randomUUID(), amount };
        setAttempt(currentAttempt);
        startTransition(async () => {
          const response = await purchaseGiftCardAction({
            amount,
            issueKey: currentAttempt.key,
          });
          if (response.ok) {
            toast.success("Cartão de presente adicionado ao carrinho.");
            router.push("/carrinho");
            router.refresh();
          }
          else toast.error(response.error);
        });
      }}
    >
      <fieldset disabled={pending} className="space-y-3">
        <legend className="mb-3 font-semibold">Escolha o valor do presente</legend>
        <div className="flex flex-wrap gap-3">
          {settings.amounts.map((amount) => (
            <label
              key={amount}
              className="flex cursor-pointer items-center gap-2 rounded-md border px-4 py-3"
            >
              <input
                type="radio"
                name="gift-amount"
                value={amount}
                checked={selected === String(amount)}
                onChange={() => setSelected(String(amount))}
              />
              {formatCurrency(amount / 100)}
            </label>
          ))}
        </div>
        {settings.allowCustomAmount ? (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="gift-amount"
                checked={selected === "custom"}
                onChange={() => setSelected("custom")}
              />
              Outro valor
            </label>
            {selected === "custom" ? (
              <div className="space-y-2">
                <Label htmlFor="custom-gift-value">Valor em reais</Label>
                <Input
                  id="custom-gift-value"
                  inputMode="decimal"
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                  required
                />
                <p className="text-muted-foreground text-xs">
                  De {formatCurrency(settings.minAmount / 100)} até{" "}
                  {formatCurrency(settings.maxAmount / 100)}.
                </p>
              </div>
            ) : null}
          </>
        ) : null}
      </fieldset>
      <p className="text-muted-foreground text-sm">
        Adicione ao carrinho e pague junto com seus produtos no checkout. Após a aprovação, baixe o PDF e envie para quem vai receber o
        presente. Uso único no site ou na loja física, sem saldo remanescente.
      </p>
      <Button disabled={pending} type="submit">
        {pending ? "Adicionando..." : "Adicionar ao carrinho"}
      </Button>
    </form>
  );
}
