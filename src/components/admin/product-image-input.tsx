"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ProductImageInput({
  currentUrl,
  file,
  onChange,
  disabled,
}: {
  currentUrl: string;
  file: File | null;
  onChange: (file: File | null, remove?: boolean) => void;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);
  const source = preview && preview.file === file ? preview.url : currentUrl;

  return (
    <div className="space-y-3">
      <Label htmlFor="product-image">Imagem principal</Label>
      {source ? (
        <Image
          src={source}
          alt="Prévia da imagem do produto"
          width={160}
          height={160}
          unoptimized
          className="bg-muted h-40 w-40 rounded-md border object-contain"
        />
      ) : null}
      <Input
        ref={input}
        id="product-image"
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        disabled={disabled}
        onChange={(event) => {
          const selected = event.target.files?.[0];
          if (!selected) return;
          if (
            selected.size > 5 * 1024 * 1024 ||
            !["image/jpeg", "image/png", "image/webp", "image/avif"].includes(
              selected.type,
            )
          ) {
            setError("Selecione uma imagem JPG, PNG, WebP ou AVIF de até 5 MB.");
            event.target.value = "";
            return;
          }
          setError("");
          setPreview({ file: selected, url: URL.createObjectURL(selected) });
          onChange(selected);
        }}
      />
      <p className="text-muted-foreground text-xs">
        JPG, PNG, WebP ou AVIF, até 5 MB e 16 megapixels. A foto será enviada ao salvar o
        produto.
      </p>
      {source ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => {
            onChange(null, true);
            setPreview(null);
            setError("");
            if (input.current) input.current.value = "";
          }}
        >
          Remover imagem
        </Button>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
