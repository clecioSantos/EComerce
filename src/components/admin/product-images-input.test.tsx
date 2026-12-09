import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  vi.restoreAllMocks();
});

describe("product gallery editor", () => {
  it("adds several photos, keeps links through ordering and promotes a main photo after removal", async () => {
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
    expect(
      screen.getByRole("heading", { name: /^Fotos do produto/ }).closest("details"),
    ).not.toHaveAttribute("open");
    expect(screen.getByLabelText("Fotos do produto (0/12)")).toBeVisible();
    fireEvent.change(screen.getByLabelText("Fotos do produto (0/12)"), {
      target: {
        files: [
          new File(["front"], "front.png", { type: "image/png" }),
          new File(["back"], "back.png", { type: "image/png" }),
        ],
      },
    });
    await waitFor(() => expect(latest).toHaveLength(2));
    fireEvent.click(screen.getByRole("heading", { name: /^Fotos do produto/ }));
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
  it("reads the file before clearing the picker and submits an independent copy", async () => {
    const selected = new File(["photo bytes"], "photo.jpg", {
      type: "image/jpeg",
      lastModified: 123,
    });
    const onChange = vi.fn();
    const onPreparingChange = vi.fn();
    render(
      <ProductImagesInput
        images={[]}
        options={[]}
        onChange={onChange}
        onPreparingChange={onPreparingChange}
      />,
    );
    const input = screen.getByLabelText("Fotos do produto (0/12)") as HTMLInputElement;
    let inputValue = "C:\\fakepath\\photo.jpg";
    Object.defineProperty(input, "value", {
      configurable: true,
      get: () => inputValue,
      set: (value) => {
        inputValue = value;
      },
    });
    const readers: FileReader[] = [];
    const reading = vi
      .spyOn(FileReader.prototype, "readAsArrayBuffer")
      .mockImplementation(function (this: FileReader, file) {
        expect(file).toBe(selected);
        expect(input.value).toBe("C:\\fakepath\\photo.jpg");
        readers.push(this);
      });
    fireEvent.change(input, { target: { files: [selected] } });
    expect(input).toBeDisabled();
    expect(input.value).not.toBe("");
    expect(onPreparingChange).toHaveBeenLastCalledWith(true);
    expect(onChange).not.toHaveBeenCalled();
    await act(async () => {
      const bytes = new ArrayBuffer(11);
      new Uint8Array(bytes).set([..."photo bytes"].map((char) => char.charCodeAt(0)));
      Object.defineProperty(readers[0], "result", { value: bytes });
      readers[0].dispatchEvent(new ProgressEvent("load"));
    });
    await waitFor(() => expect(onChange).toHaveBeenCalledOnce());
    const images = onChange.mock.calls[0][0] as ProductImageDraft[];
    const copy = images[0].file!;
    expect(copy).not.toBe(selected);
    expect(copy).toMatchObject({
      name: "photo.jpg",
      type: "image/jpeg",
      size: 11,
      lastModified: 123,
    });
    expect(createUrl).toHaveBeenCalledWith(copy);
    expect(input.value).toBe("");
    expect(onPreparingChange).toHaveBeenLastCalledWith(false);
    reading.mockRestore();
    // Read the submitted copy after the picker has already been reset.
    const submitted = productGallerySubmission(images).data.get(
      `image:${images[0].key}`,
    ) as File;
    const content = await new Promise<ArrayBuffer>((resolve, reject) => {
      const check = new FileReader();
      check.onload = () => resolve(check.result as ArrayBuffer);
      check.onerror = reject;
      check.readAsArrayBuffer(submitted);
    });
    expect(new TextDecoder().decode(content)).toBe("photo bytes");
  });
  it("shows an actionable error when a mobile provider cannot read a photo", async () => {
    const onChange = vi.fn();
    const onPreparingChange = vi.fn();
    vi.spyOn(FileReader.prototype, "readAsArrayBuffer").mockImplementation(function (
      this: FileReader,
    ) {
      this.dispatchEvent(new ProgressEvent("error"));
    });
    render(
      <ProductImagesInput
        images={[]}
        options={[]}
        onChange={onChange}
        onPreparingChange={onPreparingChange}
      />,
    );
    fireEvent.change(screen.getByLabelText("Fotos do produto (0/12)"), {
      target: { files: [new File(["photo"], "photo.jpg", { type: "image/jpeg" })] },
    });
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Não foi possível ler uma das fotos",
      ),
    );
    expect(onChange).not.toHaveBeenCalled();
    expect(createUrl).not.toHaveBeenCalled();
    expect(onPreparingChange).toHaveBeenLastCalledWith(false);
    expect(screen.getByLabelText("Fotos do produto (0/12)")).toBeEnabled();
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
