import Link from "next/link";
import { requireAdmin } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { PurchaseReceiptForm } from "@/components/admin/purchase-receipt-form";
import { PUBLIC_STOREFRONT_STORE_ID as STORE } from "@/modules/settings/appearance";
export const dynamic = "force-dynamic";
export const metadata = { title: "Entrada de mercadorias" };
export default async function ReceiptsPage() {
  await requireAdmin();
  const [suppliers, receipts] = await Promise.all([
    prisma.supplier.findMany({
      where: { storeId: STORE, active: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.purchaseReceipt.findMany({
      where: { storeId: STORE },
      include: {
        supplier: true,
        lines: { include: { variant: { include: { product: true } } } },
      },
      orderBy: { receivedAt: "desc" },
      take: 50,
    }),
  ]);
  return (
    <div className="mx-auto max-w-5xl min-w-0 space-y-6">
      <h1 className="text-2xl font-bold">Entrada de mercadorias</h1>
      <p className="text-muted-foreground text-sm">
        Recebimentos atualizam o estoque físico e o custo médio. Valores de vendas antigas
        permanecem registrados no momento da venda.
      </p>
      <Link className="underline" href="/admin/fornecedores">
        Gerenciar fornecedores
      </Link>
      {suppliers.length ? (
        <PurchaseReceiptForm suppliers={suppliers} />
      ) : (
        <p className="rounded-md border p-4">
          Cadastre um fornecedor ativo para começar.
        </p>
      )}
      <h2 className="text-lg font-semibold">Últimos recebimentos</h2>
      {receipts.map((r) => (
        <details key={r.id} className="bg-background min-w-0 rounded-lg border p-4">
          <summary className="cursor-pointer font-medium break-words">
            {r.number} · {r.supplier.name} · {formatCurrency(Number(r.total))}
          </summary>
          <div className="mt-3 space-y-2 text-sm break-words">
            <p>
              {formatDateTime(r.receivedAt)} · Referência: {r.invoice || "Sem referência"}{" "}
              · Frete: {formatCurrency(Number(r.freight))}
            </p>
            <ul>
              {r.lines.map((l) => (
                <li key={l.id} className="border-t py-2">
                  {l.quantity}× {l.variant.product.name} · {l.variant.sku} · Custo
                  unitário {formatCurrency(Number(l.unitCost))} · Custo médio após
                  entrada:{" "}
                  {l.averageCost == null
                    ? "Pendente de custo legado"
                    : formatCurrency(Number(l.averageCost))}
                </li>
              ))}
            </ul>
            <p>{r.notes}</p>
          </div>
        </details>
      ))}
    </div>
  );
}
