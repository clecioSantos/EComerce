import Link from "next/link";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import { CancelRestockButton } from "@/components/account/cancel-restock-button";
export const dynamic = "force-dynamic";
export const metadata = { title: "Meus avisos de reposição" };
export default async function MyRestockPage() {
  const user = await requireUser();
  const subscriptions = await prisma.restockSubscription.findMany({
    where: { userId: user.id },
    include: {
      variant: {
        include: {
          product: true,
          attributes: { include: { attribute: true, attributeValue: true } },
        },
      },
      jobs: { orderBy: { createdAt: "desc" }, take: 1 },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-8">
      <h1 className="text-2xl font-bold">Meus avisos de reposição</h1>
      <p className="text-muted-foreground text-sm">
        Um aviso no WhatsApp para a combinação escolhida, sem reserva automática de
        estoque.
      </p>
      {subscriptions.length === 0 ? (
        <p>Você ainda não pediu avisos de reposição.</p>
      ) : (
        subscriptions.map((s) => {
          const job = s.jobs[0],
            label =
              s.status === "CANCELED"
                ? "Cancelado"
                : job?.status === "UNKNOWN"
                  ? "Entrega em conferência"
                  : job?.status === "FAILED"
                    ? "Loja verificando o envio"
                    : s.status === "WAITING"
                      ? "Aguardando reposição"
                      : s.status === "QUEUED"
                        ? "Aviso em fila"
                        : "Aviso enviado ao WhatsApp";
          return (
            <article className="bg-background space-y-2 rounded-lg border p-4" key={s.id}>
              <Link
                className="font-semibold underline"
                href={`/produtos/${s.variant.product.slug}`}
              >
                {s.variant.product.name}
              </Link>
              <p className="text-sm">
                {s.variant.attributes
                  .map((a) => `${a.attribute.name}: ${a.attributeValue.value}`)
                  .join(" · ") ||
                  s.variant.name ||
                  s.variant.sku}
              </p>
              <p className="text-muted-foreground text-sm">
                WhatsApp: +{s.recipient} · {label}
              </p>
              {s.status !== "CANCELED" ? <CancelRestockButton id={s.id} /> : null}
            </article>
          );
        })
      )}
    </div>
  );
}
