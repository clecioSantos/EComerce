import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { PUBLIC_STOREFRONT_STORE_ID as STORE } from "@/modules/settings/appearance";
import type { WhatsAppCredentials } from "@/modules/agent-admin/whatsapp-credentials";

export const RESTOCK_TEMPLATE = "bora_reposicao_pt_br_v1";
export const RESTOCK_LANGUAGE = "pt_BR";
export const RESTOCK_BODY =
  "Você pediu para ser avisado: {{1}} voltou ao estoque. Confira o produto: {{2}}. Para cancelar este aviso: {{3}}.";
export function templateConnection(c: WhatsAppCredentials) {
  return createHash("sha256")
    .update(JSON.stringify([c.phoneId, c.wabaId ?? null, c.token, c.apiVersion]))
    .digest("hex");
}
type Template = {
  id?: string;
  name?: string;
  language?: string;
  status?: string;
  components?: { type?: string; text?: string }[];
};
class GraphError extends Error {
  constructor(readonly status: number) {
    super("WhatsApp setup request failed");
  }
}
async function graph(
  c: WhatsAppCredentials,
  path: string,
  fetchImpl: typeof fetch,
  init: RequestInit = {},
) {
  let response: Response;
  try {
    response = await fetchImpl(`https://graph.facebook.com/${c.apiVersion}/${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${c.token}`,
        "Content-Type": "application/json",
        ...init.headers,
      },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new GraphError(0);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new GraphError(response.status);
  return data;
}
const numeric = (v: unknown): v is string =>
  typeof v === "string" && /^\d{6,25}$/.test(v);
async function ownsPhone(
  c: WhatsAppCredentials,
  wabaId: string,
  fetchImpl: typeof fetch,
) {
  let after = "";
  for (let page = 0; page < 3; page++) {
    const result = (await graph(
      c,
      `${wabaId}/phone_numbers?fields=id&limit=100${after ? `&after=${encodeURIComponent(after)}` : ""}`,
      fetchImpl,
    )) as {
      data?: { id?: string }[];
      paging?: { cursors?: { after?: string }; next?: string };
    };
    if (result.data?.some((p) => p.id === c.phoneId)) return true;
    after = result.paging?.next ? (result.paging.cursors?.after ?? "") : "";
    if (!after) break;
  }
  return false;
}
async function accountForPhone(c: WhatsAppCredentials, fetchImpl: typeof fetch) {
  if (numeric(c.wabaId) && (await ownsPhone(c, c.wabaId, fetchImpl))) return c.wabaId;
  // Older agent connections may predate Embedded Signup. Discover their account
  // from the token's granted scopes, then verify the phone before using it.
  const appId = process.env.META_APP_ID;
  const authorization = numeric(appId)
    ? `Bearer ${appId}|${c.appSecret}`
    : `Bearer ${c.token}`;
  const debug = (await graph(
    c,
    `debug_token?input_token=${encodeURIComponent(c.token)}`,
    fetchImpl,
    { headers: { Authorization: authorization } },
  )) as {
    data?: {
      is_valid?: boolean;
      granular_scopes?: { scope?: string; target_ids?: unknown[] }[];
    };
  };
  if (debug.data?.is_valid !== true) throw new GraphError(401);
  const ids = [
    ...new Set(
      debug.data.granular_scopes
        ?.filter((s) =>
          ["whatsapp_business_management", "whatsapp_business_messaging"].includes(
            s.scope ?? "",
          ),
        )
        .flatMap((s) => s.target_ids ?? [])
        .map(String)
        .filter(numeric) ?? [],
    ),
  ].slice(0, 20);
  for (const id of ids) {
    try {
      if (await ownsPhone(c, id, fetchImpl)) return id;
    } catch (e) {
      if (!(e instanceof GraphError) || ![400, 403, 404].includes(e.status)) throw e;
    }
  }
  throw new GraphError(403);
}
function exactTemplate(t: Template) {
  return (
    t.name === RESTOCK_TEMPLATE &&
    t.language === RESTOCK_LANGUAGE &&
    t.components?.length === 1 &&
    t.components[0].type === "BODY" &&
    t.components[0].text === RESTOCK_BODY
  );
}
async function findTemplate(
  c: WhatsAppCredentials,
  waba: string,
  fetchImpl: typeof fetch,
) {
  const response = (await graph(
    c,
    `${waba}/message_templates?name=${RESTOCK_TEMPLATE}&fields=id,name,language,status,components&limit=100`,
    fetchImpl,
  )) as { data?: Template[] };
  return response.data?.find(
    (t) => t.name === RESTOCK_TEMPLATE && t.language === RESTOCK_LANGUAGE,
  );
}
/** Creates the Portuguese message once; never claims jobs before Meta approves it. */
export async function prepareRestockTemplate(
  c: WhatsAppCredentials,
  options: { fetchImpl?: typeof fetch } = {},
) {
  const connection = templateConnection(c),
    settings = await prisma.notificationSettings.findUnique({
      where: { storeId: STORE },
    });
  if (!settings?.whatsappEnabled) return false;
  const ttl =
    settings.whatsappTemplateStatus === "APPROVED"
      ? 300000
      : settings.whatsappTemplateStatus === "PREPARING"
        ? 120000
        : 60000;
  const cutoff = new Date(Date.now() - ttl);
  if (
    settings.whatsappTemplateConnection === connection &&
    settings.whatsappTemplateCheckedAt &&
    settings.whatsappTemplateCheckedAt > cutoff
  )
    return (
      settings.whatsappTemplateStatus === "APPROVED" &&
      settings.whatsappTemplate === RESTOCK_TEMPLATE &&
      settings.whatsappLanguage === RESTOCK_LANGUAGE
    );
  const claimed = await prisma.notificationSettings.updateMany({
    where: {
      storeId: STORE,
      whatsappEnabled: true,
      OR: [
        { whatsappTemplateConnection: null },
        { whatsappTemplateConnection: { not: connection } },
        { whatsappTemplateCheckedAt: null },
        { whatsappTemplateCheckedAt: { lte: cutoff } },
      ],
    },
    data: {
      whatsappTemplateConnection: connection,
      whatsappTemplateStatus: "PREPARING",
      whatsappTemplateCheckedAt: new Date(),
    },
  });
  if (!claimed.count) return false;
  const fetchImpl = options.fetchImpl ?? fetch;
  let status = "ERROR";
  try {
    const waba = await accountForPhone(c, fetchImpl);
    let template = await findTemplate(c, waba, fetchImpl);
    if (!template) {
      try {
        const created = (await graph(c, `${waba}/message_templates`, fetchImpl, {
          method: "POST",
          body: JSON.stringify({
            name: RESTOCK_TEMPLATE,
            language: RESTOCK_LANGUAGE,
            category: "MARKETING",
            allow_category_change: true,
            components: [
              {
                type: "BODY",
                text: RESTOCK_BODY,
                example: {
                  body_text: [
                    [
                      "Blusa azul, tamanho M",
                      "https://loja.example/produtos/blusa",
                      "https://loja.example/avisos/cancelar/exemplo",
                    ],
                  ],
                },
              },
            ],
          }),
        })) as Template;
        template = {
          ...created,
          name: RESTOCK_TEMPLATE,
          language: RESTOCK_LANGUAGE,
          components: [{ type: "BODY", text: RESTOCK_BODY }],
        };
      } catch (e) {
        // Another process may have created the same name, or Meta may have received
        // the request before a timeout. Query again instead of creating a second name.
        template = await findTemplate(c, waba, fetchImpl);
        if (!template) throw e;
      }
    }
    status = exactTemplate(template) ? (template.status ?? "PENDING") : "INCOMPATIBLE";
  } catch (e) {
    status =
      e instanceof GraphError && [401, 403].includes(e.status)
        ? "CONNECTION_ERROR"
        : "ERROR";
  }
  const updated = await prisma.notificationSettings.updateMany({
    where: {
      storeId: STORE,
      whatsappEnabled: true,
      whatsappTemplateConnection: connection,
    },
    data: {
      whatsappTemplate: RESTOCK_TEMPLATE,
      whatsappLanguage: RESTOCK_LANGUAGE,
      whatsappTemplateStatus: status,
      whatsappTemplateCheckedAt: new Date(),
    },
  });
  return updated.count === 1 && status === "APPROVED";
}
