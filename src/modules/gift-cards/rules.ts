import { z } from "zod";

// Monetary values are integer cents throughout this module.
const cents = z.number().int().min(100).max(10000000);
export const giftCardSettingsSchema = z
  .object({
    enabled: z.boolean(),
    amounts: z
      .array(cents)
      .max(30)
      .transform((values) => [...new Set(values)].sort((a, b) => a - b)),
    allowCustomAmount: z.boolean(),
    minAmount: cents,
    maxAmount: cents,
  })
  .superRefine((value, ctx) => {
    if (value.minAmount > value.maxAmount) {
      ctx.addIssue({
        code: "custom",
        message: "O mínimo não pode superar o máximo.",
        path: ["minAmount"],
      });
    }
    if (value.enabled && !value.amounts.length && !value.allowCustomAmount) {
      ctx.addIssue({
        code: "custom",
        message: "Cadastre um valor ou permita um valor personalizado.",
        path: ["amounts"],
      });
    }
  });

export type GiftCardSettingsInput = z.infer<typeof giftCardSettingsSchema>;
export const defaultGiftCardSettings: GiftCardSettingsInput = {
  enabled: false,
  amounts: [5000, 10000, 20000],
  allowCustomAmount: false,
  minAmount: 1000,
  maxAmount: 500000,
};

export function validateGiftCardAmount(amount: number, settings: GiftCardSettingsInput) {
  if (!settings.enabled)
    throw new Error("A venda de cartões de presente está desativada.");
  if (!cents.safeParse(amount).success)
    throw new Error("Informe um valor válido em reais, com até duas casas decimais.");
  if (settings.amounts.includes(amount)) return;
  if (!settings.allowCustomAmount)
    throw new Error("Escolha um dos valores de cartão disponíveis.");
  if (amount < settings.minAmount || amount > settings.maxAmount) {
    throw new Error("O valor personalizado está fora dos limites permitidos pela loja.");
  }
}

export const giftCardTokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const giftCardShortCodeSchema = z.string().regex(/^[A-HJ-NP-Z2-9]{10}$/);
export const giftCardCheckoutCodeSchema = z
  .string()
  .max(600)
  .transform(normalizeGiftCardCode)
  .refine((value) => value !== "", "Informe o código do cartão de presente.");
export const purchaseGiftCardSchema = z.object({
  amount: cents,
  issueKey: z.string().uuid(),
});

export const manualGiftCardSchema = purchaseGiftCardSchema.extend({
  paymentReference: z.string().trim().max(200).default(""),
});

export function isGiftCardOrder(metadata: unknown): boolean {
  return (
    !!metadata &&
    typeof metadata === "object" &&
    "kind" in metadata &&
    metadata.kind === "gift_card"
  );
}

export function effectiveGiftCardStatus(card: {
  status: keyof typeof GIFT_CARD_STATUS_LABELS;
  order?: { status: string; paymentStatus: string } | null;
}) {
  if (card.status === "USED" || card.status === "VOID") return card.status;
  if (
    card.order &&
    (["CANCELED", "EXPIRED", "REFUNDED"].includes(card.order.status) ||
      ["FAILED", "CANCELED", "REFUNDED"].includes(card.order.paymentStatus))
  )
    return "VOID";
  if (
    card.status === "ACTIVE" &&
    card.order &&
    (card.order.paymentStatus !== "PAID" ||
      !["PAID", "PROCESSING", "SHIPPED", "DELIVERED"].includes(card.order.status))
  )
    return "PENDING";
  return card.status;
}
export const GIFT_CARD_STATUS_LABELS = {
  PENDING: "Aguardando pagamento",
  ACTIVE: "Válido - ainda não utilizado",
  RESERVED: "Reservado em compra online",
  USED: "Já utilizado",
  VOID: "Cancelado / inválido",
} as const;

export function parseReais(value: string): number {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return NaN;
  return Math.round(Number(normalized) * 100);
}

export function giftCardDeduction(
  total: number,
  amountInCents: number,
  excludedAmount = 0,
) {
  const deduction = Math.min(
    Math.max(0, Math.round((total - excludedAmount) * 100)),
    amountInCents,
  );
  return {
    discount: deduction / 100,
    total: (Math.round(total * 100) - deduction) / 100,
  };
}

export function giftCardsPurchaseTotal(
  items: { giftCardAmount?: number; quantity: number }[],
) {
  return (
    items.reduce((sum, item) => sum + (item.giftCardAmount ?? 0) * item.quantity, 0) / 100
  );
}

export function isGiftCardItem(metadata: unknown): boolean {
  return isGiftCardOrder(metadata);
}

export function orderHasGiftCards(metadata: unknown): boolean {
  return (
    isGiftCardOrder(metadata) ||
    (!!metadata &&
      typeof metadata === "object" &&
      "hasGiftCards" in metadata &&
      metadata.hasGiftCards === true)
  );
}

export function normalizeGiftCardCode(value: string): string {
  const code = value.trim();
  const compact = code.replace(/[\s-]/g, "").toUpperCase();
  if (giftCardShortCodeSchema.safeParse(compact).success) return compact;
  if (giftCardTokenSchema.safeParse(code.toLowerCase()).success)
    return code.toLowerCase();
  try {
    const parts = new URL(code).pathname.split("/").filter(Boolean);
    return parts.length === 2 &&
      parts[0] === "cartao-presente" &&
      giftCardTokenSchema.safeParse(parts[1]).success
      ? parts[1]
      : "";
  } catch {
    return "";
  }
}
