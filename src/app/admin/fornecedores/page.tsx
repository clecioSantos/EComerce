import Link from "next/link";
import { requireAdmin } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import {
  OperationForm,
  OperationField as Field,
} from "@/components/admin/operation-form";
import { PUBLIC_STOREFRONT_STORE_ID as STORE } from "@/modules/settings/appearance";
export const dynamic = "force-dynamic";
export const metadata = { title: "Fornecedores" };
function Fields({
  s,
}: {
  s?: {
    name: string;
    document: string | null;
    email: string | null;
    phone: string | null;
    notes: string | null;
    active: boolean;
  };
}) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="name" label="Nome do fornecedor" required value={s?.name} />
        <Field name="document" label="Documento (opcional)" value={s?.document ?? ""} />
        <Field name="email" label="E-mail" type="email" value={s?.email ?? ""} />
        <Field name="phone" label="Telefone" value={s?.phone ?? ""} />
      </div>
      <Field name="notes" label="Observações" value={s?.notes ?? ""} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={s?.active ?? true} />
        Fornecedor ativo para novos recebimentos
      </label>
    </>
  );
}
export default async function SuppliersPage() {
  await requireAdmin();
  const suppliers = await prisma.supplier.findMany({
    where: { storeId: STORE },
    include: { _count: { select: { receipts: true } } },
    orderBy: { name: "asc" },
    take: 200,
  });
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold">Fornecedores</h1>
      <Link className="text-sm underline" href="/admin/entradas">
        Receber mercadorias
      </Link>
      <section className="bg-background space-y-4 rounded-lg border p-5">
        <h2 className="text-lg font-semibold">Cadastrar fornecedor</h2>
        <OperationForm operation="supplier" label="Cadastrar fornecedor">
          <Fields />
        </OperationForm>
      </section>
      {suppliers.map((s) => (
        <details key={s.id} className="bg-background rounded-lg border p-5">
          <summary className="cursor-pointer font-medium">
            {s.name} · {s.active ? "Ativo" : "Inativo"} · {s._count.receipts}{" "}
            recebimento(s)
          </summary>
          <OperationForm
            className="mt-4"
            operation="supplier"
            values={{ id: s.id }}
            label="Salvar fornecedor"
          >
            <Fields s={s} />
          </OperationForm>
        </details>
      ))}
    </div>
  );
}
