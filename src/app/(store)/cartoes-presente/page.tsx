import { Gift } from "lucide-react";
import { GiftCardPurchaseForm } from "@/components/gift-cards/purchase-form";
import { getGiftCardSettings } from "@/modules/gift-cards/gift-card.service";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cartão de presente" };

export default async function GiftCardsPage() {
  const settings = await getGiftCardSettings();
  return (
    <div className="mx-auto max-w-2xl space-y-7 px-4 py-12">
      <Gift className="text-primary size-10" aria-hidden="true" />
      <div>
        <h1 className="text-3xl font-bold">Um presente, muitas possibilidades</h1>
        <p className="text-muted-foreground mt-3">
          Escolha um valor, baixe o cartão de presente em PDF e envie para uma pessoa
          especial. Ela pode usar uma única vez no site ou na loja física.
        </p>
      </div>
      {!settings.enabled ? (
        <p className="rounded-lg border p-6">
          A venda de cartões de presente está indisponível no momento.
        </p>
      ) : (
        <GiftCardPurchaseForm settings={settings} />
      )}
    </div>
  );
}
