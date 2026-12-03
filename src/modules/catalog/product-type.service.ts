import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { slugify } from "@/lib/slug";

import type { ProductTypeDTO, AttributeDTO, AttributeValueDTO } from "@/modules/products/types";
import type {
  CreateAttributeInput,
  CreateProductTypeInput,
} from "@/modules/products/schemas";

export const productTypeInclude = {
  attributes: {
    orderBy: { position: "asc" },
    include: { values: { orderBy: { position: "asc" } } },
  },
} satisfies Prisma.ProductTypeInclude;

type ProductTypeWithAttributes = Prisma.ProductTypeGetPayload<{
  include: typeof productTypeInclude;
}>;

export function mapProductType(productType: ProductTypeWithAttributes): ProductTypeDTO {
  const attributes: AttributeDTO[] = productType.attributes.map((attribute) => {
    const values: AttributeValueDTO[] = attribute.values.map((value) => ({
      id: value.id,
      attributeId: value.attributeId,
      value: value.value,
      slug: value.slug,
      position: value.position,
    }));
    return {
      id: attribute.id,
      name: attribute.name,
      slug: attribute.slug,
      type: attribute.type,
      unit: attribute.unit,
      isRequired: attribute.isRequired,
      allowMultiple: attribute.allowMultiple,
      isFilterable: attribute.isFilterable,
      isVariantDefining: attribute.isVariantDefining,
      position: attribute.position,
      values,
    };
  });

  return {
    id: productType.id,
    name: productType.name,
    slug: productType.slug,
    description: productType.description,
    icon: productType.icon,
    isActive: productType.isActive,
    attributes,
  };
}

export async function listProductTypes(): Promise<ProductTypeDTO[]> {
  const productTypes = await prisma.productType.findMany({
    include: productTypeInclude,
    orderBy: { name: "asc" },
  });
  return productTypes.map(mapProductType);
}

export async function getProductTypeBySlug(
  slug: string,
): Promise<ProductTypeDTO | null> {
  const productType = await prisma.productType.findUnique({
    where: { slug },
    include: productTypeInclude,
  });
  return productType ? mapProductType(productType) : null;
}

async function resolveSlug(
  model: "productType" | "productAttribute",
  name: string,
  desired?: string | null,
  scope?: { productTypeId: string },
): Promise<string> {
  const base = slugify(desired && desired.length > 0 ? desired : name);
  let candidate = base;
  let counter = 1;

  for (;;) {
    const existing =
      model === "productType"
        ? await prisma.productType.findUnique({
            where: { slug: candidate },
            select: { id: true },
          })
        : await prisma.productAttribute.findFirst({
            where: {
              productTypeId: scope?.productTypeId,
              slug: candidate,
            },
            select: { id: true },
          });
    if (!existing) return candidate;
    counter += 1;
    candidate = `${base}-${counter}`;
  }
}

export async function createProductType(input: CreateProductTypeInput) {
  const slug = await resolveSlug("productType", input.name, input.slug);

  return prisma.productType.create({
    data: {
      name: input.name,
      slug,
      description: input.description ?? null,
      icon: input.icon ?? null,
      isActive: input.isActive,
      attributes: {
        create: input.attributes.map((attribute, index) => ({
          name: attribute.name,
          slug: slugify(attribute.slug || attribute.name),
          type: attribute.type,
          description: attribute.description ?? null,
          unit: attribute.unit ?? null,
          isRequired: attribute.isRequired,
          allowMultiple: attribute.allowMultiple,
          isFilterable: attribute.isFilterable,
          isVariantDefining: attribute.isVariantDefining,
          position: attribute.position ?? index,
          values: {
            create: attribute.values.map((value, valueIndex) => ({
              value: value.value,
              slug: slugify(value.slug || value.value),
              position: value.position ?? valueIndex,
            })),
          },
        })),
      },
    },
    include: productTypeInclude,
  });
}

export async function createAttribute(input: CreateAttributeInput) {
  const slug = await resolveSlug(
    "productAttribute",
    input.name,
    input.slug,
    { productTypeId: input.productTypeId },
  );

  return prisma.productAttribute.create({
    data: {
      productTypeId: input.productTypeId,
      name: input.name,
      slug,
      type: input.type,
      description: input.description ?? null,
      unit: input.unit ?? null,
      isRequired: input.isRequired,
      allowMultiple: input.allowMultiple,
      isFilterable: input.isFilterable,
      isVariantDefining: input.isVariantDefining,
      position: input.position,
      values: {
        create: input.values.map((value, index) => ({
          value: value.value,
          slug: slugify(value.slug || value.value),
          position: value.position ?? index,
        })),
      },
    },
    include: { values: true },
  });
}


export async function updateProductType(
  id: string,
  input: { name: string; description?: string | null; icon?: string | null; isActive: boolean },
) {
  if (!(await prisma.productType.findUnique({ where: { id }, select: { id: true } }))) throw new Error("Tipo de produto não encontrado.");
  const base = slugify(input.name);
  let slug = base;
  let suffix = 2;
  while (await prisma.productType.findFirst({ where: { slug, NOT: { id } }, select: { id: true } })) slug = `${base}-${suffix++}`;
  return prisma.productType.update({ where: { id }, data: {
    name: input.name, slug, description: input.description ?? null, icon: input.icon ?? null, isActive: input.isActive,
  }, include: productTypeInclude });
}

export async function deleteProductType(id: string) {
  const [productType, products] = await Promise.all([
    prisma.productType.findUnique({ where: { id }, select: { id: true } }),
    prisma.product.count({ where: { productTypeId: id } }),
  ]);
  if (!productType) throw new Error("Tipo de produto não encontrado.");
  if (products) throw new Error("Este tipo está associado a produtos. Altere o tipo dos produtos antes de excluí-lo.");
  await prisma.productType.delete({ where: { id } });
}


export async function updateAttribute(
  id: string,
  input: {
    productTypeId: string; name: string; type: CreateAttributeInput["type"];
    isRequired: boolean; allowMultiple: boolean; isFilterable: boolean;
    isVariantDefining: boolean; values: string[];
  },
) {
  const currentAttribute = await prisma.productAttribute.findUnique({ where: { id }, include: { values: true } });
  if (!currentAttribute) throw new Error("Atributo não encontrado.");
  if (!(await prisma.productType.findUnique({ where: { id: input.productTypeId }, select: { id: true } }))) throw new Error("Tipo de produto não encontrado.");
  const base = slugify(input.name);
  let slug = base; let suffix = 2;
  while (await prisma.productAttribute.findFirst({ where: { productTypeId: input.productTypeId, slug, NOT: { id } }, select: { id: true } })) slug = `${base}-${suffix++}`;
  const incoming = [...new Set(input.values.map((value) => value.trim()).filter(Boolean))];
  const removed = currentAttribute.values.filter((item) => !incoming.includes(item.value));
  for (const item of removed) {
    const [variantRefs, assignmentRefs] = await Promise.all([
      prisma.productVariantAttribute.count({ where: { attributeValueId: item.id } }),
      prisma.productAttributeAssignment.count({ where: { attributeValueId: item.id } }),
    ]);
    if (variantRefs || assignmentRefs) throw new Error(`O valor "${item.value}" está sendo usado em produtos e não pode ser removido.`);
  }
  const retained = currentAttribute.values.filter((item) => incoming.includes(item.value));
  return prisma.$transaction(async (tx) => {
    await tx.productAttribute.update({ where: { id }, data: {
      productTypeId: input.productTypeId, name: input.name, slug, type: input.type,
      allowMultiple: input.allowMultiple, isRequired: input.isRequired,
      isFilterable: input.isFilterable, isVariantDefining: input.isVariantDefining,
    } });
    if (removed.length) await tx.productAttributeValue.deleteMany({ where: { id: { in: removed.map((item) => item.id) } } });
    for (const item of retained) await tx.productAttributeValue.update({ where: { id: item.id }, data: { position: incoming.indexOf(item.value) } });
    const additions = incoming.filter((value) => !currentAttribute.values.some((item) => item.value === value));
    if (additions.length) await tx.productAttributeValue.createMany({
      data: additions.map((value) => ({ attributeId: id, value, slug: slugify(value), position: incoming.indexOf(value) })),
    });
    return tx.productAttribute.findUnique({ where: { id }, include: { values: { orderBy: { position: "asc" } } } });
  });
}

export async function deleteAttribute(id: string) {
  const attribute = await prisma.productAttribute.findUnique({ where: { id }, select: { id: true } });
  if (!attribute) throw new Error("Atributo não encontrado.");
  const [assignments, variants] = await Promise.all([
    prisma.productAttributeAssignment.count({ where: { attributeId: id } }),
    prisma.productVariantAttribute.count({ where: { attributeId: id } }),
  ]);
  if (assignments || variants) throw new Error("Este atributo está associado a produtos. Remova ou altere essas associações antes de excluí-lo.");
  await prisma.productAttribute.delete({ where: { id } });
}
