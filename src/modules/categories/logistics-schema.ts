import { z } from "zod";

function measure(decimals: number) {
  return z.preprocess(
    (value) => {
      if (typeof value !== "string") return value;
      const text = value.trim();
      if (!text) return null;
      return /^\d+(?:[.,]\d+)?$/.test(text) ? Number(text.replace(",", ".")) : value;
    },
    z
      .number()
      .finite()
      .positive("Deve ser maior que zero")
      .min(10 ** -decimals, `Valor mínimo: ${10 ** -decimals}`)
      .max(10 ** (10 - decimals) - 10 ** -decimals)
      .refine(
        (value) =>
          Math.abs(value * 10 ** decimals - Math.round(value * 10 ** decimals)) < 0.00001,
        `Use no máximo ${decimals} casas decimais`,
      )
      .nullable()
      .optional(),
  );
}
export const categoryLogisticsShape = {
  weight: measure(3),
  height: measure(2),
  width: measure(2),
  length: measure(2),
};
export const categoryLogisticsSchema = z.object(categoryLogisticsShape);
