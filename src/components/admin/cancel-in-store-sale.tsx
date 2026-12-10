"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cancelInStoreSaleAction } from "@/modules/sales/sales.actions";

export function CancelInStoreSale({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  return (
    <details className="space-y-3 rounded-md border p-3 text-sm">
      <summary className="cursor-pointer font-medium">Cancelar venda presencial</summary>
      <p className="text-muted-foreground mt-3">
        O cancelamento devolve todos os itens ao estoque e retira o valor da receita paga.
        O acerto do dinheiro é feito presencialmente.
      </p>
      <Label htmlFor={`cancel-sale-${orderId}`}>Motivo</Label>
      <Input
        id={`cancel-sale-${orderId}`}
        value={reason}
        maxLength={300}
        disabled={pending}
        onChange={(event) => setReason(event.target.value)}
      />
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={confirmed}
          disabled={pending}
          onChange={(event) => setConfirmed(event.target.checked)}
        />
        Confirmo a devolução dos produtos ao estoque e o acerto presencial com o cliente.
      </label>
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : null}
      <Button
        type="button"
        variant="destructive"
        disabled={pending || !confirmed || reason.trim().length < 3}
        onClick={() =>
          startTransition(async () => {
            try {
              const result = await cancelInStoreSaleAction({ orderId, reason });
              if (result.ok) {
                toast.success("Venda cancelada e estoque devolvido.");
                router.refresh();
              } else setError(result.error);
            } catch {
              setError(
                "Não foi possível confirmar. Tente novamente; a devolução não será duplicada.",
              );
            }
          })
        }
      >
        {pending ? "Cancelando..." : "Cancelar e devolver ao estoque"}
      </Button>
    </details>
  );
}
