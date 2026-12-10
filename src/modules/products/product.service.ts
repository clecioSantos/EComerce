import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { ProductStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { slugify } from "@/lib/slug";
import { safelyDeleteUnusedProductImages } from "./product-image.service";
import {
  mapProductType,
  productTypeInclude,
} from "@/modules/catalog/product-type.service";

import type {
  CreateProductInput,
  ProductImageInput,
  ProductVariantInput,
  UpdateProductInput,
  VariantLogisticsInput,
} from "./schemas";
import { variantSignature } from "./variant";
import type {
  ProductAssignmentDTO,
  ProductDetailDTO,
  ProductImageDTO,
  ProductSummaryDTO,
  VariantAttributeDTO,
  VariantDTO,
  ProductTypeDTO,
} from "./types";

export const productDetailInclude = {
  productType: { include: { attributes: { include: { values: true } } } },
  category: true,
  brand: true,
  images: { orderBy: { position: "asc" } },
  assignments: {
    include: { attribute: true, attributeValue: true },
  },
  variants: {
    orderBy: { position: "asc" },
    include: {
      inventory: true,
      images: { orderBy: { position: "asc" } },
      attributes: {
        include: { attribute: true, attributeValue: true },
      },
    },
  },
} satisfies Prisma.ProductInclude;

export type ProductWithDetail = Prisma.ProductGetPayload<{
  include: typeof productDetailInclude;
}>;

export const productSummaryInclude = {
  category: true,
  productType: true,
  images: { orderBy: { position: "asc" } },
  variants: { include: { inventory: true } },
} satisfies Prisma.ProductInclude;

export type ProductWithSummary = Prisma.ProductGetPayload<{
  include: typeof productSummaryInclude;
}>;

function toNumber(value: Prisma.Decimal | number | null | undefined): number {
  return value == null ? 0 : Number(value);
}

function primaryImage(
  images: { url: string; isPrimary: boolean; position: number }[],
): string | null {
  if (images.length === 0) return null;
  const primary = images.find((image) => image.isPrimary);
  return (primary ?? images[0]).url;
}

function hasStock(
  variants: {
    inventory: {
      quantityOnHand: number;
      quantityReserved: number;
      quantityQuarantined?: number;
      allowBackorder: boolean;
    } | null;
  }[],
): boolean {
  return variants.some((variant) => {
    if (!variant.inventory) return false;
    if (variant.inventory.allowBackorder) return true;
    return (
      variant.inventory.quantityOnHand -
        variant.inventory.quantityReserved -
        (variant.inventory.quantityQuarantined ?? 0) >
      0
    );
  });
}

export function mapProductSummary(product: ProductWithSummary): ProductSummaryDTO {
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    shortDescription: product.shortDescription,
    status: product.status,
    basePrice: toNumber(product.basePrice),
    compareAtPrice:
      product.compareAtPrice == null ? null : toNumber(product.compareAtPrice),
    currency: product.currency,
    isFeatured: product.isFeatured,
    image: primaryImage(product.images),
    categoryName: product.category?.name ?? null,
    categorySlug: product.category?.slug ?? null,
    productTypeSlug: product.productType.slug,
    inStock: hasStock(product.variants),
    createdAt: product.createdAt.toISOString(),
  };
}

export function mapProductDetail(product: ProductWithDetail): ProductDetailDTO {
  const images: ProductImageDTO[] = product.images.map((image) => ({
    id: image.id,
    url: image.url,
    alt: image.alt,
    position: image.position,
    isPrimary: image.isPrimary,
    variantId: image.variantId,
    attributeValueId: image.attributeValueId,
  }));

  const variants: VariantDTO[] = product.variants.map((variant) => {
    const attributes: VariantAttributeDTO[] = variant.attributes.map((link) => ({
      attributeId: link.attributeId,
      attributeName: link.attribute.name,
      attributeSlug: link.attribute.slug,
      attributeType: link.attribute.type,
      valueId: link.attributeValueId,
      value: link.attributeValue.value,
      valueSlug: link.attributeValue.slug,
    }));

    return {
      id: variant.id,
      productId: variant.productId,
      sku: variant.sku,
      name: variant.name,
      price:
        variant.price == null ? toNumber(product.basePrice) : toNumber(variant.price),
      compareAtPrice:
        variant.compareAtPrice == null ? null : toNumber(variant.compareAtPrice),
      weight: variant.weight == null ? null : toNumber(variant.weight),
      width: variant.width == null ? null : toNumber(variant.width),
      height: variant.height == null ? null : toNumber(variant.height),
      length: variant.length == null ? null : toNumber(variant.length),
      isActive: variant.isActive,
      position: variant.position,
      attributes,
      inventory: variant.inventory
        ? {
            id: variant.inventory.id,
            quantityOnHand: variant.inventory.quantityOnHand,
            quantityReserved: variant.inventory.quantityReserved,
            available:
              variant.inventory.quantityOnHand -
              variant.inventory.quantityReserved -
              (variant.inventory.quantityQuarantined ?? 0),
            reorderLevel: variant.inventory.reorderLevel,
            allowBackorder: variant.inventory.allowBackorder,
          }
        : null,
      image:
        primaryImage(variant.images) ??
        primaryImage(
          product.images.filter(
            (image) =>
              image.attributeValueId &&
              variant.attributes.some(
                (attribute) => attribute.attributeValueId === image.attributeValueId,
              ),
          ),
        ),
    };
  });

  const assignments: ProductAssignmentDTO[] = product.assignments.map((assignment) => ({
    attributeId: assignment.attributeId,
    attributeName: assignment.attribute.name,
    attributeSlug: assignment.attribute.slug,
    attributeType: assignment.attribute.type,
    valueId: assignment.attributeValueId,
    value: assignment.attributeValue?.value ?? null,
    raw: assignment.value,
  }));

  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    shortDescription: product.shortDescription,
    description: product.description,
    conditionalEligible: product.conditionalEligible,
    status: product.status,
    basePrice: toNumber(product.basePrice),
    compareAtPrice:
      product.compareAtPrice == null ? null : toNumber(product.compareAtPrice),
    currency: product.currency,
    isFeatured: product.isFeatured,
    image: primaryImage(product.images),
    categoryName: product.category?.name ?? null,
    categorySlug: product.category?.slug ?? null,
    productTypeSlug: product.productType.slug,
    inStock: hasStock(product.variants),
    createdAt: product.createdAt.toISOString(),
    productType: {
      id: product.productType.id,
      name: product.productType.name,
      slug: product.productType.slug,
    },
    category: product.category
      ? {
          id: product.category.id,
          name: product.category.name,
          slug: product.category.slug,
        }
      : null,
    brand: product.brand
      ? { id: product.brand.id, name: product.brand.name, slug: product.brand.slug }
      : null,
    images,
    variants,
    assignments,
    metadata: (product.metadata as Record<string, unknown> | null) ?? null,
  };
}

async function resolveProductSlug(
  name: string,
  desired?: string | null,
  excludeId?: string,
): Promise<string> {
  const base = slugify(desired && desired.length > 0 ? desired : name);
  let candidate = base;
  let counter = 1;
  for (;;) {
    const existing = await prisma.product.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!existing || existing.id === excludeId) return candidate;
    counter += 1;
    candidate = `${base}-${counter}`;
  }
}

async function resolveVariantAttributes(
  productTypeId: string,
  variants: ProductVariantInput[],
) {
  const valueIds = [...new Set(variants.flatMap((variant) => variant.attributeValueIds))];
  if (valueIds.length === 0) return new Map<string, string>();

  const values = await prisma.productAttributeValue.findMany({
    where: { id: { in: valueIds } },
    include: { attribute: { select: { id: true, productTypeId: true } } },
  });

  if (values.length !== valueIds.length) {
    throw new Error("Um ou mais valores de atributo de variante não existem.");
  }

  const valueToAttribute = new Map<string, string>();
  for (const value of values) {
    if (value.attribute.productTypeId !== productTypeId) {
      throw new Error(
        `Valor de atributo "${value.value}" não pertence ao tipo de produto informado.`,
      );
    }
    valueToAttribute.set(value.id, value.attributeId);
  }
  return valueToAttribute;
}

function validateImageLinks(
  images: ProductImageInput[],
  valueIds: Set<string>,
  variantIds: Set<string>,
) {
  for (const image of images) {
    if (!image.url || image.uploadKey)
      throw new Error("Envie os arquivos antes de salvar as fotos.");
    if (image.attributeValueId && !valueIds.has(image.attributeValueId)) {
      throw new Error(
        "A característica vinculada à foto não pertence às variantes deste produto.",
      );
    }
    if (image.variantId && !variantIds.has(image.variantId)) {
      throw new Error("A variante vinculada à foto não pertence a este produto.");
    }
  }
}

export async function createProduct(input: CreateProductInput) {
  const slug = await resolveProductSlug(input.name, input.slug);
  const valueToAttribute = await resolveVariantAttributes(
    input.productTypeId,
    input.variants,
  );

  // Proteção de integridade: a assinatura deve ser única por produto.
  const signatures = input.variants.map((variant) =>
    variantSignature(variant.attributeValueIds),
  );
  if (new Set(signatures).size !== signatures.length) {
    throw new Error(
      "Existem variantes com a mesma combinação de atributos neste produto.",
    );
  }

  validateImageLinks(
    input.images,
    new Set(input.variants.flatMap((variant) => variant.attributeValueIds)),
    new Set(),
  );

  return prisma.product.create({
    data: {
      name: input.name,
      slug,
      description: input.description ?? null,
      shortDescription: input.shortDescription ?? null,
      status: input.status,
      productTypeId: input.productTypeId,
      categoryId: input.categoryId ?? null,
      brandId: input.brandId ?? null,
      basePrice: input.basePrice,
      compareAtPrice: input.compareAtPrice ?? null,
      currency: input.currency,
      isFeatured: input.isFeatured,
      conditionalEligible: input.conditionalEligible,
      metadata: (input.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
      images: {
        create: input.images.map((image) => ({
          url: image.url,
          alt: image.alt ?? null,
          position: image.position,
          isPrimary: image.isPrimary,
          attributeValueId: image.attributeValueId ?? null,
        })),
      },
      assignments: {
        create: input.assignments.map((assignment) => ({
          attributeId: assignment.attributeId,
          attributeValueId: assignment.attributeValueId ?? null,
          value: (assignment.value ?? undefined) as Prisma.InputJsonValue | undefined,
        })),
      },
      variants: {
        create: input.variants.map((variant, index) => ({
          sku: variant.sku,
          signature: variantSignature(variant.attributeValueIds),
          name: variant.name ?? null,
          price: variant.price ?? null,
          compareAtPrice: variant.compareAtPrice ?? null,
          weight: variant.weight ?? null,
          width: variant.width ?? null,
          height: variant.height ?? null,
          length: variant.length ?? null,
          barcode: variant.barcode ?? null,
          position: variant.position ?? index,
          isActive: variant.isActive,
          attributes: {
            create: variant.attributeValueIds.map((valueId) => {
              const attributeId = valueToAttribute.get(valueId);
              if (!attributeId) {
                throw new Error(`Valor de atributo inválido: ${valueId}`);
              }
              return { attributeId, attributeValueId: valueId };
            }),
          },
          inventory: {
            create: {
              quantityOnHand: variant.inventory?.quantityOnHand ?? 0,
              reorderLevel: variant.inventory?.reorderLevel ?? 0,
              allowBackorder: variant.inventory?.allowBackorder ?? false,
            },
          },
        })),
      },
    },
    include: productDetailInclude,
  });
}

export interface AdminProductEditVariant {
  attributeValueIds?: string[];
  id: string;
  sku: string;
  name: string | null;
  price: number | null;
  compareAtPrice: number | null;
  weight: number | null;
  width: number | null;
  height: number | null;
  length: number | null;
  barcode: string | null;
  isActive: boolean;
}

export interface AdminProductEditDTO {
  productType?: ProductTypeDTO;
  assignments?: { attributeId: string; attributeValueId: string | null }[];
  id: string;
  name: string;
  slug: string;
  description: string | null;
  shortDescription: string | null;
  status: ProductStatus;
  categoryId: string | null;
  brandId: string | null;
  basePrice: number;
  compareAtPrice: number | null;
  isFeatured: boolean;
  conditionalEligible: boolean;
  primaryImageUrl: string | null;
  images: ProductImageDTO[];
  imageAttributeOptions: { id: string; label: string }[];
  variants: AdminProductEditVariant[];
}

/** Dados brutos do produto para o formulário de edição do admin. */
export async function getProductForEdit(id: string): Promise<AdminProductEditDTO | null> {
  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      productType: { include: productTypeInclude },
      assignments: true,
      images: { orderBy: { position: "asc" } },
      variants: {
        orderBy: { position: "asc" },
        include: { attributes: { include: { attribute: true, attributeValue: true } } },
      },
    },
  });
  if (!product) return null;

  const primary =
    product.images.find((image) => image.isPrimary) ?? product.images[0] ?? null;

  return {
    productType: mapProductType(product.productType),
    assignments: product.assignments.map((assignment) => ({
      attributeId: assignment.attributeId,
      attributeValueId: assignment.attributeValueId,
    })),
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    shortDescription: product.shortDescription,
    status: product.status,
    categoryId: product.categoryId,
    brandId: product.brandId,
    basePrice: toNumber(product.basePrice),
    compareAtPrice:
      product.compareAtPrice == null ? null : toNumber(product.compareAtPrice),
    isFeatured: product.isFeatured,
    conditionalEligible: product.conditionalEligible,
    primaryImageUrl: primary?.url ?? null,
    images: product.images.map((image) => ({
      id: image.id,
      url: image.url,
      alt: image.alt,
      position: image.position,
      isPrimary: image.isPrimary,
      variantId: image.variantId,
      attributeValueId: image.attributeValueId,
    })),
    imageAttributeOptions: [
      ...new Map(
        product.variants.flatMap((variant) =>
          variant.attributes.map(
            (link) =>
              [
                link.attributeValueId,
                {
                  id: link.attributeValueId,
                  label: `${link.attribute.name}: ${link.attributeValue.value}`,
                },
              ] as const,
          ),
        ),
      ).values(),
    ],
    variants: product.variants.map((variant) => ({
      attributeValueIds: variant.attributes.map((link) => link.attributeValueId),
      id: variant.id,
      sku: variant.sku,
      name: variant.name,
      price: variant.price == null ? null : toNumber(variant.price),
      compareAtPrice:
        variant.compareAtPrice == null ? null : toNumber(variant.compareAtPrice),
      weight: variant.weight == null ? null : toNumber(variant.weight),
      width: variant.width == null ? null : toNumber(variant.width),
      height: variant.height == null ? null : toNumber(variant.height),
      length: variant.length == null ? null : toNumber(variant.length),
      barcode: variant.barcode,
      isActive: variant.isActive,
    })),
  };
}

/**
 * Atualiza os dados básicos do produto e de suas variantes (preços, dados de
 * envio, SKU, status) e, opcionalmente, a galeria de fotos. Não altera a
 * composição das variantes existentes; novas combinações são acrescentadas com estoque zero.
 */
export async function updateProduct(input: UpdateProductInput) {
  const slug = await resolveProductSlug(input.name, input.slug, input.id);
  const primaryImageUrl =
    input.primaryImageUrl && input.primaryImageUrl.length > 0
      ? input.primaryImageUrl
      : null;

  const { product, removedImages } = await prisma.$transaction(async (tx) => {
    if (input.assignments !== undefined) {
      const current = await tx.product.findUniqueOrThrow({
        where: { id: input.id },
        select: { productTypeId: true },
      });
      const attributes = await tx.productAttribute.findMany({
        where: { productTypeId: current.productTypeId, isVariantDefining: false },
        include: { values: true },
      });
      if (
        new Set(input.assignments.map((assignment) => assignment.attributeId)).size !==
          input.assignments.length ||
        input.assignments.some(
          (assignment) =>
            !attributes.some(
              (attribute) =>
                attribute.id === assignment.attributeId &&
                ["SELECT", "COLOR"].includes(attribute.type) &&
                attribute.values.some(
                  (value) => value.id === assignment.attributeValueId,
                ),
            ),
        )
      )
        throw new Error(
          "Uma característica descritiva não pertence ao tipo deste produto.",
        );
      // Only the select fields sent by this form are replaced; raw/text assignments remain intact.
      const optionAttributes = attributes
        .filter((attribute) => ["SELECT", "COLOR"].includes(attribute.type))
        .map((attribute) => attribute.id);
      await tx.productAttributeAssignment.deleteMany({
        where: { productId: input.id, attributeId: { in: optionAttributes } },
      });
      for (const assignment of input.assignments)
        await tx.productAttributeAssignment.create({
          data: {
            productId: input.id,
            attributeId: assignment.attributeId,
            attributeValueId: assignment.attributeValueId,
          },
        });
    }
    if (input.newVariants?.length) {
      const current = await tx.product.findUniqueOrThrow({
        where: { id: input.id },
        select: { productTypeId: true },
      });
      const attributes = await tx.productAttribute.findMany({
        where: { productTypeId: current.productTypeId, isVariantDefining: true },
        include: { values: true },
      });
      const valueToAttribute = new Map(
        attributes.flatMap((attribute) =>
          attribute.values.map((value) => [value.id, attribute.id] as const),
        ),
      );
      const existing = await tx.productVariant.findMany({
        where: { productId: input.id },
        select: { signature: true, position: true },
      });
      const signatures = new Set(existing.map((variant) => variant.signature));
      const lastPosition = Math.max(-1, ...existing.map((variant) => variant.position));
      for (const [index, variant] of input.newVariants.entries()) {
        const selected = variant.attributeValueIds.map((id) => valueToAttribute.get(id));
        if (
          selected.some((id) => !id) ||
          new Set(selected).size !== selected.length ||
          attributes.some(
            (attribute) => attribute.isRequired && !selected.includes(attribute.id),
          )
        )
          throw new Error(
            "Selecione uma opção válida para cada característica obrigatória da nova variante.",
          );
        const signature = variantSignature(variant.attributeValueIds);
        if (signatures.has(signature))
          throw new Error("Esta combinação de características já existe no produto.");
        signatures.add(signature);
        await tx.productVariant.create({
          data: {
            productId: input.id,
            sku: variant.sku,
            signature,
            name: variant.name ?? null,
            price: variant.price ?? null,
            compareAtPrice: variant.compareAtPrice ?? null,
            weight: variant.weight ?? null,
            width: variant.width ?? null,
            height: variant.height ?? null,
            length: variant.length ?? null,
            barcode: variant.barcode ?? null,
            isActive: variant.isActive,
            position: lastPosition + index + 1,
            attributes: {
              create: variant.attributeValueIds.map((id) => ({
                attributeId: valueToAttribute.get(id)!,
                attributeValueId: id,
              })),
            },
            inventory: {
              create: { quantityOnHand: 0, reorderLevel: 0, allowBackorder: false },
            },
          },
        });
      }
    }
    const replacesImages =
      input.images !== undefined || input.primaryImageUrl !== undefined;
    const imageWhere =
      input.images !== undefined
        ? { productId: input.id }
        : { productId: input.id, variantId: null };
    const removedImages = replacesImages
      ? await tx.productImage.findMany({ where: imageWhere, select: { url: true } })
      : [];
    if (input.images !== undefined) {
      const variants = await tx.productVariant.findMany({
        where: { productId: input.id },
        include: { attributes: true },
      });
      const variantIds = new Set(variants.map((variant) => variant.id));
      validateImageLinks(
        input.images,
        new Set(
          variants.flatMap((variant) =>
            variant.attributes.map((link) => link.attributeValueId),
          ),
        ),
        variantIds,
      );
      if (input.variants.some((variant) => !variantIds.has(variant.id)))
        throw new Error("Variante inválida para este produto.");
    }
    const product = await tx.product.update({
      where: { id: input.id },
      data: {
        name: input.name,
        slug,
        description: input.description ?? null,
        shortDescription: input.shortDescription ?? null,
        status: input.status,
        categoryId: input.categoryId ?? null,
        brandId: input.brandId ?? null,
        basePrice: input.basePrice,
        compareAtPrice: input.compareAtPrice ?? null,
        isFeatured: input.isFeatured,
        conditionalEligible: input.conditionalEligible,
      },
    });

    for (const variant of input.variants) {
      await tx.productVariant.update({
        where: { id: variant.id },
        data: {
          sku: variant.sku,
          name: variant.name ?? null,
          price: variant.price ?? null,
          compareAtPrice: variant.compareAtPrice ?? null,
          weight: variant.weight ?? null,
          width: variant.width ?? null,
          height: variant.height ?? null,
          length: variant.length ?? null,
          barcode: variant.barcode ?? null,
          isActive: variant.isActive,
        },
      });
    }

    if (replacesImages) {
      await tx.productImage.deleteMany({ where: imageWhere });
      const images =
        input.images ??
        (primaryImageUrl
          ? [{ url: primaryImageUrl, alt: input.name, position: 0, isPrimary: true }]
          : []);
      for (const [position, image] of images.entries()) {
        await tx.productImage.create({
          data: {
            productId: input.id,
            url: image.url,
            alt: image.alt || input.name,
            position,
            isPrimary: image.isPrimary,
            attributeValueId:
              "attributeValueId" in image ? (image.attributeValueId ?? null) : null,
            variantId: "variantId" in image ? (image.variantId ?? null) : null,
          },
        });
      }
    }

    return { product, removedImages };
  });
  await safelyDeleteUnusedProductImages(removedImages.map((image) => image.url));
  return product;
}

export async function getProductBySlug(slug: string): Promise<ProductDetailDTO | null> {
  const product = await prisma.product.findUnique({
    where: { slug },
    include: productDetailInclude,
  });
  return product ? mapProductDetail(product) : null;
}

export async function getProductById(id: string): Promise<ProductDetailDTO | null> {
  const product = await prisma.product.findUnique({
    where: { id },
    include: productDetailInclude,
  });
  return product ? mapProductDetail(product) : null;
}

export interface ListProductsParams {
  status?: ProductStatus;
  productTypeId?: string;
  categoryId?: string;
  search?: string;
  take?: number;
  skip?: number;
  featuredOnly?: boolean;
}

export async function listProductSummaries(
  params: ListProductsParams = {},
): Promise<ProductSummaryDTO[]> {
  const { status = "ACTIVE", take = 24, skip = 0 } = params;

  const where: Prisma.ProductWhereInput = { status };

  if (params.productTypeId) where.productTypeId = params.productTypeId;
  if (params.categoryId) where.categoryId = params.categoryId;
  if (params.featuredOnly) where.isFeatured = true;
  if (params.search) {
    where.OR = [
      { name: { contains: params.search, mode: "insensitive" } },
      { description: { contains: params.search, mode: "insensitive" } },
      { shortDescription: { contains: params.search, mode: "insensitive" } },
    ];
  }

  const products = await prisma.product.findMany({
    where,
    include: productSummaryInclude,
    orderBy: [{ isFeatured: "desc" }, { createdAt: "desc" }],
    take,
    skip,
  });

  return products.map(mapProductSummary);
}

export async function updateProductStatus(id: string, status: ProductStatus) {
  return prisma.product.update({ where: { id }, data: { status } });
}

/** Atualiza os dados logísticos (peso/dimensões) de uma variante existente. */
export async function updateVariantLogistics(input: VariantLogisticsInput) {
  return prisma.productVariant.update({
    where: { id: input.variantId },
    data: {
      weight: input.weight ?? null,
      width: input.width ?? null,
      height: input.height ?? null,
      length: input.length ?? null,
    },
  });
}

export async function deleteProduct(id: string) {
  const emptyInventory = {
    variant: { productId: id },
    quantityOnHand: 0,
    quantityReserved: 0,
    quantityOnConditional: 0,
    quantityQuarantined: 0,
    movements: { none: {} },
  };
  let result;
  try {
    result = await prisma.$transaction(async (tx) => {
      // Use the same inventory locks as sales and receipts before checking/removing zero rows.
      await tx.$queryRaw`SELECT i.id FROM inventory i JOIN product_variants v ON v.id = i."variantId" WHERE v."productId" = ${id} ORDER BY i."variantId" FOR UPDATE OF i`;
      const orderItems = await tx.orderItem.count({ where: { productId: id } });
      if (orderItems > 0)
        throw new Error(
          "Produto com histórico de pedidos não pode ser excluído. Use o status Arquivado.",
        );
      const inventory = await tx.inventory.findFirst({
        where: {
          variant: { productId: id },
          OR: [
            { quantityOnHand: { not: 0 } },
            { quantityReserved: { not: 0 } },
            { quantityOnConditional: { not: 0 } },
            { quantityQuarantined: { not: 0 } },
          ],
        },
        select: { id: true },
      });
      if (inventory)
        throw new Error(
          "Produto com saldo em estoque, reservas, condicional ou conferência não pode ser excluído. Use o status Arquivado.",
        );
      const history = await tx.inventory.findFirst({
        where: { variant: { productId: id }, movements: { some: {} } },
        select: { id: true },
      });
      if (history)
        throw new Error(
          "Produto com histórico de movimentações de estoque não pode ser excluído. Use o status Arquivado.",
        );
      const images = await tx.productImage.findMany({
        where: { productId: id },
        select: { url: true },
      });
      await tx.inventory.deleteMany({ where: emptyInventory });
      const product = await tx.product.delete({ where: { id } });
      return { images, product };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003")
      throw new Error(
        "Este produto possui vínculos com pedidos, recebimentos, reservas ou outros registros. Use o status Arquivado para preservar o histórico.",
      );
    throw error;
  }
  const { images, product } = result;
  await safelyDeleteUnusedProductImages(images.map((image) => image.url));
  return product;
}

export async function countProducts(status: ProductStatus = "ACTIVE") {
  return prisma.product.count({ where: { status } });
}
