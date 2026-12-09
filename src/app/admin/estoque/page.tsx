import { InventoryAdjust } from "@/components/admin/inventory-adjust";
import { VariantLogisticsForm } from "@/components/admin/variant-logistics-form";
import { Badge } from "@/components/ui/badge";
import { prisma } from "@/lib/db/prisma";
import { ChevronDown } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata = { title: "Estoque" };

export default async function AdminInventoryPage() {
  const items = await prisma.inventory.findMany({
    include: {
      variant: {
        include: {
          product: { select: { id: true, name: true } },
          attributes: { include: { attribute: true, attributeValue: true } },
        },
      },
    },
    orderBy: { quantityOnHand: "asc" },
  });
  const groups = new Map<string, { name: string; items: typeof items }>();
  for (const item of items) {
    const product = item.variant.product;
    const group = groups.get(product.id) ?? { name: product.name, items: [] };
    group.items.push(item);
    groups.set(product.id, group);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Estoque</h1>
        <p className="text-muted-foreground text-sm">
          Expanda um produto para consultar suas variantes e editar o estoque. Cada
          combinação mostra todas as suas características. As alterações ficam registradas
          no histórico.
        </p>
      </div>

      <div className="min-w-0 space-y-3">
        {[...groups.entries()]
          .sort((a, b) => a[1].name.localeCompare(b[1].name, "pt-BR"))
          .map(([productId, group]) => {
            const totals = group.items.reduce(
              (sum, item) => ({
                physical: sum.physical + item.quantityOnHand,
                reserved: sum.reserved + item.quantityReserved,
                available:
                  sum.available +
                  item.quantityOnHand -
                  item.quantityReserved -
                  item.quantityQuarantined,
                conditional: sum.conditional + item.quantityOnConditional,
                quarantined: sum.quarantined + item.quantityQuarantined,
              }),
              { physical: 0, reserved: 0, available: 0, conditional: 0, quarantined: 0 },
            );
            const low = group.items.filter(
              (item) =>
                item.quantityOnHand - item.quantityReserved - item.quantityQuarantined <=
                item.reorderLevel,
            ).length;
            return (
              <details
                key={productId}
                className="group bg-background min-w-0 rounded-lg border"
              >
                <summary className="cursor-pointer list-none space-y-3 p-4 [&::-webkit-details-marker]:hidden">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-semibold break-words">{group.name}</h2>
                      <p className="text-muted-foreground text-sm">
                        {group.items.length} variante(s)
                        {low ? ` · ${low} com estoque baixo ou esgotado` : ""}
                      </p>
                    </div>
                    <ChevronDown
                      aria-hidden="true"
                      className="size-5 shrink-0 transition-transform group-open:rotate-180"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
                    <span>
                      Físico: <strong>{totals.physical}</strong>
                    </span>
                    <span>
                      Reservado: <strong>{totals.reserved}</strong>
                    </span>
                    <span>
                      Disponível: <strong>{totals.available}</strong>
                    </span>
                    <span>
                      Em condicional: <strong>{totals.conditional}</strong>
                    </span>
                    <span>
                      Em conferência: <strong>{totals.quarantined}</strong>
                    </span>
                  </div>
                </summary>
                <div className="overflow-x-auto border-t">
                  <table className="w-full text-sm">
                    <caption className="sr-only">
                      Variantes e estoque de {group.name}
                    </caption>
                    <thead className="bg-muted/50 text-left">
                      <tr>
                        <th className="px-4 py-3 font-medium">
                          Características da variante
                        </th>
                        <th className="px-4 py-3 font-medium">SKU</th>
                        <th className="px-4 py-3 font-medium">Físico</th>
                        <th className="px-4 py-3 font-medium">Reservado</th>
                        <th className="px-4 py-3 font-medium">Disponível</th>
                        <th className="px-4 py-3 font-medium">Em condicional</th>
                        <th className="px-4 py-3 font-medium">Em conferência</th>
                        <th className="px-4 py-3 font-medium">Envio</th>
                        <th className="px-4 py-3 font-medium">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {[...group.items]
                        .sort(
                          (a, b) =>
                            a.variant.position - b.variant.position ||
                            a.variant.sku.localeCompare(b.variant.sku),
                        )
                        .map((item) => {
                          const characteristics =
                            [...item.variant.attributes]
                              .sort(
                                (a, b) =>
                                  a.attribute.position - b.attribute.position ||
                                  a.attribute.name.localeCompare(
                                    b.attribute.name,
                                    "pt-BR",
                                  ),
                              )
                              .map(
                                (link) =>
                                  `${link.attribute.name}: ${link.attributeValue.value}`,
                              )
                              .join(" · ") ||
                            item.variant.name ||
                            "Variante única";
                          const available =
                            item.quantityOnHand -
                            item.quantityReserved -
                            item.quantityQuarantined;
                          return (
                            <tr key={item.id}>
                              <td className="min-w-48 px-4 py-3 font-medium">
                                {characteristics}
                              </td>
                              <td className="text-muted-foreground px-4 py-3">
                                {item.variant.sku}
                              </td>
                              <td className="px-4 py-3">{item.quantityOnHand}</td>
                              <td className="px-4 py-3">{item.quantityReserved}</td>
                              <td className="px-4 py-3">
                                {available <= item.reorderLevel ? (
                                  <Badge variant="destructive">{available}</Badge>
                                ) : (
                                  <span>{available}</span>
                                )}
                              </td>
                              <td className="px-4 py-3">{item.quantityOnConditional}</td>
                              <td className="px-4 py-3">{item.quantityQuarantined}</td>
                              <td className="px-4 py-3">
                                <VariantLogisticsForm
                                  variantId={item.variantId}
                                  sku={item.variant.sku}
                                  variantLabel={`${group.name} · ${characteristics}`}
                                  weight={
                                    item.variant.weight == null
                                      ? null
                                      : Number(item.variant.weight)
                                  }
                                  width={
                                    item.variant.width == null
                                      ? null
                                      : Number(item.variant.width)
                                  }
                                  height={
                                    item.variant.height == null
                                      ? null
                                      : Number(item.variant.height)
                                  }
                                  length={
                                    item.variant.length == null
                                      ? null
                                      : Number(item.variant.length)
                                  }
                                />
                              </td>
                              <td className="px-4 py-3">
                                <InventoryAdjust
                                  variantId={item.variantId}
                                  sku={item.variant.sku}
                                  productName={`${group.name} · ${characteristics}`}
                                  quantityOnHand={item.quantityOnHand}
                                  quantityReserved={item.quantityReserved}
                                  quantityOnConditional={item.quantityOnConditional}
                                  quantityQuarantined={item.quantityQuarantined}
                                  reorderLevel={item.reorderLevel}
                                  allowBackorder={item.allowBackorder}
                                />
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </details>
            );
          })}
        {items.length === 0 ? (
          <p className="text-muted-foreground rounded-lg border p-8 text-center">
            Nenhum item em estoque.
          </p>
        ) : null}
      </div>
    </div>
  );
}
