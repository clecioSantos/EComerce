import Link from "next/link";
import { requireAdmin } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import { formatDateTime } from "@/lib/format";
import { AssistedSaleForm } from "@/components/admin/assisted-sale-form";
import { OperationForm } from "@/components/admin/operation-form";
import {
  revealAssistedUrl,
  expireAssistedSales,
} from "@/modules/operations/assisted-sales.service";
import { PUBLIC_STOREFRONT_STORE_ID as STORE } from "@/modules/settings/appearance";
export const dynamic = "force-dynamic";
export const metadata = { title: "Links de venda" };
export default async function SalesLinksPage() {
  await requireAdmin();
  await expireAssistedSales();
  const sales = await prisma.assistedSale.findMany({
    where: { storeId: STORE },
    include: {
      lines: { include: { variant: { include: { product: true } } } },
      convertedOrder: { select: { id: true, number: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return (
    <div className="mx-auto max-w-5xl min-w-0 space-y-6">
      <h1 className="text-2xl font-bold">Links de venda</h1>
      <AssistedSaleForm />
      <h2 className="text-lg font-semibold">Links recentes</h2>
      {sales.map((s) => {
        let url = "";
        try {
          url = revealAssistedUrl(s);
        } catch {}
        return (
          <article
            key={s.id}
            className="bg-background min-w-0 space-y-3 rounded-lg border p-4"
          >
            <div className="flex flex-wrap justify-between gap-2">
              <h3 className="font-semibold">{s.customerName || "Venda assistida"}</h3>
              <span className="text-sm">
                {
                  {
                    ACTIVE: "Reserva ativa",
                    CONVERTED: "Pedido criado",
                    EXPIRED: "Expirado",
                    CANCELED: "Encerrado",
                  }[s.status]
                }
              </span>
            </div>
            <p className="text-muted-foreground text-xs">
              Criado {formatDateTime(s.createdAt)} · Válido até{" "}
              {formatDateTime(s.expiresAt)}
            </p>
            <ul className="text-sm">
              {s.lines.map((l) => (
                <li key={l.id}>
                  {l.quantity}× {l.variant.product.name} · {l.variant.sku}
                </li>
              ))}
            </ul>
            <p className="text-sm">{s.note}</p>
            {url && s.status === "ACTIVE" ? (
              <label className="grid gap-1 text-sm">
                Link para compartilhar
                <input className="min-w-0 rounded-md border p-2" readOnly value={url} />
              </label>
            ) : null}
            {s.convertedOrder ? (
              <Link
                className="text-sm underline"
                href={`/admin/pedidos/${s.convertedOrder.id}`}
              >
                {s.convertedOrder.number}
              </Link>
            ) : null}
            {s.status === "ACTIVE" ? (
              <OperationForm
                operation="cancelLink"
                values={{ id: s.id }}
                label="Cancelar link e liberar reserva"
              />
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
