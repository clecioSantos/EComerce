import Link from "next/link";
import type { AppearanceInput } from "@/modules/settings/appearance";

export function StoreFooter({
  appearance,
  giftCardsEnabled = false,
}: {
  appearance: AppearanceInput;
  giftCardsEnabled?: boolean;
}) {
  const siteName = appearance.name;
  const year = new Date().getFullYear();

  return (
    <footer className="border-primary bg-primary/[0.055] border-t-4">
      <div className="mx-auto grid w-full max-w-7xl gap-8 px-4 py-10 sm:grid-cols-3">
        <div>
          <div className="mb-3 flex items-center gap-3">
            {appearance.logoUrl ? (
              <img
                src={appearance.logoUrl}
                alt={`Logotipo de ${siteName}`}
                className="h-12 w-auto max-w-36 object-contain"
              />
            ) : (
              <span className="bg-primary text-primary-foreground flex size-10 items-center justify-center rounded-md font-bold">
                {siteName.slice(0, 1).toUpperCase()}
              </span>
            )}
            <p className="text-primary text-lg font-bold tracking-tight">{siteName}</p>
          </div>
          <p className="text-muted-foreground mt-2 text-sm">{appearance.tagline}</p>
        </div>
        <div className="text-sm">
          <p className="text-primary mb-2 font-bold">Atendimento</p>
          <ul className="text-muted-foreground space-y-1">
            <li>
              <Link href="/produtos" className="hover:text-foreground">
                Catálogo
              </Link>
            </li>
            <li>
              <Link href="/busca" className="hover:text-foreground">
                Busca
              </Link>
            </li>
            {giftCardsEnabled && (
              <li>
                <Link href="/cartoes-presente" className="hover:text-foreground">
                  Cartão de presente
                </Link>
              </li>
            )}
            <li>
              <Link href="/conta/pedidos" className="hover:text-foreground">
                Meus pedidos
              </Link>
            </li>
          </ul>
        </div>
        <div className="text-sm">
          <p className="text-primary mb-2 font-bold">Sua conta</p>
          <ul className="text-muted-foreground space-y-1">
            <li>
              <Link href="/login" className="hover:text-foreground">
                Entrar
              </Link>
            </li>
            <li>
              <Link href="/registro" className="hover:text-foreground">
                Criar conta
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-primary/15 text-muted-foreground border-t px-4 py-4 text-center text-xs">
        <nav
          aria-label="Informações legais"
          className="mb-3 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm"
        >
          <Link
            href="/politica-de-privacidade"
            className="hover:text-foreground underline underline-offset-4"
          >
            Política de Privacidade
          </Link>
          <Link
            href="/termos-de-servico"
            className="hover:text-foreground underline underline-offset-4"
          >
            Termos de Serviço
          </Link>
        </nav>
        © {year} {siteName}. Todos os direitos reservados.
      </div>
    </footer>
  );
}
