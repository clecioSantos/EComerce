/** Shared by server-side quoting and the category editor. Units: kg and cm. */
export const LOGISTICS_FIELDS = ["weight", "height", "width", "length"] as const;
export type LogisticsField = (typeof LOGISTICS_FIELDS)[number];
export type LogisticsValues = Record<LogisticsField, number>;
export type LogisticsInput = Partial<Record<LogisticsField, unknown>>;
export const DEFAULT_LOGISTICS: Readonly<LogisticsValues> = Object.freeze({
  weight: 0.3,
  height: 5,
  width: 20,
  length: 30,
});
export interface LogisticsCategory extends LogisticsInput {
  id: string;
  name: string;
  parentId: string | null;
  storeId: string;
}
export function positiveLogisticsValue(value: unknown): number | null {
  if (value == null || typeof value === "boolean") return null;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}
export interface LogisticsSource {
  kind: "variant" | "product" | "category" | "system";
  id?: string;
  name?: string;
}
export function resolveLogistics(
  input: {
    variant?: LogisticsInput;
    product?: LogisticsInput;
    storeId?: string;
    categoryId?: string | null;
    /** Future multi-category callers: primary category wins, otherwise deepest then ID. */
    categoryIds?: string[];
  },
  categories: ReadonlyMap<string, LogisticsCategory> = new Map(),
) {
  const chain = (id: string | null | undefined) => {
    const result: LogisticsCategory[] = [];
    const visited = new Set<string>();
    while (id && !visited.has(id)) {
      visited.add(id);
      const category = categories.get(id);
      if (!input.storeId || !category || category.storeId !== input.storeId) break;
      result.push(category);
      id = category.parentId;
    }
    return result;
  };
  const categoryId =
    input.categoryId ??
    [...(input.categoryIds ?? [])].sort(
      (a, b) => chain(b).length - chain(a).length || a.localeCompare(b, "en"),
    )[0];
  const levels: { values: LogisticsInput; source: LogisticsSource }[] = [
    { values: input.variant ?? {}, source: { kind: "variant" } },
    { values: input.product ?? {}, source: { kind: "product" } },
    ...chain(categoryId).map((category) => ({
      values: category,
      source: { kind: "category" as const, id: category.id, name: category.name },
    })),
    { values: DEFAULT_LOGISTICS, source: { kind: "system" } },
  ];
  const values = {} as LogisticsValues;
  const sources = {} as Record<LogisticsField, LogisticsSource>;
  for (const field of LOGISTICS_FIELDS) {
    for (const level of levels) {
      const value = positiveLogisticsValue(level.values[field]);
      if (value !== null) {
        values[field] = value;
        sources[field] = level.source;
        break;
      }
    }
  }
  return { values, sources };
}
