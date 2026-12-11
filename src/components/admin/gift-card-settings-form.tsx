"use client";

import { useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency } from "@/lib/format";
import { saveGiftCardSettingsAction } from "@/modules/gift-cards/gift-card.actions";
import { parseReais, type GiftCardSettingsInput } from "@/modules/gift-cards/rules";

export function GiftCardSettingsForm({ initial }: { initial: GiftCardSettingsInput }) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [custom, setCustom] = useState(initial.allowCustomAmount);
  const [amounts, setAmounts] = useState(initial.amounts);
  const [newAmount, setNewAmount] = useState("");
  const [amountError, setAmountError] = useState<string | null>(null);
  const [minimum, setMinimum] = useState((initial.minAmount / 100).toFixed(2));
  const [maximum, setMaximum] = useState((initial.maxAmount / 100).toFixed(2));
  const [pending, startTransition] = useTransition();

  function includeNewAmount(): number[] | null {
    if (!newAmount.trim()) return amounts;
    const amount = parseReais(newAmount);
    if (!Number.isInteger(amount) || amount < 100 || amount > 10000000) {
      setAmountError(
        "Informe um valor entre R$ 1,00 e R$ 100.000,00, com até duas casas decimais.",
      );
      return null;
    }
    if (amounts.includes(amount)) {
      setAmountError("Este valor já está na lista.");
      return null;
    }
    if (amounts.length >= 30) {
      setAmountError("Você pode cadastrar até 30 valores.");
      return null;
    }
    const next = [...amounts, amount].sort((a, b) => a - b);
    setAmounts(next);
    setNewAmount("");
    setAmountError(null);
    return next;
  }

  return (
    <form
      className="bg-background space-y-5 rounded-lg border p-5"
      onSubmit={(event) => {
        event.preventDefault();
        const nextAmounts = includeNewAmount();
        if (!nextAmounts) return;
        startTransition(async () => {
          const response = await saveGiftCardSettingsAction({
            enabled,
            allowCustomAmount: custom,
            amounts: nextAmounts,
            minAmount: parseReais(minimum),
            maxAmount: parseReais(maximum),
          });
          if (response.ok) toast.success("Configurações salvas.");
          else toast.error(response.error);
        });
      }}
    >
      <h2 className="text-lg font-semibold">Configurar cartões de presente</h2>
      <label className="flex items-center gap-3 text-sm">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        Habilitar venda de cartões de presente no site
      </label>
      <div className="min-w-0 space-y-3">
        <h3 className="text-sm font-medium">Valores disponíveis</h3>
        {amounts.length ? (
          <ul className="flex flex-wrap gap-2" aria-label="Valores disponíveis">
            {amounts.map((amount) => (
              <li
                key={amount}
                className="bg-muted flex items-center gap-1 rounded-lg border py-1 pr-1 pl-3"
              >
                <span className="text-sm font-medium">
                  {formatCurrency(amount / 100)}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  disabled={pending}
                  aria-label={`Remover valor de ${formatCurrency(amount / 100)}`}
                  onClick={() => {
                    setAmounts((current) => current.filter((value) => value !== amount));
                    setAmountError(null);
                  }}
                >
                  <X className="size-3.5" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">Nenhum valor fixo adicionado.</p>
        )}
        <div className="space-y-2">
          <Label htmlFor="gift-new-amount">Adicionar valor (R$)</Label>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              id="gift-new-amount"
              className="sm:max-w-48"
              inputMode="decimal"
              value={newAmount}
              disabled={pending}
              aria-invalid={!!amountError}
              aria-describedby={amountError ? "gift-amount-error" : "gift-amount-hint"}
              onChange={(event) => {
                setNewAmount(event.target.value);
                setAmountError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  includeNewAmount();
                }
              }}
              placeholder="Ex.: 100,00"
            />
            <Button
              type="button"
              variant="outline"
              disabled={pending || !newAmount.trim()}
              onClick={includeNewAmount}
            >
              <Plus aria-hidden="true" /> Adicionar valor
            </Button>
          </div>
        </div>
        {amountError ? (
          <p id="gift-amount-error" role="alert" className="text-destructive text-sm">
            {amountError}
          </p>
        ) : null}
        <p id="gift-amount-hint" className="text-muted-foreground text-xs">
          Adicione um valor por vez. Para excluir, clique no × ao lado do valor.{" "}
          {amounts.length}/30 valores. Clique em Salvar configurações para confirmar.
        </p>
      </div>
      <label className="flex items-center gap-3 text-sm">
        <input
          type="checkbox"
          checked={custom}
          onChange={(e) => setCustom(e.target.checked)}
        />
        Permitir valor personalizado
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="gift-minimum">Mínimo personalizado (R$)</Label>
          <Input
            id="gift-minimum"
            inputMode="decimal"
            value={minimum}
            onChange={(e) => setMinimum(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="gift-maximum">Máximo personalizado (R$)</Label>
          <Input
            id="gift-maximum"
            inputMode="decimal"
            value={maximum}
            onChange={(e) => setMaximum(e.target.value)}
          />
        </div>
      </div>
      <p className="text-muted-foreground text-sm">
        Uso único no site ou na loja física, sem saldo remanescente. Desativar a venda no
        site não impede a emissão presencial pelo administrador nem invalida cartões já
        comprados.
      </p>
      <Button type="submit" disabled={pending}>
        {pending ? "Salvando..." : "Salvar configurações"}
      </Button>
    </form>
  );
}
