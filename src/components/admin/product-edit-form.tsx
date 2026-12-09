"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AttributeOptionInput } from "./attribute-option-input";
import { ProductVariantFields } from "./product-variant-fields";
import { ProductFormSection } from "./product-form-section";
import { ComparePriceHelp } from "./compare-price-help";
import { buildVariantMatrix, variantSignature } from "@/modules/products/variant";
import { generateVariantSku } from "@/modules/products/sku";
import {
  ProductImagesInput,
  productGallerySubmission,
  type ProductImageDraft,
} from "./product-images-input";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { slugify } from "@/lib/slug";
import { parseDecimalInput } from "@/lib/format";
import { submitProduct } from "@/lib/product-save-request";
import { MAX_SKU_LENGTH } from "@/modules/products/sku";
import type { CategoryLike } from "@/modules/categories/tree";
import type {
  AdminProductEditDTO,
  AdminProductEditVariant,
} from "@/modules/products/product.service";

const STATUS_OPTIONS = [
  { value: "DRAFT", label: "Rascunho" },
  { value: "ACTIVE", label: "Ativo" },
  { value: "ARCHIVED", label: "Arquivado" },
];

interface VariantForm {
  id: string;
  sku: string;
  price: string;
  compareAtPrice: string;
  weight: string;
  width: string;
  height: string;
  length: string;
  barcode: string;
  isActive: boolean;
}

function toValue(value: number | null): string {
  return value == null ? "" : String(value);
}

function mapVariant(variant: AdminProductEditVariant): VariantForm {
  return {
    id: variant.id,
    sku: variant.sku,
    price: toValue(variant.price),
    compareAtPrice: toValue(variant.compareAtPrice),
    weight: toValue(variant.weight),
    width: toValue(variant.width),
    height: toValue(variant.height),
    length: toValue(variant.length),
    barcode: variant.barcode ?? "",
    isActive: variant.isActive,
  };
}

export function ProductEditForm({
  product,
  categories,
}: {
  product: AdminProductEditDTO;
  categories: CategoryLike[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [preparingImages, setPreparingImages] = useState(false);
  const [addingOption, setAddingOption] = useState(false);
  const [attributes, setAttributes] = useState(product.productType?.attributes ?? []);
  const [selection, setSelection] = useState<Record<string, string[]>>({});
  const [newVariants, setNewVariants] = useState<
    { attributeValueIds: string[]; sku: string; label: string }[]
  >([]);
  const variantAttributes = attributes.filter((attribute) => attribute.isVariantDefining);
  const descriptiveAttributes = attributes.filter(
    (attribute) =>
      !attribute.isVariantDefining && ["SELECT", "COLOR"].includes(attribute.type),
  );
  const [descriptions, setDescriptions] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (product.assignments ?? [])
        .filter((assignment) => assignment.attributeValueId)
        .map((assignment) => [assignment.attributeId, assignment.attributeValueId!]),
    ),
  );
  const imageOptions = [
    ...new Map([
      ...product.imageAttributeOptions.map((option) => [option.id, option] as const),
      ...variantAttributes.flatMap((attribute) =>
        attribute.values
          .filter((value) =>
            newVariants.some((variant) => variant.attributeValueIds.includes(value.id)),
          )
          .map(
            (value) =>
              [
                value.id,
                { id: value.id, label: `${attribute.name}: ${value.value}` },
              ] as const,
          ),
      ),
    ]).values(),
  ];

  function appendVariants() {
    const missing = variantAttributes.filter(
      (attribute) => attribute.isRequired && !selection[attribute.id]?.length,
    );
    if (missing.length) {
      toast.error(
        `Selecione valores para: ${missing.map((attribute) => attribute.name).join(", ")}`,
      );
      return;
    }
    const choices = variantAttributes
      .filter((attribute) => selection[attribute.id]?.length)
      .map((attribute) => ({
        attributeId: attribute.id,
        valueIds: selection[attribute.id],
      }));
    if (!choices.length) {
      toast.error("Selecione as características da nova variante.");
      return;
    }
    const count = choices.reduce((total, choice) => total * choice.valueIds.length, 1);
    if (count + newVariants.length > 200) {
      toast.error("Adicione até 200 novas combinações por vez.");
      return;
    }
    const existing = new Set([
      ...product.variants.map((variant) =>
        variantSignature(variant.attributeValueIds ?? []),
      ),
      ...newVariants.map((variant) => variantSignature(variant.attributeValueIds)),
    ]);
    const labels = new Map(
      attributes.flatMap((attribute) =>
        attribute.values.map((value) => [value.id, value.value] as const),
      ),
    );
    const additions = buildVariantMatrix(choices)
      .filter((ids) => !existing.has(variantSignature(ids)))
      .map((ids) => ({
        attributeValueIds: ids,
        sku: generateVariantSku(
          form.name,
          ids.map((id) => labels.get(id) ?? ""),
        ),
        label: ids.map((id) => labels.get(id)).join(" / "),
      }));
    if (!additions.length) {
      toast.error("As combinações selecionadas já existem neste produto.");
      return;
    }
    setNewVariants((current) => [...current, ...additions]);
    toast.success(
      `${additions.length} nova(s) variante(s) preparada(s). Salve o produto para confirmar.`,
    );
  }
  const [error, setError] = useState<string | null>(null);
  const [images, setImages] = useState<ProductImageDraft[]>(() =>
    product.images.map((image) => ({
      key: image.id,
      url: image.url,
      alt: image.alt || "",
      attributeValueId: image.attributeValueId,
      variantId: image.variantId,
      isPrimary: image.isPrimary,
    })),
  );
  const [form, setForm] = useState({
    name: product.name,
    status: product.status as string,
    categoryId: product.categoryId ?? "none",
    basePrice: toValue(product.basePrice),
    compareAtPrice: toValue(product.compareAtPrice),
    isFeatured: product.isFeatured,
    conditionalEligible: product.conditionalEligible,
    description: product.description ?? "",
    shortDescription: product.shortDescription ?? "",
  });
  const [variants, setVariants] = useState<VariantForm[]>(
    product.variants.map(mapVariant),
  );

  function update(patch: Partial<typeof form>) {
    setForm((current) => ({ ...current, ...patch }));
  }

  function updateVariant(index: number, patch: Partial<VariantForm>) {
    setVariants((current) =>
      current.map((variant, i) => (i === index ? { ...variant, ...patch } : variant)),
    );
  }

  function handleSubmit() {
    if (preparingImages || pending || addingOption) return;
    setError(null);
    if (form.name.trim().length < 2) {
      setError("Informe o nome do produto.");
      return;
    }

    startTransition(async () => {
      const gallery = productGallerySubmission(images);
      const result = await submitProduct(
        "update",
        {
          id: product.id,
          name: form.name.trim(),
          slug: slugify(form.name),
          description: form.description || null,
          shortDescription: form.shortDescription || null,
          status: form.status,
          categoryId: form.categoryId === "none" ? null : form.categoryId,
          brandId: product.brandId,
          basePrice: Number(form.basePrice) || 0,
          compareAtPrice: parseDecimalInput(form.compareAtPrice),
          isFeatured: form.isFeatured,
          conditionalEligible: form.conditionalEligible,
          images: gallery.images,
          assignments: product.productType
            ? descriptiveAttributes
                .filter((attribute) => descriptions[attribute.id])
                .map((attribute) => ({
                  attributeId: attribute.id,
                  attributeValueId: descriptions[attribute.id],
                }))
            : undefined,
          newVariants: newVariants.map((variant) => ({
            sku: variant.sku,
            attributeValueIds: variant.attributeValueIds,
            isActive: true,
          })),
          variants: variants.map((variant) => ({
            id: variant.id,
            sku: variant.sku.trim(),
            name: null,
            price: parseDecimalInput(variant.price),
            compareAtPrice: parseDecimalInput(variant.compareAtPrice),
            weight: parseDecimalInput(variant.weight),
            width: parseDecimalInput(variant.width),
            height: parseDecimalInput(variant.height),
            length: parseDecimalInput(variant.length),
            barcode: variant.barcode.trim() || null,
            isActive: variant.isActive,
          })),
        },
        gallery.data,
      );

      if (result.ok) {
        toast.success("Produto atualizado.");
        router.push("/admin/produtos");
        router.refresh();
      } else {
        setError(result.error ?? "Erro ao atualizar produto.");
      }
    });
  }

  return (
    <div className="space-y-8">
      <section className="bg-background space-y-4 rounded-lg border p-5">
        <h2 className="text-lg font-semibold">Dados básicos</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="name">Nome</Label>
            <Input
              id="name"
              value={form.name}
              onChange={(event) => update({ name: event.target.value })}
            />
          </div>

          <div className="space-y-2">
            <Label>Status</Label>
            <Select
              value={form.status}
              onValueChange={(value) => {
                if (value) update({ status: value });
              }}
            >
              <SelectTrigger>
                <SelectValue>
                  {(value) =>
                    STATUS_OPTIONS.find((option) => option.value === value)?.label ??
                    "Selecione"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Categoria</Label>
            <Select
              value={form.categoryId}
              onValueChange={(value) => {
                if (value) update({ categoryId: value });
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Sem categoria">
                  {(value) =>
                    value === "none"
                      ? "Sem categoria"
                      : (categories.find((category) => category.id === value)?.name ??
                        "Sem categoria")
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sem categoria</SelectItem>
                {categories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="basePrice">Preço base (R$)</Label>
            <Input
              id="basePrice"
              type="text"
              inputMode="decimal"
              step="0.01"
              value={form.basePrice}
              onChange={(event) => update({ basePrice: event.target.value })}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Label htmlFor="compareAtPrice">Preço comparativo (R$)</Label>
              <ComparePriceHelp />
            </div>
            <Input
              id="compareAtPrice"
              type="text"
              inputMode="decimal"
              step="0.01"
              value={form.compareAtPrice}
              onChange={(event) => update({ compareAtPrice: event.target.value })}
            />
          </div>

          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="description">Descrição</Label>
            <Textarea
              id="description"
              value={form.description}
              onChange={(event) => update({ description: event.target.value })}
            />
          </div>
          <div className="flex items-center gap-2 pt-6">
            <Checkbox
              id="isFeatured"
              checked={form.isFeatured}
              onCheckedChange={(value) => update({ isFeatured: value === true })}
            />
            <Label htmlFor="isFeatured">Produto em destaque</Label>
          </div>
          <div className="flex items-center gap-2 pt-6">
            <Checkbox
              id="conditionalEligible"
              checked={form.conditionalEligible}
              onCheckedChange={(value) => update({ conditionalEligible: value === true })}
            />
            <Label htmlFor="conditionalEligible">Disponível para venda condicional</Label>
          </div>
        </div>
      </section>

      {descriptiveAttributes.length ? (
        <section className="bg-background space-y-4 rounded-lg border p-5">
          <h2 className="text-lg font-semibold">Características descritivas</h2>
          {descriptiveAttributes.map((attribute) => (
            <div key={attribute.id} className="space-y-2">
              <Label htmlFor={`description-option-${attribute.id}`}>
                {attribute.name}
              </Label>
              <Select
                value={descriptions[attribute.id] ?? "none"}
                onValueChange={(value) =>
                  value &&
                  setDescriptions((current) => ({
                    ...current,
                    [attribute.id]: value === "none" ? "" : value,
                  }))
                }
              >
                <SelectTrigger id={`description-option-${attribute.id}`}>
                  <SelectValue>
                    {(value) =>
                      attribute.values.find((option) => option.id === value)?.value ??
                      "Não informar"
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Não informar</SelectItem>
                  {attribute.values.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <AttributeOptionInput
                attribute={attribute}
                disabled={pending || preparingImages || addingOption}
                onPendingChange={setAddingOption}
                onAdded={(option) => {
                  setAttributes((current) =>
                    current.map((item) =>
                      item.id === option.attributeId
                        ? {
                            ...item,
                            values: [
                              ...item.values.filter((value) => value.id !== option.id),
                              option,
                            ],
                          }
                        : item,
                    ),
                  );
                  setDescriptions((current) => ({
                    ...current,
                    [option.attributeId]: option.id,
                  }));
                }}
              />
            </div>
          ))}
        </section>
      ) : null}

      {variantAttributes.length ? (
        <ProductFormSection
          title="Adicionar características e variantes"
          count={newVariants.length}
        >
          <p className="text-muted-foreground text-sm">
            Cadastre uma opção ou selecione as combinações que deseja acrescentar. As
            variantes atuais e seus estoques serão mantidos. Novas variantes começam com
            estoque zero.
          </p>
          {variantAttributes.map((attribute) => (
            <div key={attribute.id} className="space-y-2">
              <Label>
                {attribute.name}
                {attribute.isRequired ? " *" : ""}
              </Label>
              <div className="flex flex-wrap gap-2">
                {attribute.values.map((value) => (
                  <Button
                    key={value.id}
                    type="button"
                    size="sm"
                    disabled={pending || addingOption}
                    variant={
                      selection[attribute.id]?.includes(value.id) ? "default" : "outline"
                    }
                    onClick={() =>
                      setSelection((current) => ({
                        ...current,
                        [attribute.id]: current[attribute.id]?.includes(value.id)
                          ? current[attribute.id].filter((id) => id !== value.id)
                          : [...(current[attribute.id] ?? []), value.id],
                      }))
                    }
                  >
                    {value.value}
                  </Button>
                ))}
              </div>
              <AttributeOptionInput
                attribute={attribute}
                disabled={pending || preparingImages || addingOption}
                onPendingChange={setAddingOption}
                onAdded={(option) => {
                  setAttributes((current) =>
                    current.map((item) =>
                      item.id === option.attributeId
                        ? {
                            ...item,
                            values: [
                              ...item.values.filter((value) => value.id !== option.id),
                              option,
                            ],
                          }
                        : item,
                    ),
                  );
                  setSelection((current) => ({
                    ...current,
                    [option.attributeId]: [
                      ...new Set([...(current[option.attributeId] ?? []), option.id]),
                    ],
                  }));
                }}
              />
            </div>
          ))}
          <Button
            type="button"
            variant="secondary"
            disabled={pending || addingOption}
            onClick={appendVariants}
          >
            Adicionar combinações
          </Button>
          {newVariants.map((variant) => (
            <div
              key={variant.sku}
              className="flex items-center justify-between gap-2 rounded-md border p-3"
            >
              <span>{variant.label} · estoque inicial: 0</span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() =>
                  setNewVariants((current) =>
                    current.filter((item) => item.sku !== variant.sku),
                  )
                }
              >
                Remover combinação {variant.label}
              </Button>
            </div>
          ))}
        </ProductFormSection>
      ) : null}

      <ProductFormSection title="Variantes" count={variants.length}>
        <div>
          <p className="text-muted-foreground text-sm">
            Preços e dados de envio por variante. Deixe o preço vazio para herdar o preço
            base.
          </p>
        </div>

        <div className="space-y-3">
          {variants.map((variant, index) => (
            <ProductVariantFields
              key={variant.id}
              attributes={attributes}
              valueIds={
                product.variants.find((item) => item.id === variant.id)
                  ?.attributeValueIds ?? []
              }
              name={product.variants.find((item) => item.id === variant.id)?.name}
              index={index}
            >
              <div className="grid gap-3 sm:grid-cols-[1fr_120px_120px_auto]">
                <div className="space-y-2">
                  <Label htmlFor={`variant-sku-${index}`} className="text-xs">
                    SKU
                  </Label>
                  <Input
                    id={`variant-sku-${index}`}
                    maxLength={MAX_SKU_LENGTH}
                    value={variant.sku}
                    onChange={(event) =>
                      updateVariant(index, { sku: event.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Preço (R$)</Label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    step="0.01"
                    value={variant.price}
                    onChange={(event) =>
                      updateVariant(index, { price: event.target.value })
                    }
                    placeholder="Herdar base"
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Label htmlFor={`variant-compare-price-${index}`} className="text-xs">
                      Preço comparativo
                    </Label>
                    <ComparePriceHelp />
                  </div>
                  <Input
                    id={`variant-compare-price-${index}`}
                    type="text"
                    inputMode="decimal"
                    step="0.01"
                    value={variant.compareAtPrice}
                    onChange={(event) =>
                      updateVariant(index, { compareAtPrice: event.target.value })
                    }
                  />
                </div>
                <div className="flex items-end gap-2 pb-2">
                  <Checkbox
                    checked={variant.isActive}
                    onCheckedChange={(value) =>
                      updateVariant(index, { isActive: value === true })
                    }
                  />
                  <Label className="text-xs">Ativa</Label>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-muted-foreground text-xs font-medium">
                  Dados para envio
                </p>
                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="space-y-2">
                    <Label className="text-xs">Peso (kg)</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      min="0"
                      step="0.001"
                      value={variant.weight}
                      onChange={(event) =>
                        updateVariant(index, { weight: event.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Largura (cm)</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={variant.width}
                      onChange={(event) =>
                        updateVariant(index, { width: event.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Altura (cm)</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={variant.height}
                      onChange={(event) =>
                        updateVariant(index, { height: event.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Comprimento (cm)</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={variant.length}
                      onChange={(event) =>
                        updateVariant(index, { length: event.target.value })
                      }
                    />
                  </div>
                </div>
              </div>
            </ProductVariantFields>
          ))}
        </div>
      </ProductFormSection>

      <ProductImagesInput
        onPreparingChange={setPreparingImages}
        images={images}
        options={imageOptions}
        disabled={pending}
        onChange={setImages}
      />

      {error ? <p className="text-destructive text-sm">{error}</p> : null}

      <div className="flex justify-end gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => router.push("/admin/produtos")}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          onClick={handleSubmit}
          disabled={pending || preparingImages || addingOption}
        >
          {preparingImages
            ? "Preparando fotos..."
            : pending
              ? "Salvando..."
              : "Salvar alterações"}
        </Button>
      </div>
    </div>
  );
}
