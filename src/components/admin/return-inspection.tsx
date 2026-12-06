"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { inspectReturnAction } from "@/modules/returns/returns.actions";

export function ReturnInspection({
  lineId,
  name,
  remaining,
}: {
  lineId: string;
  name: string;
  remaining: number;
}) {
  const router = useRouter();
  const [quantity, setQuantity] = useState(1);
  const [decision, setDecision] = useState("APPROVE");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [pending, start] = useTransition();
  const key = useRef<string | null>(null);
  return (
    <div className="bg-muted mt-3 space-y-2 rounded-md p-3 text-sm">
      <p className="font-medium">
        Conferir quarentena: {name} · {remaining} pendente(s)
      </p>
      <fieldset disabled={pending} className="min-w-0 space-y-2">
        <Input
          aria-label={`Quantidade para conferir ${name}`}
          type="number"
          min="1"
          max={remaining}
          step="1"
          value={quantity}
          onChange={(e) => {
            setQuantity(Number(e.target.value));
            setConfirmed(false);
            key.current = null;
          }}
        />
        <select
          aria-label={`Decisão para ${name}`}
          className="bg-background h-9 w-full rounded-md border px-2"
          value={decision}
          onChange={(e) => {
            setDecision(e.target.value);
            key.current = null;
            setConfirmed(false);
          }}
        >
          <option value="APPROVE">Aprovado — liberar para venda</option>
          <option value="DISCARD">Não aproveitável — baixar do estoque</option>
        </select>
        <Input
          aria-label={`Motivo da conferência de ${name}`}
          maxLength={300}
          placeholder="Resultado da conferência / motivo da baixa"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setConfirmed(false);
            key.current = null;
          }}
        />
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          Confirmo a conferência e a movimentação indicada.
        </label>
        <Button
          type="button"
          disabled={
            !confirmed ||
            reason.trim().length < 5 ||
            quantity <= 0 ||
            quantity > remaining
          }
          onClick={() =>
            start(async () => {
              key.current ??= crypto.randomUUID();
              const result = await inspectReturnAction({
                lineId,
                quantity,
                decision,
                reason,
                confirmed: true,
                idempotencyKey: key.current,
              });
              if (!result.ok) toast.error(result.error);
              else {
                toast.success("Quarentena conferida.");
                router.refresh();
              }
            })
          }
        >
          {pending ? "Conferindo…" : "Confirmar conferência"}
        </Button>
      </fieldset>
    </div>
  );
}
