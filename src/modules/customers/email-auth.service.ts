import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { EmailNotVerifiedError } from "@/lib/auth/errors";
import { authMailConfigured, sendAuthMail } from "./auth-mail";
import { loginSchema, registerCustomerSchema } from "./schemas";
import { newPasswordSchema } from "./security.schemas";

type Purpose = "verify" | "reset";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const ttl = { verify: 24 * 60 * 60 * 1000, reset: 30 * 60 * 1000 };
export class EmailAuthError extends Error {}
export const resetPasswordSchema = z
  .object({
    token: z.string().regex(/^[a-f0-9]{64}$/),
    password: newPasswordSchema,
    confirmPassword: z.string().max(72),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: "A confirmação não corresponde à nova senha.",
    path: ["confirmPassword"],
  });

export async function authorizeCustomer(credentials: unknown) {
  const parsed = loginSchema.safeParse(credentials);
  if (!parsed.success) return null;
  const user = await prisma.user.findUnique({
    where: { email: parsed.data.email.trim().toLowerCase() },
  });
  if (!user?.passwordHash || !verifyPassword(parsed.data.password, user.passwordHash))
    return null;
  if (!user.emailVerified) throw new EmailNotVerifiedError();
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    sessionVersion: user.sessionVersion,
  };
}

// Shared PostgreSQL throttle works across deployments/processes; only a hash of
// the source address is stored, never the address or a recoverable link token.
export async function allowEmailAuthRequest(source: string) {
  const identifier = `auth-rate:${hash(source)}`;
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${identifier}))`;
    const now = new Date();
    await tx.verificationToken.deleteMany({
      where: { identifier, expires: { lte: now } },
    });
    if ((await tx.verificationToken.count({ where: { identifier } })) >= 5) return false;
    await tx.verificationToken.create({
      data: {
        identifier,
        token: hash(randomBytes(32).toString("hex")),
        expires: new Date(now.getTime() + 10 * 60 * 1000),
      },
    });
    return true;
  });
}

export async function issueEmailLink(email: string, purpose: Purpose) {
  if (!authMailConfigured())
    throw new EmailAuthError(
      "O envio de e-mails está indisponível no momento. Tente novamente mais tarde.",
    );
  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
  });
  if (!user || (purpose === "verify" && user.emailVerified)) return;
  const prefix = `${purpose}:${user.id}:`;
  const identifier = `${prefix}${hash(`${user.email}|${user.passwordHash ?? ""}`)}`;
  const token = randomBytes(32).toString("hex"),
    digest = hash(token);
  const created = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id: user.id } });
    if (
      !current ||
      current.email !== user.email ||
      current.passwordHash !== user.passwordHash ||
      (purpose === "verify" && current.emailVerified)
    )
      return false;
    const now = new Date();
    const recent = await tx.verificationToken.findFirst({
      where: {
        identifier,
        expires: { gt: new Date(now.getTime() + ttl[purpose] - 60000) },
      },
    });
    if (recent) return false;
    await tx.verificationToken.deleteMany({
      where: { identifier: { startsWith: prefix } },
    });
    await tx.verificationToken.create({
      data: {
        identifier,
        token: digest,
        expires: new Date(now.getTime() + ttl[purpose]),
      },
    });
    return true;
  });
  if (!created) return;
  try {
    await sendAuthMail(user.email, purpose, token);
  } catch {
    await prisma.verificationToken.deleteMany({ where: { identifier, token: digest } });
    throw new EmailAuthError(
      "Não foi possível enviar o e-mail agora. Tente novamente em alguns instantes.",
    );
  }
}

export async function registerPendingCustomer(input: unknown) {
  if (!authMailConfigured())
    throw new EmailAuthError(
      "O cadastro por e-mail está indisponível no momento. Tente novamente mais tarde.",
    );
  const data = registerCustomerSchema.parse(input);
  const email = data.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  // Never overwrite the password of a pending registration on a repeated request.
  if (!existing) {
    try {
      await prisma.user.create({
        data: {
          email,
          name: data.name,
          phone: data.phone,
          passwordHash: hashPassword(data.password),
        },
      });
    } catch (error) {
      if (!(
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "P2002"
      ))
        throw error;
    }
  }
  await issueEmailLink(email, "verify");
}

async function consumeEmailToken(token: string, purpose: Purpose, password?: string) {
  if (!/^[a-f0-9]{64}$/.test(token))
    throw new EmailAuthError("Este link é inválido ou expirou. Solicite um novo e-mail.");
  const digest = hash(token);
  return prisma.$transaction(async (tx) => {
    const record = await tx.verificationToken.findUnique({ where: { token: digest } });
    if (
      !record ||
      !record.identifier.startsWith(`${purpose}:`) ||
      record.expires <= new Date()
    ) {
      throw new EmailAuthError(
        "Este link é inválido, já foi utilizado ou expirou. Solicite um novo e-mail.",
      );
    }
    const [, userId, binding] = record.identifier.split(":");
    // Same lock order as link issuance. Deleting exactly once prevents replay,
    // including two browsers submitting the same link at the same time.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id: userId } });
    if (!current || hash(`${current.email}|${current.passwordHash ?? ""}`) !== binding) {
      throw new EmailAuthError("Este link não é mais válido. Solicite um novo e-mail.");
    }
    const consumed = await tx.verificationToken.deleteMany({
      where: { token: digest, expires: { gt: new Date() } },
    });
    if (consumed.count !== 1)
      throw new EmailAuthError(
        "Este link já foi utilizado ou expirou. Solicite um novo e-mail.",
      );
    const user = await tx.user.update({
      where: { id: userId },
      data:
        purpose === "verify"
          ? { emailVerified: new Date() }
          : {
              passwordHash: hashPassword(password!),
              emailVerified: new Date(),
              sessionVersion: { increment: 1 },
            },
    });
    if (purpose === "reset") {
      await tx.verificationToken.deleteMany({
        where: {
          OR: [
            { identifier: { startsWith: `reset:${userId}:` } },
            { identifier: { startsWith: `verify:${userId}:` } },
          ],
        },
      });
      await tx.session.deleteMany({ where: { userId } });
    }
    await tx.auditEvent.create({
      data: {
        event: purpose === "verify" ? "USER_EMAIL_VERIFIED" : "USER_PASSWORD_RESET",
        entity: "User",
        entityId: user.id,
        actorUserId: user.id,
      },
    });
  });
}

export async function confirmCustomerEmail(token: string) {
  await consumeEmailToken(token, "verify");
}
export async function resetCustomerPassword(input: unknown) {
  const values = resetPasswordSchema.parse(input);
  await consumeEmailToken(values.token, "reset", values.password);
}
