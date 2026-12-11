import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/dal";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { PixPanel } from "@/components/checkout/pix-panel";
import { findGiftCard } from "@/modules/gift-cards/gift-card.service";
import {
  effectiveGiftCardStatus,
  GIFT_CARD_STATUS_LABELS,
} from "@/modules/gift-cards/rules";
import { getLatestPaymentIntent } from "@/modules/payments/payment.service";
import { getStoreAppearance } from "@/modules/settings/appearance";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Consultar cartão de presente",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default async function GiftCardPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const [card, user, appearance] = await Promise.all([
    findGiftCard(token),
    getCurrentUser(),
    getStoreAppearance(),
  ]);
  if (!card) notFound();
  // A merchant scanning the same QR enters the administrator validation menu.
  if (user?.role === "ADMIN") redirect(`/admin/cartoes-presente/${token}`);
  const status = effectiveGiftCardStatus(card);
  const payment =
    status === "PENDING" && user?.id === card.buyerId && card.orderId
      ? await getLatestPaymentIntent(card.orderId)
      : null;
  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-12">
      <section className="space-y-5 rounded-xl border p-6 sm:p-8">
        <p className="text-primary font-semibold">{appearance.name}</p>
        <h1 className="text-2xl font-bold">Cartão de presente</h1>
        <p className="text-5xl font-bold">{formatCurrency(card.amount / 100)}</p>
        <p role="status" className="bg-muted rounded-md p-3 font-medium">
          {GIFT_CARD_STATUS_LABELS[status]}
        </p>
        {status === "ACTIVE" ? (
          <>
            <p className="text-muted-foreground text-sm">
              Uso único no site ou na loja física. O valor não utilizado na compra não
              gera saldo. O lojista confirma a validade no momento do uso.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button render={<a href={`/api/gift-cards/${token}/pdf`} />}>
                Baixar cartão em PDF
              </Button>
              <Button
                variant="outline"
                render={<Link href={`/checkout?giftCard=${card.code}`} />}
              >
                Usar no site
              </Button>
            </div>
            <LabelledCode code={card.code} />
          </>
        ) : null}
        {status === "USED" && card.usedAt ? (
          <p className="text-sm">
            Este cartão foi utilizado em {formatDateTime(card.usedAt)}.
          </p>
        ) : null}
        {status === "RESERVED" ? (
          <p className="text-sm">
            O cartão está reservado em um pedido aguardando pagamento. Ele não pode ser
            usado em outra compra nesse período.
          </p>
        ) : null}
        {status === "PENDING" ? (
          <p className="text-sm">O PDF será liberado após a confirmação do pagamento.</p>
        ) : null}
        {payment && card.orderId ? (
          <PixPanel
            orderId={card.orderId}
            orderNumber="do cartão de presente"
            qrCode={payment.intent.qrCode ?? null}
            qrCodeBase64={payment.intent.qrCodeBase64 ?? null}
            ticketUrl={payment.intent.ticketUrl ?? null}
            expiresAt={payment.intent.expiresAt ?? null}
            successUrl={`/cartao-presente/${token}`}
          />
        ) : null}
      </section>
      <Button
        variant="outline"
        render={<Link href={`/admin/cartoes-presente/${token}`} />}
      >
        Sou lojista: validar e registrar uso
      </Button>
    </div>
  );
}

function LabelledCode({ code }: { code: string }) {
  return (
    <div className="space-y-2">
      <label htmlFor="gift-code" className="text-sm font-medium">
        Código para usar no checkout
      </label>
      <input
        id="gift-code"
        readOnly
        value={code}
        className="w-full rounded-md border px-3 py-2 font-mono text-lg font-semibold tracking-widest"
      />
      <p className="text-muted-foreground text-xs">
        Você também pode colar o link desta página no campo de cartão de presente do
        checkout.
      </p>
    </div>
  );
}
