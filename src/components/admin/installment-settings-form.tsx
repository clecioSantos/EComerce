"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency } from "@/lib/format";
import {
  installmentCharge,
  type InstallmentSettings,
} from "@/modules/payments/installments";
import { saveInstallmentSettingsAction } from "@/modules/payments/installments.actions";

export function InstallmentSettingsForm({ initial }: { initial: InstallmentSettings }) {
  const [settings, setSettings] = useState(initial);
  const [example, setExample] = useState(100);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const custom = settings.mode === "STORE";
  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await saveInstallmentSettingsAction(settings);
      if (result.ok) toast.success("Regras de parcelamento salvas.");
      else {
        setError(result.error ?? "Não foi possível salvar.");
        toast.error(result.error);
      }
    });
  }
  return (
    <form onSubmit={save} className="bg-background min-w-0 space-y-5 rounded-lg border p-5">
      <div>
        <h2 className="text-lg font-semibold">Parcelamento no cartão</h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Defina as condições oferecidas nas compras online. As novas regras valem para
          novas compras; pedidos já realizados mantêm as condições registradas.
        </p>
      </div>
      <fieldset disabled={pending} className="min-w-0 space-y-5">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(e) => setSettings((s) => ({ ...s, enabled: e.target.checked }))}
          />
          Permitir parcelamento (desmarcado: somente 1x)
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="installment-max">Máximo de parcelas</Label>
            <Input
              id="installment-max"
              type="number"
              min="1"
              max="24"
              step="1"
              required
              value={settings.maxInstallments}
              onChange={(e) => {
                const n = Number(e.target.value);
                setSettings((s) => ({
                  ...s,
                  maxInstallments: n,
                  interestFreeInstallments: Math.min(s.interestFreeInstallments, n),
                }));
              }}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="installment-min">Valor mínimo por parcela (R$)</Label>
            <Input
              id="installment-min"
              type="number"
              min="0"
              max="9999999"
              step="0.01"
              required
              value={settings.minInstallmentAmount}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  minInstallmentAmount: Number(e.target.value),
                }))
              }
            />
            <p className="text-muted-foreground text-xs">
              Zero desativa o mínimo. Compras abaixo do mínimo continuam disponíveis em
              1x.
            </p>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="installment-mode">Política de juros</Label>
            <select
              id="installment-mode"
              className="border-input bg-background h-10 w-full rounded-md border px-3 text-sm"
              value={settings.mode}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  mode: e.target.value as InstallmentSettings["mode"],
                  plans: s.plans.map((p) => ({
                    ...p,
                    surchargePercent:
                      p.installments <= s.interestFreeInstallments
                        ? 0
                        : p.surchargePercent,
                  })),
                }))
              }
            >
              <option value="GATEWAY">
                Juros do Mercado Pago — condições reais do cartão
              </option>
              <option value="STORE">Percentuais definidos pela loja</option>
            </select>
          </div>
          {custom ? (
            <div className="space-y-2">
              <Label htmlFor="installment-free">Sem juros até</Label>
              <Input
                id="installment-free"
                type="number"
                min="1"
                max={settings.maxInstallments}
                step="1"
                required
                value={settings.interestFreeInstallments}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setSettings((s) => ({
                    ...s,
                    interestFreeInstallments: n,
                    plans: s.plans.map((p) => ({
                      ...p,
                      surchargePercent: p.installments <= n ? 0 : p.surchargePercent,
                    })),
                  }));
                }}
              />
            </div>
          ) : null}
        </div>
        <p className="bg-muted rounded-md p-3 text-sm">
          {custom
            ? "Os percentuais abaixo são acréscimos totais sobre produtos com desconto + frete, não juros mensais. Para evitar juros duplicados, só oferecemos planos que o Mercado Pago confirme sem juros para o comprador. Ative essas parcelas sem juros na sua conta Mercado Pago; as tarifas da operadora continuam sendo descontadas do recebimento da loja."
            : "O Mercado Pago calcula os juros conforme a conta e o cartão. A loja limita as opções abaixo, e o cliente vê o valor real de cada parcela e o total antes de pagar. Para absorver os juros, configure parcelas sem juros na sua conta Mercado Pago ou use a política de percentuais da loja."}
        </p>
        {custom ? (
          <div className="max-w-xs space-y-2">
            <Label htmlFor="installment-example">Simular compra de (R$)</Label>
            <Input
              id="installment-example"
              type="number"
              min="0.01"
              max="9999999"
              step="0.01"
              value={example}
              onChange={(e) => setExample(Number(e.target.value))}
            />
          </div>
        ) : null}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="text-muted-foreground mb-3 text-left text-xs">
              A disponibilidade final depende também da bandeira, do emissor e das
              condições da sua conta Mercado Pago.
            </caption>
            <thead>
              <tr className="border-b">
                <th className="py-2">Oferecer</th>
                <th>Parcelas</th>
                {custom ? (
                  <>
                    <th>Acréscimo total (%)</th>
                    <th>Simulação</th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {settings.plans
                .filter(
                  (p) =>
                    p.installments <= (settings.enabled ? settings.maxInstallments : 1),
                )
                .map((plan) => {
                  const free = plan.installments <= settings.interestFreeInstallments;
                  const total = installmentCharge(
                    Number.isFinite(example) ? example : 0,
                    free ? 0 : plan.surchargePercent,
                  ).chargeAmount;
                  return (
                    <tr key={plan.installments} className="border-b last:border-0">
                      <td className="py-3">
                        <input
                          aria-label={`Oferecer ${plan.installments}x`}
                          type="checkbox"
                          disabled={plan.installments === 1}
                          checked={plan.enabled}
                          onChange={(e) =>
                            setSettings((s) => ({
                              ...s,
                              plans: s.plans.map((p) =>
                                p.installments === plan.installments
                                  ? { ...p, enabled: e.target.checked }
                                  : p,
                              ),
                            }))
                          }
                        />
                      </td>
                      <td className="pr-3">{plan.installments}x</td>
                      {custom ? (
                        <>
                          <td className="pr-3">
                            <Input
                              aria-label={`Acréscimo em ${plan.installments}x`}
                              className="w-28"
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              required
                              disabled={free || !plan.enabled}
                              value={free ? 0 : plan.surchargePercent}
                              onChange={(e) =>
                                setSettings((s) => ({
                                  ...s,
                                  plans: s.plans.map((p) =>
                                    p.installments === plan.installments
                                      ? { ...p, surchargePercent: Number(e.target.value) }
                                      : p,
                                  ),
                                }))
                              }
                            />
                          </td>
                          <td className="text-muted-foreground min-w-36 text-xs">
                            {plan.installments}x de aproximadamente{" "}
                            {formatCurrency(total / plan.installments)}
                            <br />
                            Total {formatCurrency(total)}
                            {free ? " · sem juros" : ""}
                          </td>
                        </>
                      ) : null}
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </fieldset>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <Button disabled={pending} type="submit">
        {pending ? "Salvando…" : "Salvar parcelamento"}
      </Button>
    </form>
  );
}
