import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { computeRequestHash } from "@/modules/checkout/idempotency";
import { PUBLIC_STOREFRONT_STORE_ID as STORE } from "@/modules/settings/appearance";
import { amount, cents, methods, paymentBreakdown, type MoneyMethod } from "./money";
export type Tx = Prisma.TransactionClient;
export async function assertOperator(tx: Tx, actor: string) {
  if (
    !(await tx.user.findFirst({
      where: { id: actor, role: "ADMIN" },
      select: { id: true },
    }))
  )
    throw new Error("Acesso restrito a administradores.");
}
export async function lockCashStore(tx: Tx) {
  await tx.$queryRaw`SELECT id FROM stores WHERE id=${STORE} FOR UPDATE`;
}
export async function requireCash(tx: Tx) {
  await lockCashStore(tx);
  const session = await tx.cashSession.findFirst({
    where: { storeId: STORE, closedAt: null },
  });
  if (!session)
    throw new Error(
      "Abra o caixa em Admin → Caixa antes de registrar este acerto presencial.",
    );
  return session;
}
export function cashTotals(session: {
  openingAmount: Prisma.Decimal | number;
  entries: { method: MoneyMethod; amount: Prisma.Decimal | number }[];
}) {
  const result = Object.fromEntries(
    methods.map((m) => [m, m === "CASH" ? amount(session.openingAmount.toString()) : 0]),
  ) as Record<MoneyMethod, number>;
  for (const e of session.entries)
    result[e.method] = amount(
      new Prisma.Decimal(result[e.method]).plus(e.amount.toString()).toString(),
    );
  return result;
}
export async function openCash(actor: string, openingAmount: number, key: string) {
  return prisma.$transaction(async (tx) => {
    await assertOperator(tx, actor);
    await lockCashStore(tx);
    const replay = await tx.auditEvent.findUnique({
      where: { id: `cash-open:${actor}:${key}` },
    });
    if (replay) {
      if ((replay.metadata as { openingAmount: number }).openingAmount !== openingAmount)
        throw new Error("Chave de abertura reutilizada com outro valor.");
      return tx.cashSession.findUniqueOrThrow({ where: { id: replay.entityId! } });
    }
    if (await tx.cashSession.findFirst({ where: { storeId: STORE, closedAt: null } }))
      throw new Error("Já existe um caixa aberto na loja.");
    const session = await tx.cashSession.create({
      data: { storeId: STORE, openedBy: actor, openingAmount },
    });
    await tx.auditEvent.create({
      data: {
        id: `cash-open:${actor}:${key}`,
        event: "CASH_OPENED",
        entity: "CashSession",
        entityId: session.id,
        actorUserId: actor,
        metadata: { openingAmount },
      },
    });
    return session;
  });
}
export async function postCash(
  tx: Tx,
  input: {
    actor: string;
    kind: "SALE" | "REFUND" | "EXCHANGE" | "DEPOSIT" | "WITHDRAWAL" | "EXPENSE";
    method: MoneyMethod;
    amount: number;
    fee?: number;
    note: string;
    key: string;
    orderId?: string;
    returnCaseId?: string;
    currency?: string;
  },
) {
  if (input.currency && input.currency !== "BRL")
    throw new Error(
      "O caixa presencial opera em BRL; não é possível misturar moedas neste acerto.",
    );
  const repeated = await tx.cashEntry.findUnique({ where: { eventKey: input.key } });
  if (repeated) {
    if (
      cents(repeated.amount.toString()) !== cents(input.amount) ||
      repeated.method !== input.method ||
      repeated.kind !== input.kind ||
      repeated.orderId !== (input.orderId ?? null) ||
      repeated.returnCaseId !== (input.returnCaseId ?? null) ||
      cents(repeated.fee.toString()) !== cents(input.fee ?? 0)
    )
      throw new Error("Lançamento já registrado com outros valores.");
    return repeated;
  }
  const session = await requireCash(tx);
  if (input.method === "CASH" && input.amount < 0) {
    const entries = await tx.cashEntry.findMany({ where: { sessionId: session.id } });
    if (cents(cashTotals({ ...session, entries }).CASH) + cents(input.amount) < 0)
      throw new Error(
        "Saldo de dinheiro insuficiente no caixa. Registre um suprimento ou confira a forma do acerto.",
      );
  }
  return tx.cashEntry.create({
    data: {
      sessionId: session.id,
      actorUserId: input.actor,
      kind: input.kind,
      method: input.method,
      amount: input.amount,
      fee: input.fee ?? 0,
      feeKnown: input.fee != null || ["CASH", "PIX"].includes(input.method),
      note: input.note,
      eventKey: input.key,
      orderId: input.orderId,
      returnCaseId: input.returnCaseId,
    },
  });
}
export async function postSaleCash(
  tx: Tx,
  actor: string,
  orderId: string,
  total: number,
  payments?: { method: MoneyMethod; amount: number; fee?: number }[],
  tendered?: number,
) {
  const lines =
    payments ?? (total > 0 ? [{ method: "OTHER" as const, amount: total }] : []);
  await requireCash(tx);
  if (total === 0) return { change: 0 };
  const result = paymentBreakdown(total, lines, tendered);
  for (const p of lines)
    await postCash(tx, {
      actor,
      orderId,
      kind: "SALE",
      ...p,
      note: "Recebimento de venda presencial",
      key: `sale:${orderId}:${p.method}`,
    });
  return result;
}
export async function reverseSaleCash(
  tx: Tx,
  actor: string,
  orderId: string,
  reason: string,
) {
  const lines = await tx.cashEntry.findMany({ where: { orderId, kind: "SALE" } });
  // Older sales have no recorded tender; keep that distinction explicit.
  for (const p of lines)
    await postCash(tx, {
      actor,
      orderId,
      kind: "REFUND",
      method: p.method,
      amount: -Number(p.amount),
      note: reason,
      key: `sale-cancel:${orderId}:${p.method}`,
    });
}
export async function manualCash(
  actor: string,
  input: {
    kind: "DEPOSIT" | "WITHDRAWAL" | "EXPENSE";
    method: MoneyMethod;
    amount: number;
    note: string;
    key: string;
  },
) {
  return prisma.$transaction(async (tx) => {
    await assertOperator(tx, actor);
    await lockCashStore(tx);
    return postCash(tx, {
      ...input,
      actor,
      amount: input.kind === "DEPOSIT" ? input.amount : -input.amount,
      key: `cash-manual:${actor}:${input.key}`,
    });
  });
}
export async function closeCash(
  actor: string,
  id: string,
  counted: Record<MoneyMethod, number>,
  note: string,
  acknowledged: boolean,
) {
  return prisma.$transaction(async (tx) => {
    await assertOperator(tx, actor);
    await lockCashStore(tx);
    const s = await tx.cashSession.findFirstOrThrow({
      where: { id, storeId: STORE },
      include: { entries: true },
    });
    if (s.closedAt) {
      if (computeRequestHash(s.countedClose) !== computeRequestHash(counted))
        throw new Error("Este caixa já foi fechado com outros valores.");
      return s;
    }
    const expected = cashTotals(s),
      variance = Object.fromEntries(
        methods.map((m) => [m, amount(counted[m] - expected[m])]),
      ) as Record<MoneyMethod, number>;
    if (
      Object.values(variance).some((v) => cents(v) !== 0) &&
      (!acknowledged || note.trim().length < 5)
    )
      throw new Error(
        "Confirme a divergência e informe uma justificativa antes de fechar o caixa.",
      );
    const result = await tx.cashSession.update({
      where: { id },
      data: {
        closedAt: new Date(),
        closedBy: actor,
        expectedClose: expected,
        countedClose: counted,
        variance,
        notes: note,
      },
    });
    await tx.auditEvent.create({
      data: {
        event: "CASH_CLOSED",
        entity: "CashSession",
        entityId: id,
        actorUserId: actor,
        metadata: { expected, counted, variance, note },
      },
    });
    return result;
  });
}
export async function cashOverview() {
  const [open, history] = await Promise.all([
    prisma.cashSession.findFirst({
      where: { storeId: STORE, closedAt: null },
      include: {
        entries: {
          include: { order: { select: { number: true } } },
          orderBy: { createdAt: "desc" },
        },
      },
    }),
    prisma.cashSession.findMany({
      where: { storeId: STORE, closedAt: { not: null } },
      orderBy: { closedAt: "desc" },
      take: 30,
    }),
  ]);
  return { open, history, totals: open ? cashTotals(open) : null };
}
