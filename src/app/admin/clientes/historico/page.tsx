import Link from "next/link";
import { requireAdmin } from "@/lib/auth/dal";
import { listContacts } from "@/modules/operations/contacts.service";
import { OperationForm } from "@/components/admin/operation-form";
export const dynamic = "force-dynamic";
export const metadata = { title: "Histórico unificado de clientes" };
export default async function CustomerHistoryList({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await requireAdmin();
  const { q } = await searchParams;
  const contacts = await listContacts(q);
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <h1 className="text-2xl font-bold">Histórico unificado de clientes</h1>
      <p className="text-muted-foreground text-sm">
        Compras online e presenciais, trocas, devoluções e preferências. Clientes sem
        conta também aparecem quando a venda possui contato identificável.
      </p>
      <Link className="text-sm underline" href="/admin/clientes">
        Cadastro e elegibilidade de clientes
      </Link>
      <OperationForm
        operation="syncContacts"
        label="Associar vendas antigas ao histórico"
        success="Lote de vendas antigas associado. Execute novamente se ainda houver registros pendentes."
      />
      <form className="flex gap-2">
        <input
          name="q"
          className="bg-background min-w-0 flex-1 rounded-md border p-2"
          defaultValue={q}
          placeholder="Nome, e-mail ou telefone"
        />
        <button className="rounded-md border px-4 py-2">Buscar histórico</button>
      </form>
      <ul className="bg-background divide-y rounded-lg border px-4">
        {contacts.map((c) => (
          <li key={c.id} className="py-4">
            <Link
              className="font-medium underline"
              href={`/admin/clientes/historico/${c.id}`}
            >
              {c.name}
            </Link>
            <p className="text-muted-foreground text-sm">
              {c.email ?? "Sem e-mail"} · {c.phone ?? "Sem telefone"} · {c._count.orders}{" "}
              venda(s) vinculada(s)
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
