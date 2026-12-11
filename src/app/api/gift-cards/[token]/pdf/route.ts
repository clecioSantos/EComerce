import { findGiftCard } from "@/modules/gift-cards/gift-card.service";
import { effectiveGiftCardStatus } from "@/modules/gift-cards/rules";
import { createGiftCardPdf } from "@/modules/gift-cards/pdf";
import { loadGiftCardLogo } from "@/modules/gift-cards/logo";
import { getStoreAppearance } from "@/modules/settings/appearance";
import { getEnv } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const card = await findGiftCard(token);
  if (!card)
    return Response.json({ error: "Cartão não encontrado." }, { status: 404, headers });
  if (effectiveGiftCardStatus(card) !== "ACTIVE")
    return Response.json(
      { error: "O PDF só está disponível para cartões pagos, válidos e sem uso." },
      { status: 409, headers },
    );
  const appearance = await getStoreAppearance();
  try {
    const logo = appearance.logoUrl
      ? await loadGiftCardLogo(appearance.logoUrl)
      : undefined;
    const pdf = await createGiftCardPdf({
      storeName: appearance.name,
      primaryColor: appearance.primaryColor,
      accentColor: appearance.accentColor,
      amount: card.amount,
      token,
      code: card.code,
      siteUrl: getEnv().NEXT_PUBLIC_SITE_URL,
      logo,
    });
    return new Response(new Uint8Array(pdf), {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="cartao-de-presente.pdf"',
      },
    });
  } catch {
    return Response.json(
      {
        error:
          "Não foi possível gerar o PDF. Verifique se o logotipo da loja está acessível e tente novamente.",
      },
      { status: 503, headers },
    );
  }
}
