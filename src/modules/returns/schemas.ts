import { z } from "zod";

export const returnQuoteSchema = z
  .object({
    orderId: z.string().min(1).max(100),
    kind: z.enum(["RETURN", "EXCHANGE"]),
    reason: z
      .string()
      .trim()
      .min(5, "Informe um motivo com pelo menos 5 caracteres.")
      .max(500),
    items: z
      .array(
        z.object({
          orderItemId: z.string().min(1),
          quantity: z.number().int().positive().max(10000),
          destination: z.enum(["AVAILABLE", "QUARANTINE"]),
        }),
      )
      .min(1, "Selecione ao menos uma peça.")
      .max(100),
    replacements: z
      .array(
        z.object({
          variantId: z.string().min(1),
          quantity: z.number().int().positive().max(10000),
        }),
      )
      .max(100)
      .default([]),
    extraRefundAmount: z
      .number()
      .finite()
      .min(0)
      .max(99999999)
      .multipleOf(0.01)
      .default(0),
    settlementMethod: z.enum(["MANUAL", "GATEWAY"]),
  })
  .superRefine((data, ctx) => {
    if (
      new Set(data.items.map((i) => i.orderItemId)).size !== data.items.length ||
      new Set(data.replacements.map((i) => i.variantId)).size !== data.replacements.length
    )
      ctx.addIssue({
        code: "custom",
        message: "Agrupe as quantidades de cada item, sem linhas repetidas.",
      });
    if ((data.kind === "EXCHANGE") !== data.replacements.length > 0)
      ctx.addIssue({
        code: "custom",
        message: "Selecione os novos produtos somente para uma troca.",
      });
  });
export const receiveReturnSchema = returnQuoteSchema.safeExtend({
  idempotencyKey: z.string().uuid(),
  expectedCredit: z.number().finite().min(0),
  expectedReplacementTotal: z.number().finite().min(0),
  receivedConfirmed: z.literal(true, {
    error: "Confirme que as peças já foram recebidas e conferidas.",
  }),
  settlementConfirmed: z.boolean().default(false),
  settlementNote: z.string().trim().max(500).default(""),
  manualMethod: z.enum(["CASH", "PIX", "CARD", "OTHER"]).default("OTHER"),
});
export type ReturnQuoteInput = z.infer<typeof returnQuoteSchema>;
export type ReceiveReturnInput = z.infer<typeof receiveReturnSchema>;

export const inspectReturnSchema = z.object({
  lineId: z.string().min(1).max(120),
  quantity: z.number().int().positive(),
  decision: z.enum(["APPROVE", "DISCARD"]),
  reason: z.string().trim().min(5).max(300),
  idempotencyKey: z.string().uuid(),
  confirmed: z.literal(true),
});
