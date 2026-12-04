import { describe, expect, it } from "vitest";
import { galleryImageIndex } from "@/modules/products/gallery";

const images = [
  { url: "/general.webp", isPrimary: true },
  { url: "/red-front.webp", attributeValueId: "red" },
  { url: "/red-back.webp", attributeValueId: "red" },
  { url: "/blue.webp", attributeValueId: "blue" },
  { url: "/variant.webp", variantId: "exact" },
];
describe("gallery selection", () => {
  it("selects the first photo linked to the newly chosen color", () => {
    expect(galleryImageIndex(images, ["blue", "M"], "blue-m", "blue")).toBe(3);
    expect(galleryImageIndex(images, ["red", "M"], "red-m", "red")).toBe(1);
  });
  it("keeps the selected color when changing an unlinked size", () => {
    expect(galleryImageIndex(images, ["blue", "L"], "blue-l", "L")).toBe(3);
  });
  it("supports legacy photos linked to a specific variant", () => {
    expect(galleryImageIndex(images, ["green", "M"], "exact")).toBe(4);
  });
  it("falls back to the main photo when no link matches", () => {
    expect(galleryImageIndex(images, ["green", "M"], "green-m", "green")).toBe(0);
  });
  it("handles empty galleries", () => {
    expect(galleryImageIndex([], [], undefined)).toBe(0);
  });
});
