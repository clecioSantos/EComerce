import { z } from "zod";

export const inStoreCartSchema = z
  .object({
    items: z
      .array(
        z.object({
          variantId: z.string().min(1).max(120),
          quantity: z.number().int().min(1).max(999),
        }),
      )
      .min(1, "Adicione um produto à venda.")
      .max(50),
  })
  .superRefine(({ items }, context) => {
    if (new Set(items.map((item) => item.variantId)).size !== items.length) {
      context.addIssue({
        code: "custom",
        message: "Agrupe a quantidade de cada variante em um único item.",
        path: ["items"],
      });
    }
  });

export const inStoreSaleSchema = inStoreCartSchema.safeExtend({
  idempotencyKey: z.uuid(),
  expectedTotal: z.number().finite().min(0).max(99_999_999.99),
  customerName: z.string().trim().max(160).optional(),
  customerEmail: z.union([z.email(), z.literal("")]).optional(),
  customerPhone: z.string().trim().max(30).optional(),
  notes: z.string().trim().max(1000).optional(),
  customerContactId: z.string().max(120).optional(),
  payments: z
    .array(
      z.object({
        method: z.enum(["CASH", "PIX", "CARD", "OTHER"]),
        amount: z.number().finite().positive().max(99999999).multipleOf(0.01),
        fee: z.number().finite().min(0).max(99999999).multipleOf(0.01).optional(),
      }),
    )
    .min(1)
    .max(4)
    .optional(),
  cashTendered: z.number().finite().min(0).max(99999999).multipleOf(0.01).optional(),
});

export const cancelInStoreSaleSchema = z.object({
  orderId: z.string().min(1).max(120),
  reason: z.string().trim().min(3, "Informe o motivo do cancelamento.").max(300),
});

export type InStoreCartInput = z.infer<typeof inStoreCartSchema>;
export type InStoreSaleInput = z.infer<typeof inStoreSaleSchema>;
