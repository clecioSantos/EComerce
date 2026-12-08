import Link from "next/link";
import { EmailLinkForm } from "@/components/auth/email-link-form";
export const metadata = {
  title: "Esqueci minha senha",
  robots: { index: false, follow: false },
};
export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto w-full max-w-md space-y-6 px-4 py-16">
      <h1 className="text-2xl font-bold">Esqueci minha senha</h1>
      <p>Informe o e-mail da sua conta para receber um link de redefinição de senha.</p>
      <EmailLinkForm purpose="reset" />
      <Link href="/login" className="block text-sm underline">
        Voltar para entrar
      </Link>
    </div>
  );
}
