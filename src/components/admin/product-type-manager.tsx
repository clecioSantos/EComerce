"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ProductTypeForm } from "@/components/admin/product-type-form";
import { deleteProductTypeAction, updateProductTypeAction } from "@/modules/admin/admin.actions";

type ProductType = {
  id: string; name: string; slug: string; description: string | null; icon: string | null; isActive: boolean;
  attributes: Array<{ id: string; name: string; isVariantDefining: boolean }>;
};
export function ProductTypeManager({ productTypes }: { productTypes: ProductType[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<{ id: string; name: string; description: string; icon: string | null; isActive: boolean } | null>(null);
  function save() {
    if (!editing) return;
    startTransition(async () => {
      const result = await updateProductTypeAction(editing);
      if (!result.ok) { toast.error(result.error ?? "Erro ao atualizar tipo."); return; }
      toast.success("Tipo de produto atualizado."); setEditing(null); router.refresh();
    });
  }
  function remove(item: ProductType) {
    if (!window.confirm(`Excluir o tipo de produto "${item.name}"?`)) return;
    startTransition(async () => {
      const result = await deleteProductTypeAction(item.id);
      if (!result.ok) { toast.error(result.error ?? "Erro ao excluir tipo."); return; }
      toast.success("Tipo de produto excluído."); router.refresh();
    });
  }
  return <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
    <section className="space-y-3">
      {productTypes.map((item) => <div key={item.id} className="bg-background rounded-lg border p-4">
        <div className="flex items-start justify-between gap-3">
          <div><h2 className="font-semibold">{item.name}</h2><p className="text-muted-foreground text-xs">/{item.slug}</p>{item.description ? <p className="text-muted-foreground mt-1 text-sm">{item.description}</p> : null}</div>
          <div className="flex gap-1">
            <Button type="button" variant="outline" size="icon" aria-label={`Editar ${item.name}`} onClick={() => setEditing({ id: item.id, name: item.name, description: item.description ?? "", icon: item.icon, isActive: item.isActive })}><Pencil className="size-4" /></Button>
            <Button type="button" variant="ghost" size="icon" aria-label={`Excluir ${item.name}`} onClick={() => remove(item)}><Trash2 className="size-4" /></Button>
          </div>
        </div>
        <ul className="mt-3 flex flex-wrap gap-2">{item.attributes.map((attribute) => <li key={attribute.id} className="rounded-full bg-muted px-2 py-1 text-xs">{attribute.name}{attribute.isVariantDefining ? " (variante)" : ""}</li>)}</ul>
      </div>)}
      {productTypes.length === 0 ? <p className="text-muted-foreground text-sm">Nenhum tipo de produto cadastrado.</p> : null}
    </section>
    <div className="bg-background h-fit space-y-4 rounded-lg border p-5">
      {editing ? <>
        <h2 className="text-sm font-semibold">Editar tipo de produto</h2>
        <div className="space-y-2"><Label htmlFor="edit-product-type-name">Nome</Label><Input id="edit-product-type-name" value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} /></div>
        <div className="space-y-2"><Label htmlFor="edit-product-type-description">Descrição</Label><Input id="edit-product-type-description" value={editing.description} onChange={(event) => setEditing({ ...editing, description: event.target.value })} /></div>
        <div className="flex gap-2"><Button onClick={save} disabled={pending || editing.name.trim().length < 2}>{pending ? "Salvando..." : "Salvar alterações"}</Button><Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancelar</Button></div>
      </> : <ProductTypeForm />}
    </div>
  </div>;
}
