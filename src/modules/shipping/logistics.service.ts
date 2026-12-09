import "server-only";
import { prisma } from "@/lib/db/prisma";
import { buildShippingItems, type ShippingCartItemInput } from "./mappers";

/** One fresh, tenant-scoped category query per cart, regardless of item count/depth. */
export async function buildResolvedShippingItems(items: ShippingCartItemInput[]) {
  const storeIds = [
    ...new Set(
      items
        .filter((item) => item.product.categoryId)
        .map((item) => item.product.storeId)
        .filter((id): id is string => !!id),
    ),
  ];
  const categories = storeIds.length
    ? await prisma.category.findMany({
        where: { storeId: { in: storeIds } },
        select: {
          id: true,
          name: true,
          parentId: true,
          storeId: true,
          weight: true,
          height: true,
          width: true,
          length: true,
        },
      })
    : [];
  return buildShippingItems(
    items,
    new Map(categories.map((category) => [category.id, category])),
  );
}
