import "server-only";

import { cache } from "react";

import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";

/**
 * Data Access Layer — centraliza autenticação e autorização.
 * Use sempre estas funções perto da fonte de dados.
 */
const authenticatedIdentity = cache(async () => {
  const session = await auth();
  if (!session?.user?.id) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      image: true,
      role: true,
      sessionVersion: true,
    },
  });
  if (!user || user.sessionVersion !== (session.user.sessionVersion ?? 0)) return null;
  return { session, user };
});

export const getSession = cache(
  async () => (await authenticatedIdentity())?.session ?? null,
);
export const getCurrentUser = cache(
  async () => (await authenticatedIdentity())?.user ?? null,
);

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("UNAUTHENTICATED");
  }
  return user;
}

export async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user) throw new Error("UNAUTHENTICATED");
  if (user.role !== "ADMIN") throw new Error("FORBIDDEN");
  return user;
}

export async function isAdmin(): Promise<boolean> {
  const user = await getCurrentUser();
  return user?.role === "ADMIN";
}
