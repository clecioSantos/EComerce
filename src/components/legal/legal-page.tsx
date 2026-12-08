import Link from "next/link";
import type { ReactNode } from "react";

export const LEGAL_UPDATED_AT = "2026-12-08";

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14">
      <Link
        href="/"
        className="text-muted-foreground text-sm underline underline-offset-4"
      >
        Voltar para a loja
      </Link>
      <header className="mt-6 mb-10 space-y-3">
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        <p className="text-muted-foreground text-sm">
          Última atualização:{" "}
          <time dateTime={LEGAL_UPDATED_AT}>8 de dezembro de 2026</time>
        </p>
      </header>
      <div className="space-y-8 text-base leading-7 [&_a]:underline [&_a]:underline-offset-4 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6">
        {children}
      </div>
      <nav
        aria-label="Documentos da loja"
        className="mt-12 flex flex-wrap gap-x-6 gap-y-3 border-t pt-6 text-sm"
      >
        <Link href="/politica-de-privacidade" className="underline underline-offset-4">
          Política de Privacidade
        </Link>
        <Link href="/termos-de-servico" className="underline underline-offset-4">
          Termos de Serviço
        </Link>
      </nav>
    </article>
  );
}

export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function LegalContact({
  contact,
}: {
  contact: { href: string; label: string } | null;
}) {
  return contact ? (
    <p>
      Para dúvidas, solicitações relacionadas aos seus dados, pedidos, trocas ou
      devoluções, fale com a loja pelo WhatsApp:{" "}
      <a href={contact.href} target="_blank" rel="noopener noreferrer">
        {contact.label}
      </a>
      . Informe somente os dados necessários para localizar e atender sua solicitação.
      Nunca envie senhas ou códigos de acesso.
    </p>
  ) : (
    <p>
      Para dúvidas e solicitações, utilize os canais de atendimento da loja informados nas
      ofertas e nas comunicações do seu pedido.
    </p>
  );
}
