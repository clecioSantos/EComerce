import { CategoryForm } from "@/components/admin/category-form";
import { listAllCategories } from "@/modules/categories/category.service";
import { buildCategoryTree, type CategoryNode, type CategoryLike } from "@/modules/categories/tree";

export const dynamic = "force-dynamic";
export const metadata = { title: "Categorias" };
interface FlatCategory extends CategoryLike { depth: number; isActive: boolean }
function flatten(nodes: CategoryNode<CategoryLike & { isActive: boolean }>[], depth = 0): FlatCategory[] {
  return nodes.flatMap((node) => [{ ...node.category, depth }, ...flatten(node.children, depth + 1)]);
}
export default async function AdminCategoriesPage() {
  const flat = flatten(buildCategoryTree(await listAllCategories()));
  const categories = flat.map(({ id, name, slug, parentId, position, depth, isActive }) => ({ id, name, slug, parentId, position, depth, isActive }));
  return <div className="space-y-6">
    <div><h1 className="text-2xl font-bold tracking-tight">Categorias</h1><p className="text-muted-foreground text-sm">Gerencie as categorias e sua hierarquia.</p></div>
    <CategoryForm categories={categories} />
  </div>;
}
