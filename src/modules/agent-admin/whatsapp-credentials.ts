import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { decryptAgentToken } from "../../../agent-service/src/token-crypto";
import { PUBLIC_STOREFRONT_STORE_ID as STORE } from "@/modules/settings/appearance";

export type WhatsAppCredentials = {
  phoneId: string;
  wabaId?: string | null;
  token: string;
  appSecret: string;
  verifyToken: string;
  apiVersion: string;
};
/** Server-only access: never expose this result through a server action or admin API. */
export async function agentWhatsAppCredentials(
  db: Pick<Prisma.TransactionClient, "$queryRaw"> = prisma,
): Promise<WhatsAppCredentials> {
  if (process.env.AGENT_EMBEDDED !== "true")
    throw new Error(
      "Configure o agente integrado da loja antes de ativar os avisos de reposição.",
    );
  // The binding comes from our store, never from form data or an arbitrary phone number.
  const rows = await db.$queryRaw<
    { phoneId: string | null; encryptedToken: string; wabaId: string | null }[]
  >`
    SELECT a.whatsapp_phone_id AS "phoneId", a.whatsapp_token_enc AS "encryptedToken", a.waba_id AS "wabaId"
    FROM stores s JOIN agent_stores a ON a.id::text=s."agentServiceId"
    WHERE s.id=${STORE}
  `;
  const agent = rows[0];
  if (!agent?.phoneId || !agent.encryptedToken)
    throw new Error(
      "Conecte o WhatsApp em Admin → Agente de vendas antes de ativar os avisos.",
    );
  const master = process.env.MASTER_ENCRYPTION_KEY ?? "",
    appSecret = process.env.META_APP_SECRET ?? "",
    verifyToken = process.env.META_VERIFY_TOKEN ?? "",
    apiVersion = process.env.META_GRAPH_VERSION ?? "v23.0";
  if (
    !/^[a-f0-9]{64}$/i.test(master) ||
    !appSecret ||
    !verifyToken ||
    !/^v\d+\.\d+$/.test(apiVersion)
  )
    throw new Error(
      "As credenciais do agente estão incompletas no servidor. Confira a configuração do agente.",
    );
  try {
    const token = decryptAgentToken(agent.encryptedToken, Buffer.from(master, "hex"));
    if (!token) throw new Error("Empty token");
    return {
      phoneId: agent.phoneId,
      wabaId: agent.wabaId,
      token,
      appSecret,
      verifyToken,
      apiVersion,
    };
  } catch {
    throw new Error(
      "Não foi possível ler o token do agente. Confira a chave de criptografia ou reconecte o WhatsApp no menu do agente.",
    );
  }
}
