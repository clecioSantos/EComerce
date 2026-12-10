import "server-only";
import nodemailer from "auth-mailer";
import { getEnv } from "@/lib/env";

export function authMailConfigured() {
  const env = getEnv();
  return Boolean(env.SMTP_HOST && env.EMAIL_FROM && env.SMTP_USER && env.SMTP_PASS);
}

export async function sendAuthMail(
  email: string,
  purpose: "verify" | "reset",
  token: string,
) {
  if (!authMailConfigured()) throw new Error("AUTH_MAIL_UNAVAILABLE");
  const env = getEnv();
  const secure = env.SMTP_PORT === 465;
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure,
    requireTLS: !secure && env.SMTP_REQUIRE_TLS === "true",
    auth: { user: env.SMTP_USER!, pass: env.SMTP_PASS! },
    connectionTimeout: 10000,
    socketTimeout: 15000,
  });
  const url = new URL(
    purpose === "verify" ? "/confirmar-email" : "/redefinir-senha",
    env.NEXT_PUBLIC_SITE_URL,
  );
  url.searchParams.set("token", token);
  const subject = purpose === "verify" ? "Confirme seu e-mail" : "Redefina sua senha";
  const text =
    purpose === "verify"
      ? `Confirme seu e-mail para ativar sua conta na loja:\n\n${url}\n\nEste link vale por 24 horas e só pode ser usado uma vez. Se você não criou uma conta, ignore esta mensagem.`
      : `Recebemos uma solicitação para redefinir sua senha na loja:\n\n${url}\n\nEste link vale por 30 minutos e só pode ser usado uma vez. Se você não fez esta solicitação, ignore esta mensagem. Sua senha continuará a mesma.`;
  const result = await transport.sendMail({
    from: env.EMAIL_FROM,
    to: email,
    subject,
    text,
  });
  if (!result.accepted.length) throw new Error("AUTH_MAIL_NOT_ACCEPTED");
}
