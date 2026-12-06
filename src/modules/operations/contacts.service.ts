import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { PUBLIC_STOREFRONT_STORE_ID as STORE } from "@/modules/settings/appearance";

export async function contactForSale(
  tx: Prisma.TransactionClient,
  input: {
    name: string;
    email?: string | null;
    phone?: string | null;
    userId?: string | null;
    contactId?: string | null;
  },
) {
  if (input.contactId)
    return tx.customerContact.findFirstOrThrow({
      where: { id: input.contactId, storeId: STORE },
    });
  const email = input.email?.trim().toLowerCase() || null,
    phone = input.phone?.replace(/\D/g, "") || null;
  if (!email && !phone && !input.userId) return null;
  const identity = email
    ? `email:${email}`
    : input.userId
      ? `user:${input.userId}`
      : `phone:${phone}:${input.name.trim().toLocaleLowerCase("pt-BR")}`;
  const lookupKey = createHash("sha256").update(identity).digest("hex");
  return tx.customerContact.upsert({
    where: { storeId_lookupKey: { storeId: STORE, lookupKey } },
    create: {
      storeId: STORE,
      lookupKey,
      name: input.name,
      email,
      phone,
      userId: input.userId,
    },
    update: input.userId ? { userId: input.userId } : {},
  });
}

export async function customerHistory(contactId: string) {
  const contact = await prisma.customerContact.findFirstOrThrow({
    where: { id: contactId, storeId: STORE },
  });
  const orders = await prisma.order.findMany({
    where: {
      storeId: STORE,
      OR: [
        { customerContactId: contact.id },
        ...(contact.userId ? [{ userId: contact.userId }] : []),
        ...(contact.email
          ? [{ customerEmail: { equals: contact.email, mode: "insensitive" as const } }]
          : []),
      ],
    },
    include: {
      items: true,
      returns: { include: { lines: true } },
      cashEntries: true,
      payments: true,
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const preferences = new Map<string, number>();
  for (const order of orders)
    if (order.paymentStatus === "PAID")
      for (const line of order.items) {
        const returned = order.returns
          .flatMap((r) => r.lines)
          .filter((l) => l.orderItemId === line.id)
          .reduce((n, l) => n + l.quantity, 0);
        const kept = Math.max(0, line.quantity - returned);
        if (!kept) continue;
        const attrs = line.attributesSnapshot;
        if (Array.isArray(attrs))
          for (const a of attrs) {
            if (
              a &&
              typeof a === "object" &&
              !Array.isArray(a) &&
              typeof a.attributeName === "string" &&
              typeof a.value === "string"
            ) {
              const label = `${a.attributeName}: ${a.value}`;
              preferences.set(label, (preferences.get(label) ?? 0) + kept);
            }
          }
      }
  return {
    contact,
    orders,
    frequent: [...preferences.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12),
  };
}
export async function contactForUser(userId: string) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    return contactForSale(tx, {
      name: user.name ?? user.email,
      email: user.email,
      phone: user.phone,
      userId: user.id,
    });
  });
}
export async function listContacts(search = "") {
  const q = search.trim().slice(0, 120);
  return prisma.customerContact.findMany({
    where: {
      storeId: STORE,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" as const } },
              { email: { contains: q, mode: "insensitive" as const } },
              { phone: { contains: q.replace(/\D/g, "") || q } },
            ],
          }
        : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: 100,
    include: { _count: { select: { orders: true } } },
  });
}
export async function indexHistoricalCustomers(limit = 100) {
  const rows = await prisma.order.findMany({
    where: { storeId: STORE, crmIndexedAt: null },
    select: { id: true },
    take: limit,
    orderBy: { createdAt: "asc" },
  });
  for (const r of rows)
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id=${r.id} FOR UPDATE`;
      const order = await tx.order.findUniqueOrThrow({ where: { id: r.id } });
      if (order.crmIndexedAt) return;
      const contact = order.customerContactId
        ? null
        : await contactForSale(tx, {
            name: order.customerName,
            email: order.customerEmail,
            phone: order.customerPhone,
            userId: order.userId,
          });
      await tx.order.update({
        where: { id: r.id },
        data: {
          crmIndexedAt: new Date(),
          ...(contact ? { customerContactId: contact.id } : {}),
        },
      });
    });
  return rows.length;
}
