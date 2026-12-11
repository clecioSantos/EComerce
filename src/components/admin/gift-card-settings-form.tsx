"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveGiftCardSettingsAction } from "@/modules/gift-cards/gift-card.actions";
import { parseReais, type GiftCardSettingsInput } from "@/modules/gift-cards/rules";

export function GiftCardSettingsForm({ initial }: { initial: GiftCardSettingsInput }) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [custom, setCustom] = useState(initial.allowCustomAmount);
  const [amounts, setAmounts] = useState(
    initial.amounts.map((v) => (v / 100).toFixed(2).replace(".", ",")).join("; "),
  );
  const [minimum, setMinimum] = useState((initial.minAmount / 100).toFixed(2));
  const [maximum, setMaximum] = useState((initial.maxAmount / 100).toFixed(2));
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="bg-background space-y-5 rounded-lg border p-5"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const response = await saveGiftCardSettingsAction({
            enabled,
            allowCustomAmount: custom,
            amounts: amounts.trim() ? amounts.split(";").map(parseReais) : [],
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
      <div className="space-y-2">
        <Label htmlFor="gift-amounts">Valores disponíveis (R$)</Label>
        <Input
          id="gift-amounts"
          value={amounts}
          onChange={(e) => setAmounts(e.target.value)}
          placeholder="50,00; 100,00; 200,00"
        />
        <p className="text-muted-foreground text-xs">
          Separe os valores com ponto e vírgula. Exemplo: 50,00; 100,00; 200,00.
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
