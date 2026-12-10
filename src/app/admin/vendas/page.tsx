import Link from "next/link";
import { requireAdmin } from "@/lib/auth/dal";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { InStoreSaleForm } from "@/components/admin/in-store-sale-form";
import { Badge } from "@/components/ui/badge";
import { listInStoreSales, searchSaleVariants } from "@/modules/sales/sales.service";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";
export const metadata = { title: "Vendas presenciais" };

export default async function InStoreSalesPage() {
  await requireAdmin();
  const [variants, sales] = await Promise.all([searchSaleVariants(), listInStoreSales()]);
  const cash = await prisma.cashSession.findFirst({
    where: { storeId: "legacy-store", closedAt: null },
    select: { id: true },
  });
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Vendas presenciais</h1>
        <p className="text-muted-foreground text-sm">
          Registre as vendas da loja física no mesmo estoque e nos mesmos totais das
          compras online.
        </p>
      </div>
      <InStoreSaleForm initialVariants={variants} cashOpen={Boolean(cash)} />
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Últimas vendas presenciais</h2>
        <div className="bg-background overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/40">
              <tr>
                <th className="px-4 py-3">Venda</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Situação</th>
                <th className="px-4 py-3" aria-label="Detalhes" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {sales.map((sale) => (
                <tr key={sale.id}>
                  <td className="px-4 py-3">
                    <span className="font-medium">{sale.number}</span>
                    <span className="text-muted-foreground block text-xs">
                      {formatDateTime(sale.createdAt)}
                    </span>
                  </td>
                  <td className="px-4 py-3">{sale.customerName}</td>
                  <td className="px-4 py-3">
                    {formatCurrency(Number(sale.grandTotal), sale.currency)}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="secondary">
                      {sale.status === "CANCELED" ? "Cancelada" : "Concluída"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Link className="underline" href={`/admin/pedidos/${sale.id}`}>
                      Ver detalhes
                    </Link>
                  </td>
                </tr>
              ))}
              {!sales.length ? (
                <tr>
                  <td colSpan={5} className="text-muted-foreground px-4 py-8 text-center">
                    Nenhuma venda presencial registrada.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
