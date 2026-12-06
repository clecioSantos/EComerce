"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cancelRestockAction } from "@/modules/operations/restock.actions";
export function CancelRestockButton({ id }: { id: string }) {
  const [pending, start] = useTransition(),
    router = useRouter();
  return (
    <Button
      type="button"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await cancelRestockAction(id);
          if (r.ok) {
            toast.success("Aviso cancelado.");
            router.refresh();
          } else toast.error(r.error);
        })
      }
    >
      {pending ? "Cancelando…" : "Cancelar aviso"}
    </Button>
  );
}
