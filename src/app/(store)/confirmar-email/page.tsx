import Link from "next/link";
import { EmailLinkForm } from "@/components/auth/email-link-form";
import { ConfirmEmailForm } from "@/components/auth/confirm-email-form";
export const metadata = {
  title: "Confirmar e-mail",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default async function ConfirmEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <div className="mx-auto w-full max-w-md space-y-6 px-4 py-16">
      <h1 className="text-2xl font-bold">Confirmar e-mail</h1>
      {typeof token === "string" ? (
        <ConfirmEmailForm token={token} />
      ) : (
        <>
          <p>
            Confira a mensagem enviada para seu e-mail. Se precisar, solicite um novo link
            abaixo.
          </p>
          <EmailLinkForm purpose="verify" />
        </>
      )}
      <Link href="/login" className="block text-sm underline">
        Voltar para entrar
      </Link>
    </div>
  );
}
