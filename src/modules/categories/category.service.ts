import "server-only";

import { cache } from "react";
import { z } from "zod";

import { prisma } from "@/lib/db/prisma";
import { slugify } from "@/lib/slug";
import { CURRENT_STORE_ID } from "@/lib/store-context";
import { categoryLogisticsShape } from "./logistics-schema";

import {
  buildCategoryTree,
  getAncestors,
  getDescendantIds,
  type CategoryLike,
  type CategoryNode,
} from "./tree";

export const createCategorySchema = z.object({
  ...categoryLogisticsShape,
  name: z.string().min(2).max(80),
  slug: z.string().min(1).max(120).optional(),
  description: z.string().max(300).optional().nullable(),
  imageUrl: z.string().optional().nullable(),
  parentId: z.string().min(1).optional().nullable(),
  position: z.coerce.number().int().min(0).default(0),
  isActive: z.coerce.boolean().default(true),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

// `cache` (React) deduplica a query dentro da mesma requisição — a home e o
// header chamam `getCategoryTree` na mesma renderização.
export const listCategories = cache(async (): Promise<CategoryLike[]> => {
  const categories = await prisma.category.findMany({
    where: { isActive: true, storeId: CURRENT_STORE_ID },
    orderBy: [{ position: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      slug: true,
      parentId: true,
      position: true,
    },
  });
  return categories;
});

export async function listAllCategories() {
  return prisma.category.findMany({
    where: { storeId: CURRENT_STORE_ID },
    orderBy: [{ position: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      slug: true,
      parentId: true,
      position: true,
      isActive: true,
      storeId: true,
      weight: true,
      height: true,
      width: true,
      length: true,
    },
  });
}

export const getCategoryTree = cache(async (): Promise<CategoryNode<CategoryLike>[]> =>
  buildCategoryTree(await listCategories()),
);

export async function getCategoryBySlug(slug: string) {
  return prisma.category.findUnique({ where: { slug, storeId: CURRENT_STORE_ID } });
}

export async function getCategoryBreadcrumb(slug: string) {
  const category = await getCategoryBySlug(slug);
  if (!category) return null;

  const all = await prisma.category.findMany({
    where: { storeId: CURRENT_STORE_ID },
    select: { id: true, name: true, slug: true, parentId: true, position: true },
  });

  return {
    category,
    ancestors: getAncestors(all, category.id),
  };
}

async function resolveCategorySlug(name: string, desired?: string | null) {
  const base = slugify(desired && desired.length > 0 ? desired : name);
  let candidate = base;
  let counter = 1;
  for (;;) {
    const existing = await prisma.category.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!existing) return candidate;
    counter += 1;
    candidate = `${base}-${counter}`;
  }
}

export async function createCategory(input: CreateCategoryInput) {
  input = createCategorySchema.parse(input);
  if (
    input.parentId &&
    !(await prisma.category.findUnique({
      where: { id: input.parentId, storeId: CURRENT_STORE_ID },
      select: { id: true },
    }))
  )
    throw new Error("Categoria pai não encontrada.");
  const slug = await resolveCategorySlug(input.name, input.slug);
  return prisma.category.create({
    data: {
      storeId: CURRENT_STORE_ID,
      weight: input.weight,
      height: input.height,
      width: input.width,
      length: input.length,
      name: input.name,
      slug,
      description: input.description ?? null,
      imageUrl: input.imageUrl ?? null,
      parentId: input.parentId ?? null,
      position: input.position,
      isActive: input.isActive,
    },
  });
}

export const updateCategorySchema = createCategorySchema.extend({
  id: z.string().min(1),
});

export async function updateCategory(input: z.infer<typeof updateCategorySchema>) {
  const { id, ...data } = updateCategorySchema.parse(input);
  if (
    !(await prisma.category.findUnique({
      where: { id, storeId: CURRENT_STORE_ID },
      select: { id: true },
    }))
  )
    throw new Error("Categoria não encontrada.");
  if (data.parentId === id) throw new Error("Uma categoria não pode ser pai dela mesma.");
  if (data.parentId) {
    const all = await prisma.category.findMany({
      where: { storeId: CURRENT_STORE_ID },
      select: { id: true, name: true, slug: true, parentId: true, position: true },
    });
    if (getDescendantIds(all, id).includes(data.parentId))
      throw new Error(
        "Não é possível mover uma categoria para dentro de uma de suas subcategorias.",
      );
    if (
      !(await prisma.category.findUnique({
        where: { id: data.parentId, storeId: CURRENT_STORE_ID },
        select: { id: true },
      }))
    )
      throw new Error("Categoria pai não encontrada.");
  }
  const base = slugify(data.slug || data.name);
  let slug = base;
  let suffix = 2;
  while (
    await prisma.category.findFirst({
      where: { slug, NOT: { id } },
      select: { id: true },
    })
  )
    slug = `${base}-${suffix++}`;
  return prisma.category.update({
    where: { id, storeId: CURRENT_STORE_ID },
    data: {
      weight: data.weight,
      height: data.height,
      width: data.width,
      length: data.length,
      name: data.name,
      slug,
      parentId: data.parentId ?? null,
      position: data.position,
      isActive: data.isActive,
    },
  });
}

export async function deleteCategory(id: string) {
  const [category, promotions] = await Promise.all([
    prisma.category.findUnique({
      where: { id, storeId: CURRENT_STORE_ID },
      select: { id: true },
    }),
    prisma.promotion.count({ where: { categoryId: id } }),
  ]);
  if (!category) throw new Error("Categoria não encontrada.");
  if (promotions)
    throw new Error(
      "Esta categoria está vinculada a uma promoção. Altere a promoção antes de excluir.",
    );
  await prisma.category.delete({ where: { id } });
}
