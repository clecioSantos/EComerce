import { getSelectedGiftCard } from "@/modules/gift-cards/selection";
import { formatCurrency } from "@/lib/format";

export async function SelectedGiftCardNotice() {
  const card = await getSelectedGiftCard();
  if (!card) return null;
  return (
    <p className="bg-primary text-primary-foreground px-4 py-2 text-center text-sm" role="status">
      Cartão de presente de {formatCurrency(card.amount / 100)} selecionado.
      {" "}O valor será aplicado no checkout.
    </p>
  );
}
