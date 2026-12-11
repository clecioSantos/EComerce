import { LeaveAssistedSale } from "@/components/checkout/leave-assisted-sale";
import Link from "next/link";

import { CheckoutForm } from "@/components/checkout/checkout-form";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/dal";
import { getEnv } from "@/lib/env";
import { getCheckoutSummary } from "@/modules/checkout/checkout.service";
import { getSelectedGiftCard } from "@/modules/gift-cards/selection";
import { listCustomerAddresses } from "@/modules/customers/customer.service";
import { listSavedCards } from "@/modules/payments/cards.service";
import {
  resolveMercadoPagoEnvironment,
  selectMercadoPagoPublicKey,
} from "@/modules/payments/providers/mercadopago/environment";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Checkout",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const couponCode = typeof params.coupon === "string" ? params.coupon : undefined;

  const user = await getCurrentUser();
  const summary = await getCheckoutSummary(user?.id, { couponCode });
  const addresses = user?.id ? await listCustomerAddresses(user.id) : [];
  const savedCards = user?.id ? await listSavedCards(user.id) : [];

  const mercadoPagoEnvironment = resolveMercadoPagoEnvironment(
    getEnv().MERCADOPAGO_ENVIRONMENT,
  );

  if (!summary) {
    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-16">
        <EmptyState
          title="Nada para finalizar"
          description="Seu carrinho está vazio."
          action={
            <Button className="mt-2" render={<Link href="/produtos" />}>
              Ver produtos
            </Button>
          }
        />
      </div>
    );
  }

  const initialGiftCard = await getSelectedGiftCard(
    typeof params.giftCard === "string" ? params.giftCard : undefined,
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-bold tracking-tight">Checkout</h1>

      {summary.cart.assistedSale ? (
        <section className="mb-6 space-y-2 rounded-lg border p-4">
          <p className="font-medium">Venda preparada pela loja</p>
          <p className="text-sm">
            Os itens deste link são fixos. A reserva do link vale até{" "}
            {new Date(summary.cart.assistedSale.expiresAt).toLocaleString("pt-BR", {
              timeZone: "America/Sao_Paulo",
            })}
            . Após gerar o pedido, vale o prazo de pagamento informado.
          </p>
          {summary.cart.assistedSale.status === "ACTIVE" ? (
            <LeaveAssistedSale id={summary.cart.assistedSale.id} />
          ) : (
            <p className="text-sm">
              O pedido já foi gerado. Consulte os detalhes em Meus pedidos para acompanhar
              o pagamento.
            </p>
          )}
        </section>
      ) : null}
      <CheckoutForm
        initialGiftCard={initialGiftCard}
        cart={summary.cart}
        pricing={summary.pricing}
        couponCode={summary.coupon?.code ?? null}
        addresses={addresses}
        savedCards={savedCards}
        canSaveAddress={Boolean(user?.id)}
        defaultCustomer={{
          name: user?.name ?? "",
          email: user?.email ?? "",
          phone: user?.phone ?? "",
        }}
        paymentProvider={getEnv().PAYMENT_PROVIDER}
        mercadoPagoEnvironment={mercadoPagoEnvironment}
        mercadoPagoPublicKey={selectMercadoPagoPublicKey({
          environment: mercadoPagoEnvironment,
          productionPublicKey: process.env.NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY ?? null,
          sandboxPublicKey:
            process.env.NEXT_PUBLIC_MERCADOPAGO_SANDBOX_PUBLIC_KEY ?? null,
        })}
      />
    </div>
  );
}
