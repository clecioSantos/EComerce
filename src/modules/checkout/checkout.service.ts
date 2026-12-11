import "server-only";

import { prisma } from "@/lib/db/prisma";
import { logger } from "@/lib/logger";
import { getEnv } from "@/lib/env";
import { normalizePayerEmail } from "@/modules/payments/providers/mercadopago/mapper";
import { validateCardInstallments } from "@/modules/payments/installments.service";
import type { CartDTO } from "@/modules/cart/types";
import { getActiveCart, mapCart } from "@/modules/cart/cart.service";
import {
  cancelOrder,
  confirmOrderPayment,
  createOrder,
} from "@/modules/orders/order.service";
import type { CheckoutOrderInput } from "@/modules/orders/schemas";
import {
  getLatestPaymentIntent,
  initiatePayment,
} from "@/modules/payments/payment.service";
import type { PaymentIntent, PaymentMethodKind } from "@/modules/payments/types";
import {
  calculatePricing,
  roundMoney,
  type CouponRule,
  type PricingLineInput,
  type PricingResult,
  type PromotionRule,
} from "@/modules/pricing/engine";
import {
  getActivePromotionRules,
  toCouponRule,
  validateCouponForCart,
} from "@/modules/promotions/promotion.service";
import {
  quoteShippingForItems,
  buildResolvedShippingItems,
} from "@/modules/shipping/quote.service";
import { friendlyShippingMessage } from "@/modules/shipping/errors";
import type { ShippingItem, ShippingOption } from "@/modules/shipping/types";

import { computeRequestHash } from "./idempotency";
import { checkoutGiftCard } from "@/modules/gift-cards/redemption.service";
import { giftCardDeduction, giftCardsPurchaseTotal } from "@/modules/gift-cards/rules";

export interface CheckoutContext {
  assistedSaleId: string | null;
  assistedOrderId: string | null;
  cartId: string;
  cart: CartDTO;
  lines: PricingLineInput[];
  shippingItems: ShippingItem[];
  promotions: PromotionRule[];
}

async function loadContext(userId?: string | null): Promise<CheckoutContext | null> {
  const rawCart = await getActiveCart(userId);
  if (!rawCart || (rawCart.items.length === 0 && !rawCart.giftCardItems?.length))
    return null;

  // O include do carrinho já traz o produto (basePrice/categoryId) e a variante
  // (dados logísticos), evitando queries extras.
  const cart = mapCart(rawCart);
  const shippingItems = await buildResolvedShippingItems(rawCart.items);

  const lines: PricingLineInput[] = rawCart.items.map((item) => {
    const unitPrice =
      item.variant.price == null
        ? Number(item.product.basePrice)
        : Number(item.variant.price);
    return {
      id: item.id,
      productId: item.productId,
      categoryId: item.product.categoryId ?? null,
      unitPrice,
      quantity: item.quantity,
    };
  });

  const promotions = await getActivePromotionRules();

  return {
    cartId: rawCart.id,
    cart,
    lines,
    shippingItems,
    promotions,
    assistedSaleId: rawCart.assistedSale?.id ?? null,
    assistedOrderId:
      rawCart.assistedSale?.status === "CONVERTED"
        ? rawCart.assistedSale.convertedOrderId
        : null,
  };
}

export interface CheckoutSummary {
  cart: CartDTO;
  pricing: PricingResult;
  shippingOptions: ShippingOption[];
  selectedShipping: ShippingOption | null;
  /** Mensagem amigável quando a cotação de frete falha (a página não quebra). */
  shippingError: string | null;
  coupon: { code: string; rule: CouponRule } | null;
}

async function buildSummary(
  context: CheckoutContext,
  userId: string | null | undefined,
  options: {
    couponCode?: string | null;
    shippingOptionId?: string | null;
    destinationPostalCode?: string | null;
    /** Na página de resumo, falhas de frete não interrompem a renderização. */
    tolerateShippingError?: boolean;
  } = {},
): Promise<CheckoutSummary> {
  const { cart, lines, promotions, shippingItems } = context;

  let coupon: { code: string; rule: CouponRule } | null = null;
  if (options.couponCode && lines.length > 0) {
    const validation = await validateCouponForCart(
      options.couponCode,
      roundMoney(cart.subtotal - giftCardsPurchaseTotal(cart.items)),
      userId,
    );
    if (validation.valid && validation.coupon) {
      coupon = {
        code: validation.coupon.code,
        rule: toCouponRule(validation.coupon),
      };
    }
  }

  const basePricing = calculatePricing({
    lines,
    promotions,
    coupon: coupon?.rule ?? null,
    shippingCost: 0,
  });

  let shippingOptions: ShippingOption[] = [];
  let shippingError: string | null = null;
  try {
    shippingOptions =
      lines.length === 0
        ? [{ id: "digital", provider: "digital", label: "Entrega digital", price: 0 }]
        : await quoteShippingForItems({
            items: shippingItems,
            subtotal: basePricing.subtotal,
            destinationPostalCode: options.destinationPostalCode ?? null,
          });
  } catch (error) {
    if (!options.tolerateShippingError) throw error;
    shippingError = friendlyShippingMessage(error);
    logger.error({
      event: "CHECKOUT_SHIPPING_QUOTE_FAILED",
      error: error instanceof Error ? error.message : String(error),
    });
  }

  // Não seleciona automaticamente: o cliente precisa escolher explicitamente
  // uma opção antes de finalizar.
  const selectedShipping =
    shippingOptions.find(
      (option) =>
        option.id === (lines.length === 0 ? "digital" : options.shippingOptionId),
    ) ?? null;

  const pricing = calculatePricing({
    lines,
    promotions,
    coupon: coupon?.rule ?? null,
    shippingCost: selectedShipping?.price ?? 0,
  });
  const giftTotal = giftCardsPurchaseTotal(cart.items);
  pricing.subtotal = roundMoney(pricing.subtotal + giftTotal);
  pricing.grandTotal = roundMoney(pricing.grandTotal + giftTotal);

  return {
    cart,
    pricing,
    shippingOptions,
    selectedShipping,
    shippingError,
    coupon,
  };
}

export async function getCheckoutSummary(
  userId: string | null | undefined,
  options: {
    couponCode?: string | null;
    shippingOptionId?: string | null;
    destinationPostalCode?: string | null;
  } = {},
): Promise<CheckoutSummary | null> {
  const context = await loadContext(userId);
  if (!context) return null;
  return buildSummary(context, userId, { ...options, tolerateShippingError: true });
}

export interface PaymentResult {
  id: string;
  providerPaymentId: string;
  status: string;
  method: string;
  qrCode?: string;
  qrCodeBase64?: string;
  ticketUrl?: string;
  expiresAt?: string;
  /** Payload (completo) enviado ao Mercado Pago — para debug no navegador. */
  mpRequest?: unknown;
  /** Resposta (completa) do Mercado Pago — para debug no navegador. */
  mpResponse?: unknown;
}

export interface PlaceOrderResult {
  orderId: string;
  orderNumber: string;
  paymentStatus: string;
  checkoutUrl?: string;
  payment?: PaymentResult | null;
}

function toPaymentResult(paymentId: string, intent: PaymentIntent): PaymentResult {
  return {
    id: paymentId,
    providerPaymentId: intent.providerPaymentId,
    status: intent.status,
    method: intent.method,
    qrCode: intent.qrCode,
    qrCodeBase64: intent.qrCodeBase64,
    ticketUrl: intent.ticketUrl,
    expiresAt: intent.expiresAt,
    mpRequest: intent.requestPayload,
    mpResponse: intent.raw,
  };
}

export async function placeOrder(
  userId: string | null | undefined,
  input: CheckoutOrderInput,
): Promise<PlaceOrderResult> {
  const context = await loadContext(userId);
  if (!context) throw new Error("Carrinho vazio.");
  if (context.assistedOrderId) {
    if (input.giftCardCode)
      throw new Error(
        "Este pedido assistido já foi fechado. Use o cartão de presente em uma nova compra pelo carrinho ou apresente-o na loja.",
      );
    const existing = await prisma.order.findFirstOrThrow({
      where: { id: context.assistedOrderId, userId: userId ?? "" },
    });
    const latest = await getLatestPaymentIntent(existing.id);
    return {
      orderId: existing.id,
      orderNumber: existing.number,
      paymentStatus: latest?.payment.status ?? existing.paymentStatus,
      payment: latest ? toPaymentResult(latest.payment.id, latest.intent) : null,
    };
  }
  if (context.lines.length && !input.shippingAddress)
    throw new Error("Informe o endereço de entrega.");

  const summary = await buildSummary(context, userId, {
    couponCode: input.couponCode,
    shippingOptionId: input.shippingOptionId,
    destinationPostalCode: input.shippingAddress?.postalCode,
  });
  if (!summary.selectedShipping) throw new Error("Selecione uma opção de frete.");

  // O e-mail do pagador deve ser o do comprador autenticado (o mesmo do login),
  // nunca um valor arbitrário vindo do formulário.
  const user = userId
    ? await prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { email: true, name: true },
      })
    : null;

  const customer = {
    name: user?.name?.trim() || input.customer.name,
    email: user?.email ?? input.customer.email,
    phone: input.customer.phone ?? null,
  };

  // Fail before creating an order or reserving stock for a known invalid payer.
  if (getEnv().PAYMENT_PROVIDER === "mercadopago") {
    customer.email = normalizePayerEmail(customer.email);
  }

  const discountById = new Map(
    summary.pricing.lines.map((line) => [line.id, line.discount]),
  );

  const orderLines = context.cart.items.map((item) => ({
    ...(item.giftCardAmount != null
      ? { giftCardAmount: item.giftCardAmount, cartItemId: item.id }
      : {}),
    productId: item.productId,
    variantId: item.variantId,
    productName: item.productName,
    variantName:
      item.variantName ??
      item.attributes.map((attribute) => attribute.value).join(" / ") ??
      null,
    sku: item.sku,
    unitPrice: item.unitPrice,
    quantity: item.quantity,
    discount: discountById.get(item.id) ?? 0,
    attributesSnapshot: item.attributes,
    imageUrl: item.image,
  }));

  const selected = summary.selectedShipping;
  const giftCard = input.giftCardCode
    ? await checkoutGiftCard(input.giftCardCode, input.idempotencyKey)
    : null;
  const payable = giftCard
    ? giftCardDeduction(
        summary.pricing.grandTotal,
        giftCard.amount,
        giftCardsPurchaseTotal(context.cart.items),
      )
    : { discount: 0, total: summary.pricing.grandTotal };
  if (giftCard && payable.discount <= 0)
    throw new Error("Este pedido não tem valor a pagar com cartão de presente.");

  // Interest and installments apply only to the remainder after the gift card.
  const installment =
    payable.total > 0 &&
    input.paymentMethod === "CREDIT_CARD" &&
    getEnv().PAYMENT_PROVIDER === "mercadopago"
      ? await validateCardInstallments(payable.total, input.card ?? { token: "" }, userId)
      : null;
  const chargeAmount = installment?.chargeAmount ?? payable.total;

  const requestHash = computeRequestHash({
    userId: userId ?? null,
    customer: {
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
    },
    shippingAddress: input.shippingAddress,
    shippingOptionId: selected.id,
    paymentMethod: input.paymentMethod,
    couponCode: summary.coupon?.code ?? null,
    giftCardCode: input.giftCardCode ?? null,
    items: orderLines.map((line) => ({
      variantId: line.variantId,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
    })),
    totals: { grandTotal: chargeAmount },
    installment,
  });

  // Idempotência: se a chave já produziu um pedido, devolve-o sem repetir efeitos.
  if (input.idempotencyKey) {
    const existing = await prisma.order.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: { items: true },
    });
    if (existing) {
      if (existing.requestHash && existing.requestHash !== requestHash) {
        throw new Error("Idempotency-Key reutilizada com um payload diferente.");
      }
      const latest = await getLatestPaymentIntent(existing.id);
      return {
        orderId: existing.id,
        orderNumber: existing.number,
        paymentStatus: latest?.payment.status ?? existing.paymentStatus,
        payment: latest ? toPaymentResult(latest.payment.id, latest.intent) : null,
      };
    }
  }

  const order = await createOrder({
    assistedSaleId: context.assistedSaleId,
    userId: userId ?? null,
    customer,
    shippingAddress: input.shippingAddress,
    billingAddress: input.billingAddress ?? null,
    lines: orderLines,
    totals: {
      subtotal: summary.pricing.subtotal,
      discountTotal: summary.pricing.discountTotal,
      shippingTotal: roundMoney(
        summary.pricing.shippingCost - summary.pricing.shippingDiscount,
      ),
      taxTotal: 0,
      financingTotal: installment?.surchargeAmount ?? 0,
      grandTotal: chargeAmount,
      currency: context.cart.currency,
    },
    shipping: {
      provider: selected.provider,
      method: selected.label,
      serviceId: selected.id,
      company: selected.companyName ?? null,
      estimatedDaysMin: selected.estimatedDaysMin ?? null,
      estimatedDaysMax: selected.estimatedDaysMax ?? null,
      snapshot: selected,
    },
    coupon: summary.coupon
      ? {
          id: await resolveCouponId(summary.coupon.code),
          code: summary.coupon.code,
        }
      : null,
    cartId: context.cartId,
    notes: input.notes ?? null,
    idempotencyKey: input.idempotencyKey ?? null,
    requestHash,
    giftCard: giftCard ? { token: giftCard.token, discount: payable.discount } : null,
    paymentTerms: installment
      ? { ...installment, issuerId: installment.issuerId ?? null }
      : undefined,
  });

  if (Number(order.grandTotal) === 0) {
    await confirmOrderPayment(order.id);
    return {
      orderId: order.id,
      orderNumber: order.number,
      paymentStatus: "PAID",
      payment: null,
    };
  }

  // Concorrência: se o pedido já tem pagamento (criado por uma requisição
  // concorrente com a mesma chave), não criamos outro.
  const existingPayment = await prisma.payment.findFirst({
    where: { orderId: order.id },
    orderBy: { createdAt: "desc" },
  });
  if (existingPayment) {
    const latest = await getLatestPaymentIntent(order.id);
    return {
      orderId: order.id,
      orderNumber: order.number,
      paymentStatus: existingPayment.status,
      payment: latest ? toPaymentResult(latest.payment.id, latest.intent) : null,
    };
  }

  const { payment, intent } = await initiatePayment({
    orderId: order.id,
    amount: chargeAmount,
    currency: context.cart.currency,
    method: input.paymentMethod as PaymentMethodKind,
    customer: { name: customer.name, email: customer.email },
    card: input.card
      ? {
          token: input.card.token,
          installments: installment?.installments ?? input.card.installments,
          issuerId: installment
            ? installment.issuerId
            : (input.card.issuerId ?? undefined),
          paymentMethodId:
            installment?.paymentMethodId ?? input.card.paymentMethodId ?? undefined,
        }
      : undefined,
    payer: input.card?.identification
      ? { identification: input.card.identification }
      : undefined,
    metadata: { orderNumber: order.number },
    idempotencyKey: input.idempotencyKey ?? null,
  }).catch(async (error: unknown) => {
    // Falha ao criar o pagamento (dados inválidos, indisponibilidade...):
    // desfaz o pedido — libera o estoque reservado e não deixa a chave de
    // idempotência "presa", permitindo nova tentativa.
    await cancelOrder(order.id).catch(() => {});
    throw error;
  });

  if (intent.status === "PAID") {
    await confirmOrderPayment(order.id);
  } else if (intent.status === "FAILED" || intent.status === "CANCELED") {
    // Cartão recusado: libera o estoque reservado (o carrinho é preservado).
    await cancelOrder(order.id).catch(() => {});
  }

  return {
    orderId: order.id,
    orderNumber: order.number,
    paymentStatus: intent.status,
    checkoutUrl: intent.checkoutUrl,
    payment: toPaymentResult(payment.id, intent),
  };
}

async function resolveCouponId(code: string): Promise<string> {
  const coupon = await prisma.coupon.findUnique({
    where: { code: code.trim().toUpperCase() },
    select: { id: true },
  });
  if (!coupon) throw new Error("Cupom não encontrado.");
  return coupon.id;
}
