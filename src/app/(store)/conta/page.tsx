import { ActionForm, Field } from "@/components/conditional/action-form";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AddressBook } from "@/components/account/address-book";
import { ChangePasswordForm } from "@/components/account/change-password-form";
import { GoogleButton } from "@/components/auth/google-button";
import { googleConfigured } from "@/lib/auth/options";
import { prisma } from "@/lib/db/prisma";
import { CardList } from "@/components/account/card-list";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { getCurrentUser } from "@/lib/auth/dal";
import { getEnv } from "@/lib/env";
import { listSavedCards } from "@/modules/payments/cards.service";
import {
  resolveMercadoPagoEnvironment,
  selectMercadoPagoPublicKey,
} from "@/modules/payments/providers/mercadopago/environment";
import { listCustomerAddresses } from "@/modules/customers/customer.service";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Minha conta",
  robots: { index: false, follow: false },
};

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ google?: string }>;
}) {
  const params = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/conta");
  const identity = await prisma.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      passwordHash: true,
      accounts: { where: { provider: "google" }, select: { id: true } },
    },
  });

  const addresses = await listCustomerAddresses(user.id);
  const cards = await listSavedCards(user.id);

  const environment = resolveMercadoPagoEnvironment(getEnv().MERCADOPAGO_ENVIRONMENT);
  const mercadoPagoPublicKey = selectMercadoPagoPublicKey({
    environment,
    productionPublicKey: process.env.NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY ?? null,
    sandboxPublicKey: process.env.NEXT_PUBLIC_MERCADOPAGO_SANDBOX_PUBLIC_KEY ?? null,
  });

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8">
      <h1 className="text-2xl font-bold tracking-tight">Minha conta</h1>
      {params.google === "wrong-email" ? (
        <p role="alert" className="text-destructive mt-4 text-sm">
          Escolha a conta Google com o mesmo e-mail do seu cadastro para conectar.
        </p>
      ) : null}
      <Link href="/conta/condicionais" className="mt-4 inline-block underline">
        Meus condicionais e limites
      </Link>

      <Link href="/conta/avisos" className="mt-4 ml-4 inline-block underline">
        Meus avisos de reposição
      </Link>
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <section className="space-y-2 rounded-lg border p-5">
          <h2 className="text-sm font-semibold">Dados pessoais</h2>
          <ActionForm operation="contact" label="Atualizar dados">
            <Field name="name" label="Nome completo" value={user.name ?? ""} required />
            <Field name="phone" label="Telefone" value={user.phone ?? ""} required />
          </ActionForm>
          <p className="text-muted-foreground text-sm">{user.email}</p>
          {user.phone ? <p className="text-sm">{user.phone}</p> : null}
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            render={<Link href="/conta/pedidos" />}
          >
            Ver meus pedidos
          </Button>
        </section>

        <section className="rounded-lg border p-5">
          <AddressBook addresses={addresses} />
        </section>

        <section className="space-y-4 rounded-lg border p-5 md:col-span-2">
          <h2 className="text-sm font-semibold">Alterar senha</h2>
          {identity.passwordHash ? (
            <ChangePasswordForm />
          ) : (
            <p className="text-sm">
              Sua conta usa Google. Para definir uma senha,{" "}
              <Link href="/esqueci-minha-senha" className="underline">
                solicite um link por e-mail
              </Link>
              .
            </p>
          )}
        </section>

        {googleConfigured() ? (
          <section className="space-y-4 rounded-lg border p-5 md:col-span-2">
            <h2 className="text-sm font-semibold">Conta Google</h2>
            {identity.accounts.length ? (
              <p className="text-sm">Sua conta já está conectada ao Google.</p>
            ) : (
              <>
                <p className="text-muted-foreground text-sm">
                  Conecte a conta Google que utiliza o mesmo e-mail do seu cadastro.
                </p>
                <GoogleButton label="Conectar conta Google" />
              </>
            )}
          </section>
        ) : null}

        <section className="rounded-lg border p-5 md:col-span-2">
          <CardList cards={cards} mercadoPagoPublicKey={mercadoPagoPublicKey} />
        </section>
      </div>

      {user.role === "ADMIN" ? (
        <>
          <Separator className="my-6" />
          <Button variant="secondary" render={<Link href="/admin" />}>
            Ir para o painel administrativo
          </Button>
        </>
      ) : null}
    </div>
  );
}
