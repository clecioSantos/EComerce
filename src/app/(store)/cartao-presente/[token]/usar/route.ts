import { NextResponse } from "next/server";
import { findGiftCard } from "@/modules/gift-cards/gift-card.service";
import { effectiveGiftCardStatus } from "@/modules/gift-cards/rules";
import { GIFT_CARD_SELECTION_COOKIE } from "@/modules/gift-cards/selection";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const card = await findGiftCard(token);
  const siteUrl = getEnv().NEXT_PUBLIC_SITE_URL;
  const active = card && effectiveGiftCardStatus(card) === "ACTIVE";
  const response = NextResponse.redirect(new URL(
    active ? "/produtos" : `/cartao-presente/${encodeURIComponent(token)}`,
    siteUrl,
  ));
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  if (active) {
    response.cookies.set(GIFT_CARD_SELECTION_COOKIE, card.token, {
      httpOnly: true,
      secure: new URL(siteUrl).protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
  }
  return response;
}
