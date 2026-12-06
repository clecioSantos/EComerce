import { getEnv } from "@/lib/env";
import { cancelRestockByToken } from "@/modules/operations/notifications.service";
export const dynamic = "force-dynamic";
function html(message: string, form = false) {
  return new Response(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Cancelar aviso</title></head><body style="font-family:system-ui;max-width:480px;margin:48px auto;padding:20px"><h1>Aviso de reposição</h1><p>${message}</p>${form ? '<form method="post"><button style="padding:12px 20px">Confirmar cancelamento do aviso</button></form>' : '<a href="/">Voltar à loja</a>'}</body></html>`,
    {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "strict-origin",
      },
    },
  );
}
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  if (!/^[a-f0-9]{64}$/.test(token)) return html("Link inválido.");
  return html(
    "Confirme abaixo para cancelar este aviso de reposição. Abrir esta página não altera sua inscrição.",
    true,
  );
}
export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(getEnv().NEXT_PUBLIC_SITE_URL).origin)
    return new Response("Origem inválida.", { status: 403 });
  try {
    await cancelRestockByToken((await params).token);
    return html(
      "Seu aviso foi cancelado. Nenhum novo envio será feito para esta inscrição.",
    );
  } catch {
    return html(
      "O link é inválido ou foi substituído por uma nova inscrição. Gerencie os avisos na sua conta.",
    );
  }
}
