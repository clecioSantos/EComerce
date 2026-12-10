"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { OrderStatus } from "@/generated/prisma/enums";
import { requireAdmin } from "@/lib/auth/dal";
import { saveProductImage } from "@/lib/product-image-storage";
import { persistProductGallery } from "@/modules/products/product-image-upload";
import { safelyDeleteUnusedProductImages } from "@/modules/products/product-image.service";
import {
  createAttribute,
  updateAttribute,
  deleteAttribute,
  createProductType,
  updateProductType,
  deleteProductType,
} from "@/modules/catalog/product-type.service";
import {
  createCategory,
  createCategorySchema,
  updateCategory,
  updateCategorySchema,
  deleteCategory,
} from "@/modules/categories/category.service";
import { applyInventoryMovement, updateInventoryValues } from "@/modules/inventory/inventory.service";
import { updateOrderStatus } from "@/modules/orders/order.service";
import { refundOrder } from "@/modules/payments/payment.service";
import {
  createAttributeSchema,
  createProductSchema,
  createProductTypeSchema,
  updateProductSchema,
  variantLogisticsSchema,
  type CreateProductInput,
  type CreateProductTypeInput,
} from "@/modules/products/schemas";
import {
  createProduct,
  deleteProduct,
  updateProduct,
  updateProductStatus,
  updateVariantLogistics,
} from "@/modules/products/product.service";
import {
  createCoupon,
  updateCoupon,
  deleteCoupon,
  createPromotion,
  deletePromotion,
  updatePromotion,
} from "@/modules/promotions/promotion.service";
import { createCouponSchema, createPromotionSchema } from "@/modules/promotions/schemas";
import { storeSettingsSchema } from "@/modules/shipping/schemas";
import { upsertStoreSettings } from "@/modules/settings/store-settings.service";

export interface AdminActionResult {
  ok: boolean;
  error?: string;
  id?: string;
}

async function guard(): Promise<string | null> {
  try {
    await requireAdmin();
    return null;
  } catch {
    return "Acesso restrito a administradores.";
  }
}

function productErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof z.ZodError) {
    const issue = error.issues[0];
    if (!issue) return fallback;
    const variantIndex = issue.path[0] === "variants" ? issue.path[1] : undefined;
    return typeof variantIndex === "number"
      ? `Variação ${variantIndex + 1}: ${issue.message}`
      : issue.message;
  }
  return error instanceof Error ? error.message : fallback;
}

export async function createProductAction(
  input: CreateProductInput,
  imageData?: FormData,
): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  let uploaded: string[] = [];
  try {
    const parsed = createProductSchema.parse(input);
    const file = imageData?.get("image");
    if (file instanceof File && parsed.images.length) throw new Error("Envie a galeria ou a foto individual, uma opção por vez.");
    if (file instanceof File) {
      const url = await saveProductImage(file);
      uploaded.push(url);
      parsed.images = [
        {
          url,
          alt: parsed.name,
          position: 0,
          isPrimary: true,
          variantSku: null,
        },
      ];
    }
    parsed.images = await persistProductGallery(parsed.images, imageData, uploaded);
    const product = await createProduct(parsed);
    uploaded = [];
    revalidatePath("/admin/produtos");
    revalidatePath("/produtos");
    return { ok: true, id: product.id };
  } catch (error) {
    if (uploaded.length) await safelyDeleteUnusedProductImages(uploaded);
    return {
      ok: false,
      error: productErrorMessage(error, "Erro ao criar produto."),
    };
  }
}

export async function toggleProductStatusAction(
  id: string,
  status: "DRAFT" | "ACTIVE" | "ARCHIVED",
): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  try {
    await updateProductStatus(id, status);
    revalidatePath("/admin/produtos");
    revalidatePath("/produtos");
    return { ok: true };
  } catch {
    return { ok: false, error: "Erro ao atualizar produto." };
  }
}

export async function updateProductAction(
  input: unknown,
  imageData?: FormData,
): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  let uploaded: string[] = [];
  try {
    const parsed = updateProductSchema.parse(input);
    const file = imageData?.get("image");
    if (file instanceof File && parsed.images !== undefined) throw new Error("Envie a galeria ou a foto individual, uma opção por vez.");
    if (file instanceof File) {
      const url = await saveProductImage(file);
      uploaded.push(url);
      parsed.primaryImageUrl = url;
    }
    if (parsed.images !== undefined)
      parsed.images = await persistProductGallery(parsed.images, imageData, uploaded);
    await updateProduct(parsed);
    uploaded = [];
    revalidatePath("/admin/produtos");
    revalidatePath("/produtos");
    return { ok: true, id: parsed.id };
  } catch (error) {
    if (uploaded.length) await safelyDeleteUnusedProductImages(uploaded);
    return {
      ok: false,
      error: productErrorMessage(error, "Erro ao atualizar produto."),
    };
  }
}

export async function deleteProductAction(id: string): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  try {
    await deleteProduct(id);
    revalidatePath("/admin/produtos");
    revalidatePath("/produtos");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Erro ao excluir produto.",
    };
  }
}

export async function createCategoryAction(input: unknown): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  try {
    const parsed = createCategorySchema.parse(input);
    const category = await createCategory(parsed);
    revalidatePath("/admin/categorias");
    return { ok: true, id: category.id };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Erro ao criar categoria.",
    };
  }
}

export async function updateCategoryAction(input: unknown): Promise<AdminActionResult> {
  const denied = await guard(); if (denied) return { ok: false, error: denied };
  try {
    const parsed = updateCategorySchema.parse(input); await updateCategory(parsed);
    revalidatePath("/admin/categorias"); revalidatePath("/produtos"); revalidatePath("/");
    return { ok: true, id: parsed.id };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Erro ao atualizar categoria." }; }
}

export async function deleteCategoryAction(id: string): Promise<AdminActionResult> {
  const denied = await guard(); if (denied) return { ok: false, error: denied };
  try {
    await deleteCategory(z.string().min(1).parse(id));
    revalidatePath("/admin/categorias"); revalidatePath("/produtos"); revalidatePath("/");
    return { ok: true };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Erro ao excluir categoria." }; }
}

export async function createProductTypeAction(
  input: CreateProductTypeInput,
): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  try {
    const parsed = createProductTypeSchema.parse(input);
    const productType = await createProductType(parsed);
    revalidatePath("/admin/tipos");
    return { ok: true, id: productType.id };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Erro ao criar tipo de produto.",
    };
  }
}

export async function updateProductTypeAction(input: unknown): Promise<AdminActionResult> {
  const denied = await guard(); if (denied) return { ok: false, error: denied };
  try {
    const parsed = z.object({
      id: z.string().min(1), name: z.string().min(2).max(80),
      description: z.string().max(300).optional().nullable(),
      icon: z.string().max(40).optional().nullable(), isActive: z.boolean(),
    }).parse(input);
    await updateProductType(parsed.id, parsed);
    revalidatePath("/admin/tipos"); revalidatePath("/admin/produtos"); revalidatePath("/produtos");
    return { ok: true, id: parsed.id };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Erro ao atualizar tipo de produto." }; }
}

export async function deleteProductTypeAction(id: string): Promise<AdminActionResult> {
  const denied = await guard(); if (denied) return { ok: false, error: denied };
  try {
    await deleteProductType(z.string().min(1).parse(id));
    revalidatePath("/admin/tipos"); revalidatePath("/admin/produtos");
    return { ok: true };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Erro ao excluir tipo de produto." }; }
}

export async function createAttributeAction(input: unknown): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  try {
    const parsed = createAttributeSchema.parse(input);
    const attribute = await createAttribute(parsed);
    revalidatePath("/admin/atributos");
    return { ok: true, id: attribute.id };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Erro ao criar atributo.",
    };
  }
}

export async function updateAttributeAction(input: unknown): Promise<AdminActionResult> {
  const denied = await guard(); if (denied) return { ok: false, error: denied };
  try {
    const parsed = z.object({
      id: z.string().min(1), productTypeId: z.string().min(1), name: z.string().min(1).max(80),
      type: z.enum(["TEXT","NUMBER","BOOLEAN","SELECT","MULTI_SELECT","DATE","COLOR","RANGE","DIMENSION"]),
      isRequired: z.boolean(), allowMultiple: z.boolean(), isFilterable: z.boolean(),
      isVariantDefining: z.boolean(), values: z.array(z.string().min(1).max(120)),
    }).parse(input);
    await updateAttribute(parsed.id, parsed);
    revalidatePath("/admin/atributos"); revalidatePath("/admin/produtos"); revalidatePath("/produtos");
    return { ok: true, id: parsed.id };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Erro ao atualizar atributo." }; }
}

export async function deleteAttributeAction(id: string): Promise<AdminActionResult> {
  const denied = await guard(); if (denied) return { ok: false, error: denied };
  try {
    await deleteAttribute(z.string().min(1).parse(id));
    revalidatePath("/admin/atributos"); revalidatePath("/admin/produtos"); revalidatePath("/produtos");
    return { ok: true };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Erro ao excluir atributo." }; }
}

export async function createCouponAction(input: unknown): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  try {
    const parsed = createCouponSchema.parse(input);
    const coupon = await createCoupon(parsed);
    revalidatePath("/admin/cupons");
    return { ok: true, id: coupon.id };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Erro ao criar cupom.",
    };
  }
}

export async function updateCouponAction(input: unknown): Promise<AdminActionResult> {
  const denied = await guard(); if (denied) return { ok: false, error: denied };
  try {
    const { id, ...data } = (input ?? {}) as Record<string, unknown>;
    const couponId = z.string().min(1).parse(id);
    const parsed = createCouponSchema.parse(data);
    await updateCoupon(couponId, parsed);
    revalidatePromotions();
    return { ok: true, id: couponId };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Erro ao atualizar cupom." }; }
}

export async function deleteCouponAction(id: string): Promise<AdminActionResult> {
  const denied = await guard(); if (denied) return { ok: false, error: denied };
  try {
    await deleteCoupon(z.string().min(1).parse(id));
    revalidatePromotions();
    return { ok: true };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Erro ao excluir cupom." }; }
}

function revalidatePromotions() {
  revalidatePath("/admin/promocoes");
  revalidatePath("/admin/cupons");
  revalidatePath("/produtos");
  revalidatePath("/carrinho");
  revalidatePath("/checkout");
}

export async function createPromotionAction(input: unknown): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  try {
    const parsed = createPromotionSchema.parse(input);
    const promotion = await createPromotion(parsed);
    revalidatePromotions();
    return { ok: true, id: promotion.id };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Erro ao criar promoção.",
    };
  }
}

export async function updatePromotionAction(input: unknown): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  try {
    const { id, ...data } = (input ?? {}) as Record<string, unknown>;
    const promotionId = z.string().min(1).parse(id);
    const parsed = createPromotionSchema.parse(data);
    await updatePromotion(promotionId, parsed);
    revalidatePromotions();
    return { ok: true, id: promotionId };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Erro ao atualizar promoção.",
    };
  }
}

export async function togglePromotionActiveAction(
  id: string,
  isActive: boolean,
): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  try {
    await updatePromotion(id, { isActive });
    revalidatePromotions();
    return { ok: true, id };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Erro ao atualizar promoção.",
    };
  }
}

export async function deletePromotionAction(id: string): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  try {
    await deletePromotion(id);
    revalidatePromotions();
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Erro ao excluir promoção.",
    };
  }
}

export async function updateOrderStatusAction(
  orderId: string,
  status: OrderStatus,
): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  try {
    if (status === "REFUNDED") {
      await refundOrder(orderId, "Reembolso administrativo");
    } else {
      await updateOrderStatus(orderId, status);
    }
    revalidatePath("/admin/pedidos");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Erro ao atualizar pedido.",
    };
  }
}

export async function adjustInventoryAction(input: {
  variantId: string;
  quantity: number;
  reason?: string;
}): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  try {
    await applyInventoryMovement({
      variantId: input.variantId,
      type: "ADJUSTMENT",
      quantity: input.quantity,
      reason: input.reason ?? "Ajuste manual (admin)",
    });
    revalidatePath("/admin/estoque");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Erro ao ajustar estoque.",
    };
  }
}


const inventoryValuesSchema = z.object({
  variantId: z.string().min(1),
  quantityOnHand: z.number().int().nonnegative(),
  quantityReserved: z.number().int().nonnegative(),
  quantityOnConditional: z.number().int().nonnegative(),
  quantityQuarantined: z.number().int().nonnegative(),
  reorderLevel: z.number().int().nonnegative(),
  allowBackorder: z.boolean(),
});

export async function updateInventoryValuesAction(input: unknown): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  try {
    const parsed = inventoryValuesSchema.parse(input);
    await updateInventoryValues(parsed);
    revalidatePath("/admin/estoque");
    revalidatePath("/produtos");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Erro ao salvar o estoque.",
    };
  }
}

export async function updateVariantLogisticsAction(
  input: unknown,
): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  try {
    const parsed = variantLogisticsSchema.parse(input);
    await updateVariantLogistics(parsed);
    revalidatePath("/admin/estoque");
    revalidatePath("/admin/produtos");
    revalidatePath("/checkout");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Erro ao salvar os dados de envio.",
    };
  }
}

export async function updateStoreSettingsAction(
  input: unknown,
): Promise<AdminActionResult> {
  const denied = await guard();
  if (denied) return { ok: false, error: denied };
  try {
    const parsed = storeSettingsSchema.parse(input);
    await upsertStoreSettings(parsed);
    revalidatePath("/admin/configuracoes");
    revalidatePath("/checkout");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Erro ao salvar as configurações da loja.",
    };
  }
}
