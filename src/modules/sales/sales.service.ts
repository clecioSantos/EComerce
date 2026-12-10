import { restoreStockCost } from "@/modules/operations/stock-cost";
import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { isUniqueConstraintError } from "@/lib/db/errors";
import { computeRequestHash } from "@/modules/checkout/idempotency";
import { restockStock } from "@/modules/inventory/inventory.service";
import { generateOrderNumber } from "@/modules/orders/order";
import { assertNoReturnMovements } from "@/modules/orders/return-guards";
import { calculatePricing, multiplyMoney, roundMoney } from "@/modules/pricing/engine";
import { galleryImageIndex } from "@/modules/products/gallery";
import { toPromotionRule } from "@/modules/promotions/promotion.service";
import { isPromotionActive } from "@/modules/promotions/schemas";
import { PUBLIC_STOREFRONT_STORE_ID as STORE_ID } from "@/modules/settings/appearance";
import {
  inStoreCartSchema,
  inStoreSaleSchema,
  type InStoreCartInput,
  type InStoreSaleInput,
} from "./schemas";
import { sellInStoreStock } from "./stock";
import {
  lockCashStore,
  postSaleCash,
  reverseSaleCash,
} from "@/modules/operations/cash.service";
import { contactForSale } from "@/modules/operations/contacts.service";

const variantInclude = {
  inventory: true,
  product: { include: { images: { orderBy: { position: "asc" as const } } } },
  attributes: { include: { attribute: true, attributeValue: true } },
} satisfies Prisma.ProductVariantInclude;

function toSaleVariant(
  variant: Prisma.ProductVariantGetPayload<{ include: typeof variantInclude }>,
) {
  const attributes = [...variant.attributes].sort(
    (a, b) =>
      a.attribute.position - b.attribute.position ||
      a.attribute.name.localeCompare(b.attribute.name),
  );
  const values = attributes.map((link) => link.attributeValueId);
  const image = variant.product.images.at(
    galleryImageIndex(variant.product.images, values, variant.id),
  );
  return {
    id: variant.id,
    productId: variant.productId,
    name: variant.product.name,
    variantName:
      attributes
        .map((link) => `${link.attribute.name}: ${link.attributeValue.value}`)
        .join(" · ") ||
      variant.name ||
      variant.sku,
    sku: variant.sku,
    unitPrice: Number(variant.price ?? variant.product.basePrice),
    unitCost: variant.averageCost == null ? null : Number(variant.averageCost),
    currency: variant.product.currency,
    categoryId: variant.product.categoryId,
    available: Math.max(
      0,
      (variant.inventory?.quantityOnHand ?? 0) -
        (variant.inventory?.quantityReserved ?? 0) -
        (variant.inventory?.quantityQuarantined ?? 0),
    ),
    image: image?.url ?? null,
    attributes: attributes.map((link) => ({
      attributeId: link.attributeId,
      attributeName: link.attribute.name,
      valueId: link.attributeValueId,
      value: link.attributeValue.value,
    })),
  };
}

export type SaleVariant = Omit<ReturnType<typeof toSaleVariant>, "unitCost"> & {
  unitCost?: number | null;
};

export async function searchSaleVariants(search = ""): Promise<SaleVariant[]> {
  const query = search.trim().slice(0, 120);
  // Limit products, not variants: the picker must always receive every option
  // of a matched product, even when the search only matches one SKU or color.
  const products = await prisma.product.findMany({
    where: {
      storeId: STORE_ID,
      status: "ACTIVE",
      variants: { some: { isActive: true } },
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: "insensitive" as const } },
              {
                variants: {
                  some: {
                    isActive: true,
                    sku: { contains: query, mode: "insensitive" as const },
                  },
                },
              },
              {
                variants: {
                  some: {
                    isActive: true,
                    attributes: {
                      some: {
                        attributeValue: {
                          value: { contains: query, mode: "insensitive" as const },
                        },
                      },
                    },
                  },
                },
              },
            ],
          }
        : {}),
    },
    select: { id: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: 40,
  });
  if (!products.length) return [];
  const variants = await prisma.productVariant.findMany({
    where: {
      isActive: true,
      productId: { in: products.map((product) => product.id) },
      product: { storeId: STORE_ID, status: "ACTIVE" },
    },
    include: variantInclude,
    orderBy: [
      { product: { name: "asc" } },
      { productId: "asc" },
      { position: "asc" },
      { sku: "asc" },
    ],
  });
  return variants.map(toSaleVariant);
}

export async function prepareSale(tx: Prisma.TransactionClient, input: InStoreCartInput) {
  const items = [...input.items].sort((a, b) => a.variantId.localeCompare(b.variantId));
  const variants = await tx.productVariant.findMany({
    where: {
      id: { in: items.map((item) => item.variantId) },
      isActive: true,
      product: { storeId: STORE_ID, status: "ACTIVE" },
    },
    include: variantInclude,
  });
  const byId = new Map(variants.map((variant) => [variant.id, variant]));
  const lines = items.map((item) => {
    const variant = byId.get(item.variantId);
    if (!variant)
      throw new Error(
        "Um produto foi desativado ou não está mais disponível. Atualize a venda.",
      );
    const line = toSaleVariant(variant);
    if (line.available < item.quantity)
      throw new Error(
        `Estoque insuficiente para ${line.name} (${line.sku}). Disponível: ${line.available}.`,
      );
    return { ...line, quantity: item.quantity };
  });
  if (new Set(lines.map((line) => line.currency)).size !== 1)
    throw new Error("Todos os itens da venda devem usar a mesma moeda.");
  const now = new Date();
  const promotions = (
    await tx.promotion.findMany({
      where: { isActive: true },
      orderBy: { priority: "desc" },
    })
  )
    .filter((promotion) => isPromotionActive(promotion, now))
    .map(toPromotionRule);
  const pricing = calculatePricing({
    lines: lines.map((line) => ({
      id: line.id,
      productId: line.productId,
      categoryId: line.categoryId,
      unitPrice: line.unitPrice,
      quantity: line.quantity,
    })),
    promotions,
    shippingCost: 0,
  });
  if (pricing.grandTotal > 99_999_999.99)
    throw new Error("O total desta venda excede o limite permitido.");
  return { lines, pricing, currency: lines[0].currency };
}

export type InStoreQuote = Awaited<ReturnType<typeof prepareSale>>;

export async function quoteInStoreSale(input: InStoreCartInput): Promise<InStoreQuote> {
  const parsed = inStoreCartSchema.parse(input);
  return prisma.$transaction((tx) => prepareSale(tx, parsed));
}

async function assertAdmin(tx: Prisma.TransactionClient, actorId: string) {
  const user = await tx.user.findFirst({
    where: { id: actorId, role: "ADMIN" },
    select: { id: true },
  });
  if (!user) throw new Error("Acesso restrito a administradores.");
}

function verifyRepeatedSale(
  order: { salesChannel: string; storeId: string; requestHash: string | null },
  hash: string,
) {
  if (
    order.salesChannel !== "IN_STORE" ||
    order.storeId !== STORE_ID ||
    order.requestHash !== hash
  ) {
    throw new Error(
      "Esta identificação de venda já foi utilizada com outros itens ou valores. Inicie uma nova venda.",
    );
  }
}

export async function createInStoreSale(actorId: string, input: InStoreSaleInput) {
  const parsed = inStoreSaleSchema.parse(input);
  const canonical = {
    ...parsed,
    items: [...parsed.items].sort((a, b) => a.variantId.localeCompare(b.variantId)),
  };
  const key = `in-store:${actorId}:${parsed.idempotencyKey}`;
  const hash = computeRequestHash({ actorId, ...canonical });
  try {
    return await prisma.$transaction(
      async (tx) => {
        await assertAdmin(tx, actorId);
        await lockCashStore(tx);
        const repeated = await tx.order.findUnique({ where: { idempotencyKey: key } });
        if (repeated) {
          verifyRepeatedSale(repeated, hash);
          return repeated;
        }
        const stockIds = parsed.items.map((i) => i.variantId).sort();
        await tx.$queryRaw(
          Prisma.sql`SELECT "variantId" FROM inventory WHERE "variantId" IN (${Prisma.join(stockIds)}) ORDER BY "variantId" FOR UPDATE`,
        );
        const quote = await prepareSale(tx, parsed);
        if (quote.currency !== "BRL")
          throw new Error(
            "O caixa presencial desta loja opera em BRL. Confira a moeda dos produtos.",
          );
        if (roundMoney(parsed.expectedTotal) !== quote.pricing.grandTotal)
          throw new Error(
            "O preço ou uma promoção mudou. Atualize os totais antes de concluir a venda.",
          );
        const discount = new Map(
          quote.pricing.lines.map((line) => [line.id, line.discount]),
        );
        const contact = await contactForSale(tx, {
          name: parsed.customerName || "Cliente presencial",
          email: parsed.customerEmail,
          phone: parsed.customerPhone,
          contactId: parsed.customerContactId,
        });
        const order = await tx.order.create({
          data: {
            storeId: STORE_ID,
            salesChannel: "IN_STORE",
            status: "DELIVERED",
            paymentStatus: "PAID",
            customerName: parsed.customerContactId
              ? contact!.name
              : parsed.customerName || "Cliente presencial",
            customerEmail: parsed.customerContactId
              ? contact!.email
              : parsed.customerEmail || null,
            customerPhone: parsed.customerContactId
              ? contact!.phone
              : parsed.customerPhone || null,
            customerContactId: contact?.id,
            crmIndexedAt: new Date(),
            shippingAddress: Prisma.DbNull,
            subtotal: quote.pricing.subtotal,
            discountTotal: quote.pricing.discountTotal,
            shippingTotal: 0,
            taxTotal: 0,
            grandTotal: quote.pricing.grandTotal,
            currency: quote.currency,
            number: generateOrderNumber(),
            idempotencyKey: key,
            requestHash: hash,
            notes: parsed.notes || null,
            metadata: {
              soldByUserId: actorId,
              receivedInStore: true,
              completedAt: new Date().toISOString(),
              appliedPromotions: JSON.parse(
                JSON.stringify(quote.pricing.appliedPromotions),
              ),
            },
            items: {
              create: quote.lines.map((line) => ({
                productId: line.productId,
                variantId: line.id,
                productName: line.name,
                variantName: line.variantName,
                sku: line.sku,
                unitPrice: line.unitPrice,
                unitCost: line.unitCost,
                quantity: line.quantity,
                total: multiplyMoney(line.unitPrice, line.quantity),
                discountTotal: discount.get(line.id) ?? 0,
                attributesSnapshot: line.attributes,
                imageUrl: line.image,
              })),
            },
          },
        });
        // Fixed ordering avoids deadlocks for sales containing several shared variants.
        for (const line of quote.lines)
          await sellInStoreStock(tx, {
            variantId: line.id,
            quantity: line.quantity,
            orderId: order.id,
            actorId,
          });
        await postSaleCash(
          tx,
          actorId,
          order.id,
          quote.pricing.grandTotal,
          parsed.payments,
          parsed.cashTendered,
        );
        await tx.auditEvent.create({
          data: {
            event: "IN_STORE_SALE_COMPLETED",
            entity: "Order",
            entityId: order.id,
            actorUserId: actorId,
            metadata: {
              total: quote.pricing.grandTotal,
              items: quote.lines.map((line) => ({
                variantId: line.id,
                quantity: line.quantity,
              })),
            },
          },
        });
        return order;
      },
      { timeout: 15000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const repeated = await prisma.order.findUnique({ where: { idempotencyKey: key } });
      if (repeated) {
        verifyRepeatedSale(repeated, hash);
        return repeated;
      }
    }
    throw error;
  }
}

export async function cancelInStoreSale(
  actorId: string,
  orderId: string,
  reason: string,
) {
  return prisma.$transaction(
    async (tx) => {
      await assertAdmin(tx, actorId);
      await lockCashStore(tx);
      await tx.$queryRaw`SELECT "id" FROM "orders" WHERE "id" = ${orderId} AND "storeId" = ${STORE_ID} FOR UPDATE`;
      const order = await tx.order.findFirst({
        where: { id: orderId, storeId: STORE_ID, salesChannel: "IN_STORE" },
        include: { items: true },
      });
      if (!order) throw new Error("Venda presencial não encontrada.");
      if (order.status === "CANCELED") return order;
      await assertNoReturnMovements(tx, order.id);
      if (order.status !== "DELIVERED" || order.paymentStatus !== "PAID")
        throw new Error("Esta venda não pode ser cancelada neste estado.");
      for (const item of [...order.items].sort((a, b) =>
        (a.variantId ?? "").localeCompare(b.variantId ?? ""),
      )) {
        if (!item.variantId)
          throw new Error(
            "Uma variante desta venda foi excluída; o estoque precisa ser conferido antes do cancelamento.",
          );
        await restockStock(item.variantId, item.quantity, order.id, tx);
        await restoreStockCost(tx, item.variantId, item.quantity, item.unitCost);
      }
      await reverseSaleCash(tx, actorId, order.id, reason);
      const result = await tx.order.update({
        where: { id: order.id },
        data: { status: "CANCELED", paymentStatus: "CANCELED" },
      });
      await tx.auditEvent.create({
        data: {
          event: "IN_STORE_SALE_CANCELED",
          entity: "Order",
          entityId: order.id,
          actorUserId: actorId,
          metadata: { reason },
        },
      });
      return result;
    },
    { timeout: 15000 },
  );
}

export async function listInStoreSales() {
  return prisma.order.findMany({
    where: { storeId: STORE_ID, salesChannel: "IN_STORE" },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { items: true },
  });
}
