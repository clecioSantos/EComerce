import { AttributeForm } from "@/components/admin/attribute-form";
import { prisma } from "@/lib/db/prisma";
import { listProductTypes } from "@/modules/catalog/product-type.service";

export const dynamic = "force-dynamic";
export const metadata = { title: "Atributos" };

export default async function AdminAttributesPage() {
  const [productTypes, records] = await Promise.all([
    listProductTypes(),
    prisma.productAttribute.findMany({
      include: { productType: { select: { name: true } }, values: { orderBy: { position: "asc" } } },
      orderBy: [{ productTypeId: "asc" }, { position: "asc" }],
    }),
  ]);
  const attributes = records.map((item) => ({
    id: item.id, name: item.name, slug: item.slug, type: item.type,
    productTypeId: item.productTypeId, productType: item.productType,
    isRequired: item.isRequired, allowMultiple: item.allowMultiple,
    isFilterable: item.isFilterable, isVariantDefining: item.isVariantDefining,
    values: item.values.map((value) => ({ id: value.id, value: value.value, position: value.position })),
  }));
  return <div className="space-y-6">
    <div><h1 className="text-2xl font-bold tracking-tight">Atributos</h1><p className="text-muted-foreground text-sm">Gerencie os atributos e seus valores para cada tipo de produto.</p></div>
    {productTypes.length > 0
      ? <AttributeForm productTypes={productTypes} attributes={attributes} />
      : <p className="text-muted-foreground text-sm">Crie um tipo de produto antes de adicionar atributos.</p>}
  </div>;
}
