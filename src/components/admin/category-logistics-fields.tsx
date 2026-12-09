"use client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  LOGISTICS_FIELDS,
  resolveLogistics,
  type LogisticsCategory,
  type LogisticsField,
} from "@/modules/shipping/logistics";
import { categoryLogisticsSchema } from "@/modules/categories/logistics-schema";

export type LogisticsDraft = Record<LogisticsField, string>;
export const emptyLogisticsDraft = (): LogisticsDraft => ({
  weight: "",
  height: "",
  width: "",
  length: "",
});
const labels = {
  weight: "Peso (kg)",
  height: "Altura (cm)",
  width: "Largura (cm)",
  length: "Comprimento (cm)",
};
export function CategoryLogisticsFields({
  value,
  onChange,
  parentId,
  categories,
  storeId,
  prefix,
}: {
  value: LogisticsDraft;
  onChange: (value: LogisticsDraft) => void;
  parentId: string;
  categories: LogisticsCategory[];
  storeId: string;
  prefix: string;
}) {
  const inherited = resolveLogistics(
    { storeId, categoryId: parentId === "none" ? null : parentId },
    new Map(categories.map((category) => [category.id, category])),
  );
  return (
    <fieldset className="min-w-0 space-y-3 border-t pt-4">
      <legend className="px-1 text-sm font-semibold">Peso e dimensões para frete</legend>
      <p className="text-muted-foreground text-xs">
        Campos vazios serão herdados automaticamente das categorias superiores ou dos
        valores padrão do sistema.
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {LOGISTICS_FIELDS.map((field) => {
          const own = categoryLogisticsSchema.shape[field].safeParse(value[field]);
          const hasOwn = own.success && own.data != null;
          const source = inherited.sources[field];
          const amount = (hasOwn ? own.data! : inherited.values[field]).toLocaleString(
            "pt-BR",
            { maximumFractionDigits: 3 },
          );
          const error = !own.success ? own.error.issues[0].message : null;
          return (
            <div key={field} className="min-w-0 space-y-2">
              <Label htmlFor={`${prefix}-${field}`}>{labels[field]}</Label>
              <Input
                id={`${prefix}-${field}`}
                type="text"
                inputMode="decimal"
                value={value[field]}
                aria-invalid={!!error}
                aria-describedby={`${prefix}-${field}-help`}
                onChange={(event) => onChange({ ...value, [field]: event.target.value })}
                placeholder="Herdar automaticamente"
              />
              <p
                id={`${prefix}-${field}-help`}
                className={`text-xs ${error ? "text-destructive" : "text-muted-foreground"}`}
              >
                {error ??
                  `${hasOwn ? "Próprio da categoria" : source.kind === "category" ? `Herdado de ${source.name}` : "Padrão do sistema"} — ${amount} ${field === "weight" ? "kg" : "cm"}.`}
              </p>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
