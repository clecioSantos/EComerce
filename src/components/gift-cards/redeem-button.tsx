"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { redeemGiftCardAction } from "@/modules/gift-cards/gift-card.actions";

export function GiftCardRedeemButton({ token }: { token: string }) {
  const [confirm, setConfirm] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  if (!confirm)
    return <Button onClick={() => setConfirm(true)}>Registrar uso na loja física</Button>;
  return (
    <div className="space-y-3 rounded-md border p-4">
      <p className="text-sm">
        Confirma que o valor foi utilizado nesta compra? O cartão não poderá ser usado
        novamente.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const response = await redeemGiftCardAction(token);
              if (response.ok) toast.success("Uso do cartão registrado.");
              else toast.error(response.error);
              router.refresh();
              setConfirm(false);
            })
          }
        >
          {pending ? "Confirmando..." : "Confirmar uso único"}
        </Button>
        <Button variant="outline" disabled={pending} onClick={() => setConfirm(false)}>
          Voltar
        </Button>
      </div>
    </div>
  );
}
