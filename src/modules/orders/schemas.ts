import "server-only";

import { z } from "zod";

import { cepSchema } from "@/modules/shipping/schemas";
import { giftCardCheckoutCodeSchema } from "@/modules/gift-cards/rules";

export const shippingAddressSchema = z.object({
  recipient: z.string().min(2).max(120),
  line1: z.string().min(3).max(160),
  line2: z.string().max(160).optional().nullable(),
  city: z.string().min(2).max(80),
  state: z.string().min(2).max(80),
  postalCode: cepSchema,
  country: z.string().min(2).max(3).default("BR"),
  phone: z.string().max(30).optional().nullable(),
});

/**
 * E-mail mais estrito que o padrão (exige domínio com TLD), pois o Mercado
 * Pago rejeita endereços como `nome@dominio` com "payer.email must be a valid
 * email".
 */
const payerEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .refine((value) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value), {
    message: "Informe um e-mail válido (ex.: nome@dominio.com).",
  });

export const checkoutOrderSchema = z.object({
  customer: z.object({
    name: z.string().min(2).max(120),
    email: payerEmailSchema,
    phone: z.string().max(30).optional().nullable(),
  }),
  shippingAddress: shippingAddressSchema.optional().nullable(),
  billingAddress: shippingAddressSchema.optional().nullable(),
  shippingOptionId: z.string().min(1),
  paymentMethod: z.enum(["CREDIT_CARD", "PIX", "BOLETO"]).default("PIX"),
  card: z
    .object({
      token: z.string().min(1).max(512),
      installments: z.coerce.number().int().min(1).max(24).optional(),
      expectedTotal: z.number().finite().positive().max(99999999).optional(),
      expectedChargeAmount: z.number().finite().positive().max(99999999).optional(),
      expectedInstallmentAmount: z.number().finite().positive().max(99999999).optional(),
      issuerId: z.string().max(64).optional().nullable(),
      paymentMethodId: z.string().max(64).optional().nullable(),
      identification: z
        .object({
          type: z.string().min(1).max(10),
          number: z.string().min(1).max(20),
        })
        .optional()
        .nullable(),
    })
    .optional()
    .nullable(),
  couponCode: z.string().max(40).optional().nullable(),
  giftCardCode: giftCardCheckoutCodeSchema.optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  idempotencyKey: z.string().min(8).max(120).optional().nullable(),
});

export type CheckoutOrderInput = z.infer<typeof checkoutOrderSchema>;
export type ShippingAddressSnapshot = z.infer<typeof shippingAddressSchema>;

export const updateOrderStatusSchema = z.object({
  orderId: z.string().min(1),
  status: z.enum([
    "PENDING",
    "PAID",
    "PROCESSING",
    "SHIPPED",
    "DELIVERED",
    "CANCELED",
    "REFUNDED",
    "EXPIRED",
  ]),
});
