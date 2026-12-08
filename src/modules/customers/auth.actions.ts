"use server";

import { AuthError } from "next-auth";
import { revalidatePath } from "next/cache";

import { signIn, signOut } from "@/auth";
import { headers } from "next/headers";
import { EmailNotVerifiedError } from "@/lib/auth/errors";
import { googleConfigured, safeAuthRedirect } from "@/lib/auth/options";
import {
  allowEmailAuthRequest,
  EmailAuthError,
  registerPendingCustomer,
} from "./email-auth.service";
import { prisma } from "@/lib/db/prisma";
import { mergeGuestCartIntoUserCart, readCartToken } from "@/modules/cart/cart.service";

import { loginSchema, registerCustomerSchema } from "./schemas";

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  needsVerification?: boolean;
}

async function mergeGuestCart(email: string) {
  const token = await readCartToken();
  if (!token) return;
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
    select: { id: true },
  });
  if (!user) return;
  await mergeGuestCartIntoUserCart(user.id, token);
}

export async function loginAction(input: {
  email: string;
  password: string;
}): Promise<AuthActionResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Informe e-mail e senha válidos." };
  }

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirect: false,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      if (error instanceof EmailNotVerifiedError)
        return {
          ok: false,
          needsVerification: true,
          error:
            "Confirme seu e-mail antes de entrar. Você pode solicitar um novo link de confirmação.",
        };
      return { ok: false, error: "E-mail ou senha inválidos." };
    }
    throw error;
  }

  await mergeGuestCart(parsed.data.email);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function registerAction(input: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthActionResult> {
  const parsed = registerCustomerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Verifique os dados informados." };
  }

  try {
    const h = await headers();
    if (
      !(await allowEmailAuthRequest(
        h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown",
      ))
    )
      return {
        ok: false,
        error: "Muitas solicitações. Aguarde alguns minutos e tente novamente.",
      };
    await registerPendingCustomer(parsed.data);
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof EmailAuthError
          ? error.message
          : "Não foi possível criar a conta. Tente novamente.",
    };
  }
  return { ok: true, needsVerification: true };
}

export async function googleSignInAction(callbackUrl?: string) {
  if (!googleConfigured())
    return { error: "O acesso com Google está indisponível no momento." };
  await signIn("google", { redirectTo: safeAuthRedirect(callbackUrl) });
}

export async function logoutAction(): Promise<AuthActionResult> {
  await signOut({ redirect: false });
  revalidatePath("/", "layout");
  return { ok: true };
}
