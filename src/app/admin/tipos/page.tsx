import { ProductTypeManager } from "@/components/admin/product-type-manager";
import { listProductTypes } from "@/modules/catalog/product-type.service";
export const dynamic = "force-dynamic";
export const metadata = { title: "Tipos de produto" };
export default async function AdminProductTypesPage() {
  const productTypes = await listProductTypes();
  return <div className="space-y-6">
    <div><h1 className="text-2xl font-bold tracking-tight">Tipos de produto</h1><p className="text-muted-foreground text-sm">Gerencie os tipos e os atributos disponíveis para cada produto.</p></div>
    <ProductTypeManager productTypes={productTypes} />
  </div>;
}
