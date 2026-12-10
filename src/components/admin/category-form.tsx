"use client";

import { Pencil, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createCategoryAction,
  updateCategoryAction,
  deleteCategoryAction,
} from "@/modules/admin/admin.actions";

import {
  CategoryLogisticsFields,
  emptyLogisticsDraft,
  type LogisticsDraft,
} from "./category-logistics-fields";
import { categoryLogisticsSchema } from "@/modules/categories/logistics-schema";
import { LOGISTICS_FIELDS, type LogisticsCategory } from "@/modules/shipping/logistics";
import { CURRENT_STORE_ID } from "@/lib/store-context";

interface AdminCategory extends LogisticsCategory {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  position: number;
  depth: number;
  isActive: boolean;
}
export function CategoryForm({ categories }: { categories: AdminCategory[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [logistics, setLogistics] = useState<LogisticsDraft>(emptyLogisticsDraft);
  const [editLogistics, setEditLogistics] = useState<LogisticsDraft>(emptyLogisticsDraft);
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("none");
  const [editing, setEditing] = useState<AdminCategory | null>(null);
  const [editName, setEditName] = useState("");
  const [editParentId, setEditParentId] = useState("none");
  function create() {
    startTransition(async () => {
      const result = await createCategoryAction({
        name,
        parentId: parentId === "none" ? null : parentId,
        ...logistics,
      });
      if (!result.ok) {
        toast.error(result.error ?? "Erro ao criar categoria.");
        return;
      }
      toast.success("Categoria criada.");
      setName("");
      setParentId("none");
      setLogistics(emptyLogisticsDraft());
      router.refresh();
    });
  }
  function beginEdit(category: AdminCategory) {
    setEditLogistics(
      Object.fromEntries(
        LOGISTICS_FIELDS.map((field) => [
          field,
          category[field] == null ? "" : String(category[field]).replace(".", ","),
        ]),
      ) as LogisticsDraft,
    );
    setEditing(category);
    setEditName(category.name);
    setEditParentId(category.parentId ?? "none");
  }
  function saveEdit() {
    if (!editing) return;
    startTransition(async () => {
      const result = await updateCategoryAction({
        ...editLogistics,
        id: editing.id,
        name: editName,
        parentId: editParentId === "none" ? null : editParentId,
        position: editing.position,
        isActive: editing.isActive,
      });
      if (!result.ok) {
        toast.error(result.error ?? "Erro ao atualizar categoria.");
        return;
      }
      toast.success("Categoria atualizada.");
      setEditing(null);
      router.refresh();
    });
  }
  function remove(category: AdminCategory) {
    if (
      !window.confirm(
        `Excluir a categoria "${category.name}"? Produtos ficarão sem categoria e subcategorias virarão categorias raiz.`,
      )
    )
      return;
    startTransition(async () => {
      const result = await deleteCategoryAction(category.id);
      if (!result.ok) {
        toast.error(result.error ?? "Erro ao excluir categoria.");
        return;
      }
      toast.success("Categoria excluída.");
      if (editing?.id === category.id) setEditing(null);
      router.refresh();
    });
  }
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="bg-background min-w-0 rounded-lg border p-5">
        <h2 className="mb-4 text-sm font-semibold">Categorias cadastradas</h2>
        <ul className="space-y-2">
          {categories.map((category) => (
            <li
              key={category.id}
              className="flex items-center justify-between gap-3 rounded-md border p-3"
            >
              <div
                className="min-w-0"
                style={{ paddingLeft: `${category.depth * 12}px` }}
              >
                <p className="truncate text-sm font-medium">{category.name}</p>
                <p className="text-muted-foreground text-xs">/{category.slug}</p>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={`Editar ${category.name}`}
                  onClick={() => beginEdit(category)}
                >
                  <Pencil className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Excluir ${category.name}`}
                  onClick={() => remove(category)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </li>
          ))}
          {categories.length === 0 ? (
            <li className="text-muted-foreground text-sm">
              Nenhuma categoria cadastrada.
            </li>
          ) : null}
        </ul>
      </section>
      <section className="bg-background h-fit min-w-0 space-y-4 rounded-lg border p-5">
        {editing ? (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Editar categoria</h2>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setEditing(null)}
                aria-label="Cancelar edição"
              >
                <X className="size-4" />
              </Button>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-category-name">Nome</Label>
              <Input
                id="edit-category-name"
                value={editName}
                onChange={(event) => setEditName(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Categoria pai</Label>
              <Select
                value={editParentId}
                onValueChange={(value) => value && setEditParentId(value)}
              >
                <SelectTrigger>
                  <SelectValue>
                    {(value) =>
                      value === "none"
                        ? "Nenhuma (raiz)"
                        : (categories.find((item) => item.id === value)?.name ??
                          "Selecione")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhuma (raiz)</SelectItem>
                  {categories
                    .filter((item) => item.id !== editing.id)
                    .map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <CategoryLogisticsFields
              value={editLogistics}
              onChange={setEditLogistics}
              parentId={editParentId}
              categories={categories}
              storeId={editing.storeId}
              prefix="edit-logistics"
            />
            <Button
              onClick={saveEdit}
              disabled={
                pending ||
                editName.trim().length < 2 ||
                !categoryLogisticsSchema.safeParse(editLogistics).success
              }
            >
              {pending ? "Salvando..." : "Salvar alterações"}
            </Button>
          </>
        ) : (
          <>
            <h2 className="text-sm font-semibold">Nova categoria</h2>
            <div className="space-y-2">
              <Label htmlFor="category-name">Nome</Label>
              <Input
                id="category-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Camisetas"
              />
            </div>
            <div className="space-y-2">
              <Label>Categoria pai</Label>
              <Select
                value={parentId}
                onValueChange={(value) => value && setParentId(value)}
              >
                <SelectTrigger>
                  <SelectValue>
                    {(value) =>
                      value === "none"
                        ? "Nenhuma (raiz)"
                        : (categories.find((category) => category.id === value)?.name ??
                          "Selecione")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhuma (raiz)</SelectItem>
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <CategoryLogisticsFields
              value={logistics}
              onChange={setLogistics}
              parentId={parentId}
              categories={categories}
              storeId={CURRENT_STORE_ID}
              prefix="new-logistics"
            />
            <Button
              onClick={create}
              disabled={
                pending ||
                name.trim().length < 2 ||
                !categoryLogisticsSchema.safeParse(logistics).success
              }
            >
              <Plus className="mr-1 size-4" />
              {pending ? "Criando..." : "Criar categoria"}
            </Button>
          </>
        )}
      </section>
    </div>
  );
}
