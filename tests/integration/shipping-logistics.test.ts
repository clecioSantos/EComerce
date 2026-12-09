import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, it, expect, vi } from "vitest";
const state = vi.hoisted(() => ({ cartId: "", calculate: vi.fn() }));
vi.mock("@/modules/cart/cart.service", async (original) => {
  const actual = await original<typeof import("@/modules/cart/cart.service")>();
  return {
    ...actual,
    getActiveCart: async () => {
      const { prisma } = await import("@/lib/db/prisma");
      return prisma.cart.findUnique({
        where: { id: state.cartId },
        include: actual.cartInclude,
      });
    },
  };
});
vi.mock("@/modules/settings/store-settings.service", () => ({
  getStoreSettings: async () => ({ postalCode: "01018020", shippingServiceIds: ["1"] }),
}));
vi.mock("@/modules/promotions/promotion.service", () => ({
  getActivePromotionRules: async () => [],
  validateCouponForCart: vi.fn(),
  toCouponRule: vi.fn(),
}));
import { prisma } from "@/lib/db/prisma";
import {
  createCategory,
  updateCategory,
  createCategorySchema,
  updateCategorySchema,
  listAllCategories,
} from "@/modules/categories/category.service";
import { buildResolvedShippingItems } from "@/modules/shipping/logistics.service";
import { cartInclude } from "@/modules/cart/cart.service";
import { quoteShippingForItems } from "@/modules/shipping/quote.service";
import { registerShippingProvider } from "@/modules/shipping/registry";
import { MelhorEnvioShippingProvider } from "@/modules/shipping/melhor-envio/provider-core";
import { ShippingError } from "@/modules/shipping/errors";
import { getCheckoutSummary, placeOrder } from "@/modules/checkout/checkout.service";
// These fixtures are intended exclusively for an isolated local database.
const database = new URL(process.env.DATABASE_URL ?? "postgresql://invalid/invalid");
if (
  !["localhost", "127.0.0.1"].includes(database.hostname) ||
  database.pathname !== "/pos_test"
) {
  throw new Error("Use somente o PostgreSQL local descartável pos_test.");
}
const prefix = `shipping_${randomUUID()}`;
let rootId = "",
  childId = "",
  typeId = "",
  foreignId = "";
const variantIds: string[] = [];
const address = {
  recipient: "Shipping Test",
  line1: "Rua Teste 123",
  city: "São Paulo",
  state: "SP",
  postalCode: "01018020",
  country: "BR",
};
beforeAll(async () => {
  registerShippingProvider(
    new MelhorEnvioShippingProvider({ calculate: state.calculate }),
  );
  state.calculate.mockResolvedValue([
    {
      id: 1,
      name: "PAC",
      price: "20.00",
      delivery_time: 5,
      company: { name: "Correios" },
    },
  ]);
  typeId = (await prisma.productType.create({ data: { name: prefix, slug: prefix } })).id;
  rootId = (
    await createCategory(
      createCategorySchema.parse({
        name: `${prefix} root`,
        weight: "0,5",
        height: "6",
        width: "25",
        length: "35",
      }),
    )
  ).id;
  childId = (
    await createCategory(
      createCategorySchema.parse({
        name: `${prefix} child`,
        parentId: rootId,
        width: "26,5",
      }),
    )
  ).id;
  await prisma.store.create({ data: { id: prefix, name: prefix, slug: prefix } });
  foreignId = (
    await prisma.category.create({
      data: { storeId: prefix, name: prefix, slug: `${prefix}-foreign`, weight: 9 },
    })
  ).id;
  state.cartId = (await prisma.cart.create({ data: { sessionToken: prefix } })).id;
  for (let i = 0; i < 2; i++) {
    const product = await prisma.product.create({
      data: {
        name: `${prefix}-${i}`,
        slug: `${prefix}-${i}`,
        productTypeId: typeId,
        basePrice: 10,
        status: "ACTIVE",
        categoryId: childId,
      },
    });
    const variant = await prisma.productVariant.create({
      data: {
        productId: product.id,
        sku: `${prefix}-${i}`,
        signature: "default",
        weight: i === 0 ? 0.8 : null,
        inventory: { create: { quantityOnHand: 20 } },
      },
    });
    variantIds.push(variant.id);
    await prisma.cartItem.create({
      data: {
        cartId: state.cartId,
        productId: product.id,
        variantId: variant.id,
        quantity: 1,
      },
    });
  }
});
afterAll(async () => {
  await prisma.order.deleteMany({ where: { customerEmail: `${prefix}@example.com` } });
  await prisma.cart.deleteMany({ where: { sessionToken: { startsWith: prefix } } });
  await prisma.inventoryMovement.deleteMany({ where: { variantId: { in: variantIds } } });
  await prisma.stockReservation.deleteMany({ where: { variantId: { in: variantIds } } });
  await prisma.inventory.deleteMany({ where: { variantId: { in: variantIds } } });
  await prisma.productVariant.deleteMany({ where: { id: { in: variantIds } } });
  await prisma.product.deleteMany({ where: { productTypeId: typeId } });
  await prisma.productType.deleteMany({ where: { id: typeId } });
  await prisma.category.deleteMany({
    where: { id: { in: [childId, rootId, foreignId] } },
  });
  await prisma.store.deleteMany({ where: { id: prefix } });
  await prisma.$disconnect();
});
async function quote() {
  const cart = await prisma.cart.findUniqueOrThrow({
    where: { id: state.cartId },
    include: cartInclude,
  });
  const items = await buildResolvedShippingItems(cart.items);
  return {
    items,
    options: await quoteShippingForItems({
      items,
      subtotal: 20,
      destinationPostalCode: address.postalCode,
    }),
  };
}
describe("persisted category logistics and real checkout", () => {
  it("persists optional fields, inherits each field and sends resolved values to Melhor Envio", async () => {
    const category = await prisma.category.findUniqueOrThrow({ where: { id: childId } });
    expect(Number(category.width)).toBe(26.5);
    expect(category.weight).toBeNull();
    const result = await quote();
    expect(result.items.map((item) => item.weight)).toEqual([0.8, 0.5]);
    expect(result.items[1]).toMatchObject({ width: 26.5, height: 6, length: 35 });
    expect(state.calculate.mock.lastCall?.[0].products[1]).toMatchObject({
      weight: 0.5,
      width: 26.5,
      height: 6,
      length: 35,
    });
    expect(result.options.map((option) => option.id)).toEqual([
      "melhor-envio:1",
      "pickup-store",
    ]);
  });
  it("re-reads saved changes and clears to parent/default without touching products", async () => {
    await updateCategory(
      updateCategorySchema.parse({
        id: childId,
        name: `${prefix} child`,
        parentId: rootId,
        weight: "0,7",
        width: "",
      }),
    );
    const changed = await quote();
    expect(changed.items[1]).toMatchObject({ weight: 0.7, width: 25 });
    await updateCategory(
      updateCategorySchema.parse({
        id: childId,
        name: `${prefix} child`,
        parentId: rootId,
        weight: "",
      }),
    );
    const cleared = await quote();
    expect(cleared.items[1].weight).toBe(0.5);
    expect(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: variantIds[1] } }))
        .weight,
    ).toBeNull();
  });
  it("isolates admin mutations/listing and blocks cycles and foreign parents", async () => {
    expect(
      (await listAllCategories()).some((category) => category.id === foreignId),
    ).toBe(false);
    await expect(
      updateCategory(
        updateCategorySchema.parse({ id: foreignId, name: prefix, weight: 2 }),
      ),
    ).rejects.toThrow("Categoria não encontrada");
    await expect(
      createCategory(createCategorySchema.parse({ name: prefix, parentId: foreignId })),
    ).rejects.toThrow("Categoria pai não encontrada");
    await expect(
      updateCategory(
        updateCategorySchema.parse({ id: rootId, name: prefix, parentId: childId }),
      ),
    ).rejects.toThrow("subcategorias");
  });
  it("uses the same resolved data in quotation, checkout summary and order finalization", async () => {
    const quoted = await quote();
    const summary = await getCheckoutSummary(null, {
      destinationPostalCode: address.postalCode,
      shippingOptionId: "melhor-envio:1",
    });
    expect(summary?.shippingOptions).toEqual(quoted.options);
    // Change inherited dimensions before placing: finalization must query them anew.
    await updateCategory(
      updateCategorySchema.parse({
        id: rootId,
        name: `${prefix} root`,
        weight: 0.6,
        height: 7,
        width: 25,
        length: 35,
      }),
    );
    const result = await placeOrder(null, {
      customer: { name: "Shipping Test", email: `${prefix}@example.com` },
      shippingAddress: address,
      shippingOptionId: "melhor-envio:1",
      paymentMethod: "PIX",
    });
    expect(state.calculate.mock.lastCall?.[0].products[1]).toMatchObject({
      weight: 0.6,
      height: 7,
    });
    const order = await prisma.order.findUniqueOrThrow({ where: { id: result.orderId } });
    expect(Number(order.shippingTotal)).toBe(20);
    expect(order.shippingServiceId).toBe("melhor-envio:1");
  });
  it("allows pickup checkout during an external outage without fixed fallback", async () => {
    // Mock payment closes the previous cart; create a fresh cart for this scenario.
    state.cartId = (
      await prisma.cart.create({
        data: {
          sessionToken: `${prefix}-pickup`,
          items: {
            create: {
              productId: (
                await prisma.productVariant.findUniqueOrThrow({
                  where: { id: variantIds[1] },
                })
              ).productId,
              variantId: variantIds[1],
              quantity: 1,
            },
          },
        },
      })
    ).id;
    state.calculate.mockRejectedValue(
      new ShippingError("PROVIDER_UNAVAILABLE", "Local simulated outage"),
    );
    const pickupAddress = { ...address, postalCode: "01310930" };
    const summary = await getCheckoutSummary(null, {
      destinationPostalCode: pickupAddress.postalCode,
      shippingOptionId: "pickup-store",
    });
    expect(summary?.shippingOptions.map((option) => option.id)).toEqual(["pickup-store"]);
    const result = await placeOrder(null, {
      customer: { name: "Shipping Test", email: `${prefix}@example.com` },
      shippingAddress: pickupAddress,
      shippingOptionId: "pickup-store",
      paymentMethod: "PIX",
    });
    const order = await prisma.order.findUniqueOrThrow({ where: { id: result.orderId } });
    expect(order.shippingServiceId).toBe("pickup-store");
    expect(Number(order.shippingTotal)).toBe(0);
  });
});
