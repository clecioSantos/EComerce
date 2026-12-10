"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency } from "@/lib/format";
import {
  refundReturnAction,
  settleReturnAction,
} from "@/modules/returns/returns.actions";
import { methods, methodLabels, type MoneyMethod } from "@/modules/operations/money";

export function ReturnSettlement({
  id,
  method,
  balance,
}: {
  id: string;
  method: string;
  balance: number;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirmed, setConfirmed] = useState(false);
  const [note, setNote] = useState("");
  const [manualMethod, setManualMethod] = useState<MoneyMethod>("PIX");
  const [error, setError] = useState("");
  const gateway = method === "GATEWAY";
  return (
    <div className="mt-3 space-y-3 rounded-md border border-amber-500/40 p-3">
      <p className="text-sm font-medium">
        Acerto pendente: {formatCurrency(Math.abs(balance))}{" "}
        {balance < 0 ? "a devolver ao cliente" : "a receber"}.
      </p>
      {gateway ? (
        <p className="text-muted-foreground text-xs">
          O botão solicita o estorno pelo Mercado Pago. Em caso de falha, tente novamente
          neste mesmo registro para manter a proteção contra duplicidade.
        </p>
      ) : (
        <div className="space-y-1">
          <Label htmlFor={`settlement-note-${id}`}>Como o acerto foi realizado</Label>
          <label className="grid gap-1 text-sm">
            Forma do acerto presencial
            <select
              aria-label="Forma do acerto presencial"
              className="bg-background h-10 rounded-md border px-2"
              value={manualMethod}
              disabled={pending}
              onChange={(e) => setManualMethod(e.target.value as MoneyMethod)}
            >
              {methods.map((m) => (
                <option key={m} value={m}>
                  {methodLabels[m]}
                </option>
              ))}
            </select>
          </label>
          <Input
            id={`settlement-note-${id}`}
            value={note}
            maxLength={500}
            disabled={pending}
            placeholder="Ex.: Pix devolvido, comprovante 123"
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      )}
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          disabled={pending}
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        {gateway
          ? `Confirmo a solicitação de estorno de ${formatCurrency(Math.abs(balance))} na operadora.`
          : "Confirmo que o acerto financeiro já foi realizado presencialmente."}
      </label>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <Button
        type="button"
        disabled={pending || !confirmed || (!gateway && note.trim().length < 3)}
        onClick={() =>
          start(async () => {
            setError("");
            const action = gateway ? refundReturnAction : settleReturnAction;
            const result = await action({ id, note, confirmed: true, manualMethod });
            if (!result.ok) {
              setError(result.error);
              toast.error(result.error);
            } else {
              toast.success(
                gateway
                  ? "Estorno confirmado pela operadora."
                  : "Acerto presencial registrado.",
              );
              router.refresh();
            }
          })
        }
      >
        {pending
          ? "Processando…"
          : gateway
            ? "Estornar no Mercado Pago / consultar novamente"
            : "Confirmar acerto presencial"}
      </Button>
    </div>
  );
}
