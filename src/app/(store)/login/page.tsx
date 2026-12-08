import Link from "next/link";
import { redirect } from "next/navigation";

import { LoginForm } from "@/components/auth/login-form";
import { GoogleButton } from "@/components/auth/google-button";
import { googleConfigured, safeAuthRedirect } from "@/lib/auth/options";
import { getSession } from "@/lib/auth/dal";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Entrar",
  robots: { index: false, follow: false },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (session?.user) redirect("/conta");

  const params = await searchParams;
  const callbackUrl = safeAuthRedirect(params.callbackUrl);

  return (
    <div className="mx-auto flex w-full max-w-md flex-col justify-center px-4 py-16">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-bold tracking-tight">Entrar</h1>
        <p className="text-muted-foreground text-sm">
          Acesse sua conta para acompanhar pedidos.
        </p>
      </div>
      {params.error ? (
        <p role="alert" className="text-destructive mt-6 text-sm">
          {params.error === "OAuthAccountNotLinked"
            ? "Este e-mail já tem cadastro. Entre com sua senha e conecte o Google em Minha conta."
            : "Não foi possível entrar com o Google. Tente novamente ou use seu e-mail e senha."}
        </p>
      ) : null}
      <div className="mt-8 space-y-6">
        {googleConfigured() ? (
          <>
            <GoogleButton callbackUrl={callbackUrl} />
            <p className="text-muted-foreground text-center text-sm">
              ou entre com seu e-mail
            </p>
          </>
        ) : null}
        <LoginForm callbackUrl={callbackUrl} />
      </div>
      <p className="text-muted-foreground mt-6 text-center text-sm">
        Não tem conta?{" "}
        <Link href="/registro" className="text-foreground underline">
          Criar conta
        </Link>
      </p>
    </div>
  );
}
