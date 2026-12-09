import { LoaderCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

export default function ReplenishmentLoading() {
  return (
    <div className="mx-auto max-w-6xl min-w-0 space-y-6" aria-busy="true">
      <h1 className="text-2xl font-bold">Reposição e avisos por WhatsApp</h1>
      <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm">
        <LoaderCircle
          aria-hidden="true"
          className="size-4 animate-spin motion-reduce:animate-none"
        />
        Carregando estoque e avisos…
      </p>
      <div aria-hidden="true" className="space-y-4">
        <Skeleton className="h-56 w-full motion-reduce:animate-none" />
        <Skeleton className="h-32 w-full motion-reduce:animate-none" />
        <Skeleton className="h-40 w-full motion-reduce:animate-none" />
      </div>
    </div>
  );
}
