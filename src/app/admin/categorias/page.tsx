import { CategoryForm } from "@/components/admin/category-form";
import { listAllCategories } from "@/modules/categories/category.service";
import { buildCategoryTree, type CategoryNode } from "@/modules/categories/tree";

export const dynamic = "force-dynamic";
export const metadata = { title: "Categorias" };
type AdminCategory = Awaited<ReturnType<typeof listAllCategories>>[number];
interface FlatCategory extends AdminCategory {
  depth: number;
}
function flatten(nodes: CategoryNode<AdminCategory>[], depth = 0): FlatCategory[] {
  return nodes.flatMap((node) => [
    { ...node.category, depth },
    ...flatten(node.children, depth + 1),
  ]);
}
export default async function AdminCategoriesPage() {
  const flat = flatten(buildCategoryTree(await listAllCategories()));
  const categories = flat.map(({ weight, height, width, length, ...category }) => ({
    ...category,
    weight: weight == null ? null : Number(weight),
    height: height == null ? null : Number(height),
    width: width == null ? null : Number(width),
    length: length == null ? null : Number(length),
  }));
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Categorias</h1>
        <p className="text-muted-foreground text-sm">
          Gerencie as categorias e sua hierarquia.
        </p>
      </div>
      <CategoryForm categories={categories} />
    </div>
  );
}
