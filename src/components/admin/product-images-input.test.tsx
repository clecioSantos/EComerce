import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ProductImagesInput,
  productGallerySubmission,
  type ProductImageDraft,
} from "./product-images-input";

const createUrl = vi.fn();
const revokeUrl = vi.fn();
beforeEach(() => {
  createUrl.mockImplementation((file: File) => `blob:${file.name}`);
  vi.stubGlobal(
    "URL",
    Object.assign(class extends URL {}, {
      createObjectURL: createUrl,
      revokeObjectURL: revokeUrl,
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("product gallery editor", () => {
  it("adds several photos, keeps links through ordering and promotes a main photo after removal", () => {
    let latest: ProductImageDraft[] = [];
    function Editor() {
      const [images, setImages] = useState<ProductImageDraft[]>([]);
      return (
        <ProductImagesInput
          images={images}
          options={[{ id: "blue", label: "Cor: Azul" }]}
          onChange={(next) => {
            latest = next;
            setImages(next);
          }}
        />
      );
    }
    render(<Editor />);
    fireEvent.change(screen.getByLabelText("Fotos do produto (0/12)"), {
      target: {
        files: [
          new File(["front"], "front.png", { type: "image/png" }),
          new File(["back"], "back.png", { type: "image/png" }),
        ],
      },
    });
    expect(latest).toHaveLength(2);
    fireEvent.change(screen.getByRole("combobox", { name: "Característica da foto 1" }), {
      target: { value: "blue" },
    });
    const frontKey = latest[0].key;
    fireEvent.click(screen.getByRole("button", { name: "Tornar principal" }));
    fireEvent.click(screen.getByRole("button", { name: "Mover foto 2 para antes" }));
    const submission = productGallerySubmission(latest);
    expect(submission.images[1]).toMatchObject({
      uploadKey: frontKey,
      attributeValueId: "blue",
      position: 1,
      isPrimary: false,
    });
    expect(submission.data.get(`image:${frontKey}`)).toBeInstanceOf(File);
    expect(submission.images[0].isPrimary).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Remover foto 1" }));
    expect(latest).toHaveLength(1);
    expect(latest[0]).toMatchObject({
      key: frontKey,
      attributeValueId: "blue",
      isPrimary: true,
    });
    expect(revokeUrl).toHaveBeenCalledWith("blob:back.png");
  });
  it("rejects invalid files before creating previews", () => {
    const onChange = vi.fn();
    render(<ProductImagesInput images={[]} options={[]} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Fotos do produto (0/12)"), {
      target: { files: [new File(["<svg/>"], "bad.svg", { type: "image/svg+xml" })] },
    });
    expect(screen.getByRole("alert")).toBeVisible();
    expect(onChange).not.toHaveBeenCalled();
    expect(createUrl).not.toHaveBeenCalled();
  });
});
