import Link from "next/link";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
export const metadata = {
  title: "Redefinir senha",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <div className="mx-auto w-full max-w-md space-y-6 px-4 py-16">
      <h1 className="text-2xl font-bold">Redefinir senha</h1>
      {typeof token === "string" && /^[a-f0-9]{64}$/.test(token) ? (
        <ResetPasswordForm token={token} />
      ) : (
        <>
          <p>Este link é inválido. Solicite um novo e-mail para redefinir sua senha.</p>
          <Link href="/esqueci-minha-senha" className="block underline">
            Solicitar novo link
          </Link>
        </>
      )}
    </div>
  );
}
