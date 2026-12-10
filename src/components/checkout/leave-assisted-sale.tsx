"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { leaveAssistedSaleAction } from "@/modules/operations/assisted-customer.actions";
export function LeaveAssistedSale({ id }: { id: string }) {
  const [pending, start] = useTransition(),
    router = useRouter();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await leaveAssistedSaleAction(id);
          if (!result.ok) toast.error(result.error);
          else {
            toast.success("Reserva encerrada.");
            router.push("/produtos");
            router.refresh();
          }
        })
      }
    >
      {pending ? "Liberando reserva…" : "Desistir desta reserva"}
    </Button>
  );
}
