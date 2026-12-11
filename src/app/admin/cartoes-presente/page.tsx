import Link from "next/link";
import { GiftCardSettingsForm } from "@/components/admin/gift-card-settings-form";
import { CreateGiftCardButton } from "@/components/admin/create-gift-card-button";
import {
  getGiftCardSettings,
  listGiftCards,
} from "@/modules/gift-cards/gift-card.service";
import {
  effectiveGiftCardStatus,
  GIFT_CARD_STATUS_LABELS,
} from "@/modules/gift-cards/rules";
import { formatCurrency, formatDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Cartões de presente",
  referrer: "no-referrer" as const,
};

export default async function AdminGiftCardsPage() {
  const [settings, cards] = await Promise.all([getGiftCardSettings(), listGiftCards()]);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold">Cartões de presente</h1>
          <p className="text-muted-foreground mt-2 text-sm">
            Configure os valores e acompanhe os cartões. Para resgatar na loja física,
            leia o QR code e confirme o uso com sua conta de administrador.
          </p>
        </div>
        <CreateGiftCardButton amounts={settings.amounts} />
      </div>
      <GiftCardSettingsForm initial={settings} />
      <section className="bg-background overflow-x-auto rounded-lg border">
        <h2 className="px-5 pt-5 font-semibold">Últimos 100 cartões</h2>
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              <th className="p-4">Referência</th>
              <th className="p-4">Valor</th>
              <th className="p-4">Status</th>
              <th className="p-4">Emissão</th>
              <th className="p-4">Origem</th>
              <th className="p-4">Uso</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {cards.map((card) => (
              <tr key={card.id}>
                <td className="p-4">
                  <Link
                    className="underline"
                    href={`/admin/cartoes-presente/${card.token}`}
                  >
                    {card.token.slice(-12).toUpperCase()}
                  </Link>
                </td>
                <td className="p-4 whitespace-nowrap">
                  {formatCurrency(card.amount / 100)}
                </td>
                <td className="p-4">
                  {GIFT_CARD_STATUS_LABELS[effectiveGiftCardStatus(card)]}
                </td>
                <td className="p-4 whitespace-nowrap">
                  {formatDateTime(card.createdAt)}
                </td>
                <td className="p-4">
                  {card.orderId ? "Compra no site" : "Emissão presencial"}
                </td>
                <td className="p-4">
                  {card.usedAt
                    ? `${formatDateTime(card.usedAt)} (${card.usedChannel === "ONLINE" ? "site" : "loja física"})`
                    : "Não utilizado"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!cards.length ? (
          <p className="text-muted-foreground p-5 text-sm">Nenhum cartão emitido.</p>
        ) : null}
      </section>
    </div>
  );
}
