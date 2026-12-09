import { it, expect } from "vitest";
import { getAncestors, getDescendantIds } from "@/modules/categories/tree";
it("terminates category ancestry and descendant traversal on corrupt cycles", () => {
  const rows = [
    { id: "a", parentId: "b", name: "A", slug: "a", position: 0 },
    { id: "b", parentId: "a", name: "B", slug: "b", position: 0 },
    { id: "c", parentId: "c", name: "C", slug: "c", position: 0 },
  ];
  expect(getAncestors(rows, "a").map((row) => row.id)).toEqual(["b"]);
  expect(getDescendantIds(rows, "a")).toEqual(["b"]);
  expect(getAncestors(rows, "c")).toEqual([]);
  expect(getDescendantIds(rows, "c")).toEqual([]);
});
