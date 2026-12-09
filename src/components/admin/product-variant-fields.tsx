import type { ReactNode } from "react";
import type { AttributeDTO } from "@/modules/products/types";

export function ProductVariantFields({
  attributes,
  valueIds,
  index,
  name,
  children,
}: {
  attributes: AttributeDTO[];
  valueIds: string[];
  index: number;
  name?: string | null;
  children: ReactNode;
}) {
  const selected = new Set(valueIds);
  const combination = attributes
    .flatMap((attribute) =>
      attribute.values
        .filter((value) => selected.has(value.id))
        .map((value) => `${attribute.name}: ${value.value}`),
    )
    .join(" · ");
  const label = combination || name || `Variante ${index + 1}`;
  return (
    <div
      role="group"
      aria-label={`Variante ${index + 1}: ${label}`}
      className="space-y-3 rounded-md border p-3"
    >
      <div className="border-b pb-3">
        <p className="text-muted-foreground text-xs">Variante {index + 1}</p>
        <h3 className="text-base font-semibold break-words">{label}</h3>
      </div>
      {children}
    </div>
  );
}
