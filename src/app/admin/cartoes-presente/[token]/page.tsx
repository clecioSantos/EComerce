import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/dal";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { GiftCardRedeemButton } from "@/components/gift-cards/redeem-button";
import { PixPanel } from "@/components/checkout/pix-panel";
import { getLatestPaymentIntent } from "@/modules/payments/payment.service";
import { findGiftCard } from "@/modules/gift-cards/gift-card.service";
import {
  effectiveGiftCardStatus,
  GIFT_CARD_STATUS_LABELS,
} from "@/modules/gift-cards/rules";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Validar cartão de presente",
  referrer: "no-referrer" as const,
};

export default async function AdminGiftCardPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const user = await requireAdmin();
  const { token } = await params;
  const card = await findGiftCard(token);
  if (!card) notFound();
  const status = effectiveGiftCardStatus(card);
  const payment =
    status === "PENDING" && card.buyerId === user.id && card.orderId
      ? await getLatestPaymentIntent(card.orderId)
      : null;
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link href="/admin/cartoes-presente" className="text-sm underline">
        Voltar aos cartões
      </Link>
      <section className="bg-background space-y-5 rounded-lg border p-6">
        <h1 className="text-2xl font-bold">Validar cartão de presente</h1>
        <p className="text-4xl font-semibold">{formatCurrency(card.amount / 100)}</p>
        <p
          role="status"
          className={`rounded-md border p-3 font-medium ${status === "ACTIVE" ? "border-emerald-500 bg-emerald-50 text-emerald-900" : "bg-muted"}`}
        >
          {GIFT_CARD_STATUS_LABELS[status]}
        </p>
        <p className="text-sm">
          Código do cartão:{" "}
          <strong className="font-mono tracking-widest">{card.code}</strong>
        </p>
        {!card.orderId && (
          <div className="space-y-2 text-sm">
            <p>Emitido presencialmente, sem cobrança online.</p>
            {card.paymentReference && (
              <p>Referência do pagamento: {card.paymentReference}</p>
            )}
          </div>
        )}
        {card.usedAt ? (
          <p className="text-sm">
            Utilizado em {formatDateTime(card.usedAt)},{" "}
            {card.usedChannel === "ONLINE" ? "pelo site" : "na loja física"}.
          </p>
        ) : null}
        {status === "RESERVED" ? (
          <p className="text-sm">
            Este cartão está em um checkout aguardando pagamento e não pode ser utilizado
            no balcão.
          </p>
        ) : null}
        {status === "ACTIVE" ? (
          <>
            <p className="text-muted-foreground text-sm">
              Confirme somente ao conceder o valor do cartão à compra. Esta ação registra
              o uso único e impede um novo resgate pelo site ou na loja.
            </p>
            <GiftCardRedeemButton token={token} />
            <Button
              variant="outline"
              render={<a href={`/api/gift-cards/${token}/pdf`} />}
            >
              Baixar PDF
            </Button>
          </>
        ) : null}
        {card.orderId ? (
          <p>
            <Link className="text-sm underline" href={`/admin/pedidos/${card.orderId}`}>
              Ver pedido de compra do cartão
            </Link>
          </p>
        ) : null}
        {payment && card.orderId ? (
          <PixPanel
            orderId={card.orderId}
            orderNumber="do cartão de presente"
            qrCode={payment.intent.qrCode ?? null}
            qrCodeBase64={payment.intent.qrCodeBase64 ?? null}
            ticketUrl={payment.intent.ticketUrl ?? null}
            expiresAt={payment.intent.expiresAt ?? null}
            successUrl={`/admin/cartoes-presente/${token}`}
          />
        ) : null}
        {card.redemptionOrderId ? (
          <p>
            <Link
              className="text-sm underline"
              href={`/admin/pedidos/${card.redemptionOrderId}`}
            >
              Ver pedido que utilizou o cartão
            </Link>
          </p>
        ) : null}
      </section>
    </div>
  );
}
