import { getEnv } from "@/lib/env";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { claimAssistedSale } from "@/modules/operations/assisted-sales.service";
import { CART_COOKIE } from "@/modules/cart/cart.service";
export const dynamic = "force-dynamic";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  if (!/^[a-f0-9]{64}$/.test(token))
    return new Response("Link inválido.", { status: 404 });
  return new Response(
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Venda reservada</title></head><body style="font-family:system-ui;max-width:480px;margin:48px auto;padding:20px"><h1>Continuar sua compra</h1><p>Seu vendedor montou esta seleção. Entre na sua conta para conferir as peças, escolher entrega e pagar com segurança. O estoque fica reservado apenas até o prazo do link.</p><form method="post"><button style="padding:14px 22px">Entrar e conferir a compra</button></form></body></html>',
    {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "strict-origin",
      },
    },
  );
}
export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  if (!/^[a-f0-9]{64}$/.test(token))
    return new Response("Link inválido.", { status: 404 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(getEnv().NEXT_PUBLIC_SITE_URL).origin)
    return new Response("Origem inválida.", { status: 403 });
  const user = await getCurrentUser();
  if (!user) {
    const url = new URL("/login", getEnv().NEXT_PUBLIC_SITE_URL);
    url.searchParams.set("callbackUrl", `/venda/${token}`);
    return NextResponse.redirect(url, 303);
  }
  try {
    const result = await claimAssistedSale(token, user.id);
    if (result.orderId)
      return NextResponse.redirect(
        new URL(`/conta/pedidos/${result.orderId}`, getEnv().NEXT_PUBLIC_SITE_URL),
        303,
      );
    const response = NextResponse.redirect(
      new URL("/checkout", getEnv().NEXT_PUBLIC_SITE_URL),
      303,
    );
    response.cookies.set(CART_COOKIE, result.sessionToken!, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 86400,
    });
    return response;
  } catch {
    return new Response(
      "O link expirou, foi encerrado ou já pertence a outro cliente. Solicite um novo link ao vendedor.",
      {
        status: 410,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
        },
      },
    );
  }
}
