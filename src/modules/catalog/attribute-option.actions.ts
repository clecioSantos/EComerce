"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import { slugify } from "@/lib/slug";
import type { AttributeValueDTO } from "@/modules/products/types";

export async function addAttributeOption(
  input: unknown,
): Promise<{ ok: true; option: AttributeValueDTO } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const parsed = z
      .object({
        attributeId: z.string().min(1),
        value: z
          .string()
          .trim()
          .min(1, "Informe o nome da opção.")
          .max(120, "Use até 120 caracteres."),
      })
      .safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
    const { attributeId, value } = parsed.data;
    const slug = slugify(value);
    if (!slug) return { ok: false, error: "Informe uma opção com letras ou números." };
    const attribute = await prisma.productAttribute.findUnique({
      where: { id: attributeId },
      select: { id: true, type: true },
    });
    if (!attribute) return { ok: false, error: "Característica não encontrada." };
    if (!["SELECT", "MULTI_SELECT", "COLOR"].includes(attribute.type))
      return { ok: false, error: "Esta característica não utiliza opções cadastradas." };
    const last = await prisma.productAttributeValue.aggregate({
      where: { attributeId },
      _max: { position: true },
    });
    // An atomic upsert reuses an existing spelling/slug and concurrent additions.
    const option = await prisma.productAttributeValue.upsert({
      where: { attributeId_slug: { attributeId, slug } },
      create: { attributeId, value, slug, position: (last._max.position ?? -1) + 1 },
      update: {},
      select: { id: true, attributeId: true, value: true, slug: true, position: true },
    });
    revalidatePath("/admin/atributos");
    revalidatePath("/admin/produtos", "layout");
    return { ok: true, option };
  } catch {
    return {
      ok: false,
      error:
        "Não foi possível adicionar a opção. Verifique sua sessão e tente novamente.",
    };
  }
}
