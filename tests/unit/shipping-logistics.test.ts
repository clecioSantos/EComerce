import { describe, it, expect } from "vitest";
import {
  DEFAULT_LOGISTICS,
  resolveLogistics,
  type LogisticsCategory,
} from "@/modules/shipping/logistics";
import { categoryLogisticsSchema } from "@/modules/categories/logistics-schema";
const root: LogisticsCategory = {
  id: "root",
  name: "Roupas",
  parentId: null,
  storeId: "shop",
  weight: 0.3,
  height: 5,
  width: 20,
  length: 30,
};
const parent: LogisticsCategory = {
  id: "parent",
  name: "Calças",
  parentId: "root",
  storeId: "shop",
  weight: 0.5,
  width: 25,
};
const leaf: LogisticsCategory = {
  id: "leaf",
  name: "Jeans",
  parentId: "parent",
  storeId: "shop",
  length: 40,
};
const categories = (...rows: LogisticsCategory[]) =>
  new Map(rows.map((row) => [row.id, row]));
const all = categories(root, parent, leaf);
describe("logistics inheritance", () => {
  it("prioritizes all own variant fields", () => {
    const values = { weight: 0.6, height: 6, width: 26, length: 36 };
    expect(
      resolveLogistics({ variant: values, storeId: "shop", categoryId: "leaf" }, all)
        .values,
    ).toEqual(values);
  });
  it("resolves each field across variant, product and multiple category levels", () => {
    const result = resolveLogistics(
      {
        variant: { weight: 0.6 },
        product: { length: 35 },
        storeId: "shop",
        categoryId: "leaf",
      },
      all,
    );
    expect(result.values).toEqual({ weight: 0.6, height: 5, width: 25, length: 35 });
    expect(result.sources).toEqual({
      weight: { kind: "variant" },
      length: { kind: "product" },
      height: { kind: "category", id: "root", name: "Roupas" },
      width: { kind: "category", id: "parent", name: "Calças" },
    });
  });
  it("inherits from immediate category then parent then root", () => {
    expect(resolveLogistics({ storeId: "shop", categoryId: "leaf" }, all).values).toEqual(
      { weight: 0.5, height: 5, width: 25, length: 40 },
    );
  });
  it("uses centralized defaults without categories, for missing categories and empty roots", () => {
    for (const categoryId of [null, "absent", "empty"]) {
      expect(
        resolveLogistics(
          { categoryId, storeId: "shop" },
          categories({
            ...root,
            id: "empty",
            weight: null,
            height: null,
            width: null,
            length: null,
          }),
        ).values,
      ).toEqual(DEFAULT_LOGISTICS);
    }
  });
  it.each([null, undefined, 0, -1, NaN, Infinity, "invalid", "", false])(
    "skips invalid field %s independently",
    (value) => {
      expect(
        resolveLogistics(
          { variant: { weight: value }, storeId: "shop", categoryId: "parent" },
          all,
        ).values.weight,
      ).toBe(0.5);
    },
  );
  it("terminates circular references and retains valid encountered values", () => {
    const cyclic = categories({ ...parent, parentId: "leaf" }, leaf);
    expect(
      resolveLogistics({ storeId: "shop", categoryId: "leaf" }, cyclic).values,
    ).toEqual({ weight: 0.5, height: 5, width: 25, length: 40 });
    expect(
      resolveLogistics(
        { storeId: "shop", categoryId: "self" },
        categories({ ...leaf, id: "self", parentId: "self" }),
      ).values.height,
    ).toBe(5);
  });
  it("never follows a foreign category or foreign ancestor", () => {
    expect(
      resolveLogistics({ storeId: "other", categoryId: "leaf" }, all).values,
    ).toEqual(DEFAULT_LOGISTICS);
    expect(
      resolveLogistics(
        { storeId: "shop", categoryId: "leaf" },
        categories({ ...parent, storeId: "other" }, leaf),
      ).values.weight,
    ).toBe(0.3);
  });
  it("requires an explicit owning store for category inheritance", () => {
    expect(resolveLogistics({ categoryId: "leaf" }, all).values).toEqual(
      DEFAULT_LOGISTICS,
    );
  });
  it("uses primary category; otherwise deepest category with deterministic ID tie break", () => {
    expect(
      resolveLogistics(
        { storeId: "shop", categoryId: "root", categoryIds: ["leaf", "parent"] },
        all,
      ).values.width,
    ).toBe(20);
    for (const categoryIds of [
      ["root", "leaf"],
      ["leaf", "root"],
    ])
      expect(resolveLogistics({ storeId: "shop", categoryIds }, all).values.length).toBe(
        40,
      );
    const tied = categories(
      { ...root, id: "a", weight: 0.7 },
      { ...root, id: "b", weight: 0.8 },
    );
    for (const categoryIds of [
      ["a", "b"],
      ["b", "a"],
    ])
      expect(resolveLogistics({ storeId: "shop", categoryIds }, tied).values.weight).toBe(
        0.7,
      );
  });
});
describe("category logistics input", () => {
  it("accepts Brazilian decimals and clears existing fields", () => {
    expect(
      categoryLogisticsSchema.parse({
        weight: "0,345",
        height: "5.5",
        width: "",
        length: "  ",
      }),
    ).toEqual({ weight: 0.345, height: 5.5, width: null, length: null });
    expect(categoryLogisticsSchema.parse({})).toEqual({});
  });
  it.each([
    "0",
    "-1",
    "abc",
    "Infinity",
    "0,0001",
    "0,00000000001",
    "1.000,2",
    true,
    Infinity,
  ])("rejects invalid/non-persistable value %s", (weight) => {
    expect(categoryLogisticsSchema.safeParse({ weight }).success).toBe(false);
  });
});
