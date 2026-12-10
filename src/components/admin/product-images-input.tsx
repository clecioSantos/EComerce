"use client";

import Image from "next/image";
import { Trash2 } from "lucide-react";
import { ProductFormSection } from "./product-form-section";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_PRODUCT_GALLERY_BYTES, MAX_PRODUCT_IMAGES } from "@/lib/product-image-path";
import { PRODUCT_PHOTO_READ_ERROR, snapshotProductPhoto } from "@/lib/product-photo-file";
import type { ProductImageInput } from "@/modules/products/schemas";

export interface ProductImageDraft {
  key: string;
  url: string;
  file?: File;
  preview?: string;
  alt: string;
  attributeValueId: string | null;
  variantId?: string | null;
  isPrimary: boolean;
}

export function productGallerySubmission(images: ProductImageDraft[]) {
  const data = new FormData();
  const manifest: ProductImageInput[] = images.map((image, position) => {
    if (image.file) data.set(`image:${image.key}`, image.file);
    return {
      url: image.file ? "" : image.url,
      uploadKey: image.file ? image.key : undefined,
      alt: image.alt,
      attributeValueId: image.attributeValueId,
      variantId: image.variantId,
      position,
      isPrimary: image.isPrimary,
      variantSku: null,
    };
  });
  return { data, images: manifest };
}

function Photo({
  image,
  index,
  isLast,
  options,
  disabled,
  onUpdate,
  onMove,
  onRemove,
}: {
  image: ProductImageDraft;
  index: number;
  isLast: boolean;
  options: { id: string; label: string }[];
  disabled?: boolean;
  onUpdate: (patch: Partial<ProductImageDraft>) => void;
  onMove: (direction: number) => void;
  onRemove: () => void;
}) {
  useEffect(
    () => () => {
      if (image.preview) URL.revokeObjectURL(image.preview);
    },
    [image.preview],
  );
  return (
    <li className="grid min-w-0 grid-cols-[80px_minmax(0,1fr)] gap-3 rounded-md border p-3">
      <div className="bg-muted relative aspect-[4/5] w-20 overflow-hidden rounded-md">
        <Image
          src={image.preview || image.url}
          alt={image.alt || `Foto ${index + 1}`}
          fill
          sizes="80px"
          unoptimized
          className="object-contain"
        />
      </div>
      <div className="min-w-0 space-y-2">
        <Label className="text-xs" htmlFor={`photo-link-${image.key}`}>
          Característica da foto {index + 1}
        </Label>
        <select
          id={`photo-link-${image.key}`}
          className="bg-background h-9 w-full min-w-0 rounded-md border px-2 text-xs"
          disabled={disabled}
          value={image.attributeValueId || ""}
          onChange={(event) =>
            onUpdate({ attributeValueId: event.target.value || null, variantId: null })
          }
        >
          <option value="">Sem vínculo (foto geral)</option>
          {image.attributeValueId &&
          !options.some((option) => option.id === image.attributeValueId) ? (
            <option value={image.attributeValueId}>
              Característica indisponível — escolha outra
            </option>
          ) : null}
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
        <Label className="text-xs" htmlFor={`photo-alt-${image.key}`}>
          Descrição da foto {index + 1}
        </Label>
        <Input
          className="h-9 min-w-0 text-xs"
          id={`photo-alt-${image.key}`}
          maxLength={160}
          value={image.alt}
          disabled={disabled}
          placeholder="Ex.: Blusa azul, vista de frente"
          onChange={(event) => onUpdate({ alt: event.target.value })}
        />
      </div>
      <div className="col-span-2 flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant={image.isPrimary ? "secondary" : "outline"}
          aria-pressed={image.isPrimary}
          disabled={disabled}
          onClick={() => onUpdate({ isPrimary: true })}
        >
          {image.isPrimary ? "Principal" : "Tornar principal"}
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label={`Mover foto ${index + 1} para antes`}
          disabled={disabled || index === 0}
          onClick={() => onMove(-1)}
        >
          ←
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label={`Mover foto ${index + 1} para depois`}
          disabled={disabled || isLast}
          onClick={() => onMove(1)}
        >
          →
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label={`Remover foto ${index + 1}`}
          title={`Remover foto ${index + 1}`}
          disabled={disabled}
          onClick={onRemove}
        >
          <Trash2 aria-hidden="true" className="size-4" />
        </Button>
      </div>
    </li>
  );
}

export function ProductImagesInput({
  images,
  options,
  disabled,
  onChange,
  onPreparingChange,
}: {
  images: ProductImageDraft[];
  options: { id: string; label: string }[];
  disabled?: boolean;
  onChange: (images: ProductImageDraft[]) => void;
  onPreparingChange?: (preparing: boolean) => void;
}) {
  const [error, setError] = useState("");
  const [preparing, setPreparing] = useState(false);
  function update(index: number, patch: Partial<ProductImageDraft>) {
    onChange(
      images.map((image, i) =>
        i === index
          ? { ...image, ...patch }
          : patch.isPrimary
            ? { ...image, isPrimary: false }
            : image,
      ),
    );
  }
  return (
    <section aria-label="Fotos do produto" className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="product-photos">
          Adicionar imagens ({images.length}/{MAX_PRODUCT_IMAGES})
        </Label>
        <Input
          id="product-photos"
          aria-label={`Fotos do produto (${images.length}/${MAX_PRODUCT_IMAGES})`}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/avif"
          disabled={disabled || preparing || images.length >= MAX_PRODUCT_IMAGES}
          onChange={async (event) => {
            const input = event.currentTarget;
            const files = Array.from(input.files ?? []);
            if (!files.length) return;
            if (files.length + images.length > MAX_PRODUCT_IMAGES) {
              input.value = "";
              setError(`Use até ${MAX_PRODUCT_IMAGES} fotos por produto.`);
              return;
            }
            if (
              files.some(
                (file) =>
                  !file.size ||
                  file.size > 5 * 1024 * 1024 ||
                  !["image/jpeg", "image/png", "image/webp", "image/avif"].includes(
                    file.type,
                  ),
              )
            ) {
              input.value = "";
              setError("Use JPG, PNG, WebP ou AVIF, até 5 MB por foto.");
              return;
            }
            const total = [
              ...files,
              ...images.flatMap((image) => (image.file ? [image.file] : [])),
            ].reduce((sum, file) => sum + file.size, 0);
            if (total > MAX_PRODUCT_GALLERY_BYTES) {
              input.value = "";
              setError("Envie até 20 MB de novas fotos por vez.");
              return;
            }
            setError("");
            setPreparing(true);
            onPreparingChange?.(true);
            try {
              const copies = await Promise.all(files.map(snapshotProductPhoto));
              onChange([
                ...images,
                ...copies.map((file, index) => ({
                  key: crypto.randomUUID(),
                  url: "",
                  file,
                  preview: URL.createObjectURL(file),
                  alt: "",
                  attributeValueId: null,
                  isPrimary: images.length === 0 && index === 0,
                })),
              ]);
            } catch {
              setError(PRODUCT_PHOTO_READ_ERROR);
            } finally {
              // Reset only once reading has finished: mobile providers may
              // revoke access to the original file when the picker is cleared.
              input.value = "";
              setPreparing(false);
              onPreparingChange?.(false);
            }
          }}
        />
        <p className="text-muted-foreground text-sm">
          Até 12 fotos, 5 MB e 16 megapixels por foto; até 20 MB por envio. As fotos são
          enviadas ao salvar.
        </p>
        {preparing ? (
          <p role="status" className="text-sm">
            Preparando fotos para envio…
          </p>
        ) : null}
      </div>
      <ProductFormSection title="Fotos do produto" count={images.length}>
        <p className="text-muted-foreground text-sm">
          Vincule uma foto a uma opção, como “Cor: Azul”. Ao selecionar essa opção na
          loja, a primeira foto vinculada será exibida. Todas continuam no carrossel.
        </p>
        <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {images.map((image, index) => (
            <Photo
              key={image.key}
              image={image}
              index={index}
              isLast={index === images.length - 1}
              options={options}
              disabled={disabled || preparing}
              onUpdate={(patch) => update(index, patch)}
              onMove={(direction) => {
                const target = index + direction;
                if (target < 0 || target >= images.length) return;
                const reordered = [...images];
                [reordered[index], reordered[target]] = [
                  reordered[target],
                  reordered[index],
                ];
                onChange(reordered);
              }}
              onRemove={() => {
                const remaining = images.filter((_, i) => i !== index);
                if (image.isPrimary && remaining[0])
                  remaining[0] = { ...remaining[0], isPrimary: true };
                onChange(remaining);
              }}
            />
          ))}
        </ol>
      </ProductFormSection>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </section>
  );
}
