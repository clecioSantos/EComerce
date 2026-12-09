import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

export function ProductFormSection({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <details open className="group bg-background space-y-4 rounded-lg border p-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <h2 className="text-base font-semibold">
          {title} <span className="text-muted-foreground font-normal">({count})</span>
        </h2>
        <span className="text-muted-foreground flex shrink-0 items-center gap-2 text-xs">
          <span className="group-open:hidden">Expandir</span>
          <span className="hidden group-open:inline">Recolher</span>
          <ChevronDown
            aria-hidden="true"
            className="size-4 transition-transform group-open:rotate-180"
          />
        </span>
      </summary>
      <div className="space-y-4">{children}</div>
    </details>
  );
}
