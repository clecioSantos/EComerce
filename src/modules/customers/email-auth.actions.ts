"use server";
import { headers } from "next/headers";
import { z } from "zod";
import {
  allowEmailAuthRequest,
  confirmCustomerEmail,
  EmailAuthError,
  issueEmailLink,
  resetCustomerPassword,
} from "./email-auth.service";

type Result = { ok: true; message: string } | { ok: false; error: string };
function failure(error: unknown): Result {
  return {
    ok: false,
    error:
      error instanceof EmailAuthError
        ? error.message
        : error instanceof z.ZodError
          ? error.issues[0].message
          : "Não foi possível concluir a solicitação. Tente novamente.",
  };
}
async function permitted() {
  const h = await headers();
  return allowEmailAuthRequest(
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown",
  );
}
export async function requestAuthEmailAction(input: unknown): Promise<Result> {
  try {
    const value = z
      .object({ email: z.email().max(254), purpose: z.enum(["verify", "reset"]) })
      .parse(input);
    if (!(await permitted()))
      return {
        ok: true,
        message:
          "Se houver uma conta elegível, enviaremos um link por e-mail. Se você já solicitou, aguarde alguns minutos e confira também o spam.",
      };
    await issueEmailLink(value.email, value.purpose);
    return {
      ok: true,
      message:
        "Se houver uma conta elegível, enviaremos um link por e-mail. Confira também o spam.",
    };
  } catch (error) {
    return failure(error);
  }
}
export async function confirmEmailAction(token: string): Promise<Result> {
  try {
    await confirmCustomerEmail(token);
    return { ok: true, message: "E-mail confirmado. Você já pode entrar na sua conta." };
  } catch (error) {
    return failure(error);
  }
}
export async function resetPasswordAction(input: unknown): Promise<Result> {
  try {
    if (!(await permitted()))
      return {
        ok: false,
        error: "Muitas tentativas. Aguarde alguns minutos e tente novamente.",
      };
    await resetCustomerPassword(input);
    return { ok: true, message: "Senha redefinida. Entre com sua nova senha." };
  } catch (error) {
    return failure(error);
  }
}
