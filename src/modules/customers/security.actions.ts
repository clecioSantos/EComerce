"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { getCurrentUser } from "@/lib/auth/dal";
import {
  AccountSecurityError,
  changeOwnPassword,
  promoteCustomer,
} from "./security.service";

type SecurityActionResult = { ok: true } | { ok: false; error: string };

function failure(error: unknown): SecurityActionResult {
  return {
    ok: false,
    error:
      error instanceof AccountSecurityError
        ? error.message
        : error instanceof ZodError
          ? error.issues[0].message
          : "Não foi possível salvar a alteração. Tente novamente.",
  };
}

export async function changePasswordAction(
  input: unknown,
): Promise<SecurityActionResult> {
  try {
    const user = await getCurrentUser();
    if (!user) return { ok: false, error: "Entre na sua conta para alterar a senha." };
    await changeOwnPassword(user.id, input);
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function promoteCustomerAction(
  input: unknown,
): Promise<SecurityActionResult> {
  try {
    const user = await getCurrentUser();
    if (user?.role !== "ADMIN")
      return {
        ok: false,
        error: "Somente administradores podem conceder acesso administrativo.",
      };
    await promoteCustomer(user.id, input);
    revalidatePath("/admin/clientes", "layout");
    revalidatePath("/conta");
    revalidatePath("/admin");
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}
