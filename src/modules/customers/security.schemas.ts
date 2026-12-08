import { z } from "zod";

export const newPasswordSchema = z
  .string()
  .min(8, "A nova senha deve ter pelo menos 8 caracteres.")
  .max(72)
  .refine(
    (value) => new TextEncoder().encode(value).length <= 72,
    "A nova senha excede o limite de 72 bytes. Use menos caracteres.",
  );

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Informe sua senha atual.").max(256),
    newPassword: newPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: "A confirmação não corresponde à nova senha.",
    path: ["confirmPassword"],
  })
  .refine((value) => value.newPassword !== value.currentPassword, {
    message: "Escolha uma senha diferente da atual.",
    path: ["newPassword"],
  });

export const promoteCustomerSchema = z.object({ userId: z.string().min(1).max(100) });
