"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { promoteCustomerAction } from "@/modules/customers/security.actions";

export function PromoteCustomerButton({
  userId,
  name,
}: {
  userId: string;
  name: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();
  return (
    <div className="space-y-3">
      <Button
        type="button"
        disabled={pending}
        onClick={() => {
          if (
            !window.confirm(
              `Tornar ${name} administrador? Essa conta terá acesso completo ao painel, incluindo produtos, pedidos, clientes e configurações da loja.`,
            )
          )
            return;
          setError("");
          start(async () => {
            try {
              const result = await promoteCustomerAction({ userId });
              if (!result.ok) {
                setError(result.error ?? "Não foi possível alterar o acesso.");
                return;
              }
              toast.success("Conta configurada como administradora.");
              router.refresh();
            } catch {
              setError("Não foi possível alterar o acesso. Tente novamente.");
            }
          });
        }}
      >
        {pending ? "Salvando…" : "Tornar administrador"}
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
