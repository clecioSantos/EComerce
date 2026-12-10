"use client";

import { Pencil, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { createAttributeAction, updateAttributeAction, deleteAttributeAction } from "@/modules/admin/admin.actions";
import type { ProductTypeDTO } from "@/modules/products/types";

const ATTRIBUTE_TYPES = ["TEXT","NUMBER","BOOLEAN","SELECT","MULTI_SELECT","DATE","COLOR","RANGE","DIMENSION"] as const;
type Attribute = {
  id: string; name: string; slug: string; type: (typeof ATTRIBUTE_TYPES)[number];
  productTypeId: string; productType: { name: string };
  isRequired: boolean; allowMultiple: boolean; isFilterable: boolean; isVariantDefining: boolean;
  values: Array<{ id: string; value: string; position: number }>;
};
type Draft = {
  id: string; productTypeId: string; name: string; type: (typeof ATTRIBUTE_TYPES)[number];
  isRequired: boolean; allowMultiple: boolean; isFilterable: boolean; isVariantDefining: boolean; values: string;
};

export function AttributeForm({ productTypes, attributes }: { productTypes: ProductTypeDTO[]; attributes: Attribute[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [productTypeId, setProductTypeId] = useState(productTypes[0]?.id ?? "");
  const [name, setName] = useState("");
  const [type, setType] = useState<(typeof ATTRIBUTE_TYPES)[number]>("SELECT");
  const [values, setValues] = useState("");
  const [isVariantDefining, setIsVariantDefining] = useState(false);
  const [isFilterable, setIsFilterable] = useState(false);
  const [isRequired, setIsRequired] = useState(false);
  const [editing, setEditing] = useState<Draft | null>(null);

  function beginEdit(item: Attribute) {
    setEditing({
      id: item.id, productTypeId: item.productTypeId, name: item.name, type: item.type,
      isRequired: item.isRequired, allowMultiple: item.allowMultiple,
      isFilterable: item.isFilterable, isVariantDefining: item.isVariantDefining,
      values: item.values.map((value) => value.value).join(", "),
    });
  }
  function saveEdit() {
    if (!editing) return;
    startTransition(async () => {
      const result = await updateAttributeAction({
        ...editing, values: editing.values.split(",").map((value) => value.trim()).filter(Boolean),
      });
      if (!result.ok) { toast.error(result.error ?? "Erro ao atualizar atributo."); return; }
      toast.success("Atributo atualizado."); setEditing(null); router.refresh();
    });
  }
  function remove(item: Attribute) {
    if (!window.confirm(`Excluir o atributo "${item.name}"?`)) return;
    startTransition(async () => {
      const result = await deleteAttributeAction(item.id);
      if (!result.ok) { toast.error(result.error ?? "Erro ao excluir atributo."); return; }
      toast.success("Atributo excluído."); if (editing?.id === item.id) setEditing(null); router.refresh();
    });
  }
  function submit() {
    startTransition(async () => {
      const result = await createAttributeAction({
        productTypeId, name, slug: undefined, type, description: null, unit: null,
        isRequired, allowMultiple: type === "MULTI_SELECT", isFilterable, isVariantDefining,
        position: 0, metadata: null,
        values: values.split(",").map((value) => value.trim()).filter(Boolean).map((value, index) => ({ value, slug: undefined, position: index, metadata: null })),
      });
      if (!result.ok) { toast.error(result.error ?? "Erro ao criar atributo."); return; }
      toast.success("Atributo criado."); setName(""); setValues(""); router.refresh();
    });
  }
  return <div className="grid gap-6 lg:grid-cols-[1fr_420px]">
    <section className="bg-background overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left"><tr><th className="px-4 py-3 font-medium">Atributo</th><th className="px-4 py-3 font-medium">Tipo / valores</th><th className="px-4 py-3 font-medium">Flags</th><th className="px-4 py-3 font-medium">Ações</th></tr></thead>
        <tbody className="divide-y">
          {attributes.map((item) => <tr key={item.id}>
            <td className="px-4 py-3"><span className="font-medium">{item.name}</span><span className="text-muted-foreground block text-xs">{item.productType.name} · /{item.slug}</span></td>
            <td className="px-4 py-3"><span>{item.type}</span>{item.values.length ? <span className="text-muted-foreground block text-xs">{item.values.map((value) => value.value).join(", ")}</span> : null}</td>
            <td className="px-4 py-3"><div className="flex flex-wrap gap-1">{item.isVariantDefining ? "variante " : ""}{item.isFilterable ? "filtro " : ""}{item.isRequired ? "obrigatório" : ""}</div></td>
            <td className="px-4 py-3"><div className="flex gap-1"><Button type="button" size="icon" variant="outline" aria-label={`Editar ${item.name}`} onClick={() => beginEdit(item)}><Pencil className="size-4" /></Button><Button type="button" size="icon" variant="ghost" aria-label={`Excluir ${item.name}`} onClick={() => remove(item)}><Trash2 className="size-4" /></Button></div></td>
          </tr>)}
          {attributes.length === 0 ? <tr><td colSpan={4} className="text-muted-foreground px-4 py-8 text-center">Nenhum atributo cadastrado.</td></tr> : null}
        </tbody>
      </table>
    </section>
    <section className="bg-background h-fit space-y-4 rounded-lg border p-5">
      {editing ? <>
        <div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Editar atributo</h2><Button type="button" size="icon" variant="ghost" onClick={() => setEditing(null)} aria-label="Cancelar edição"><X className="size-4" /></Button></div>
        <div className="space-y-2"><Label>Tipo de produto</Label><Select value={editing.productTypeId} onValueChange={(value) => value && setEditing({ ...editing, productTypeId: value })}><SelectTrigger><SelectValue>{(value) => productTypes.find((item) => item.id === value)?.name ?? "Selecione"}</SelectValue></SelectTrigger><SelectContent>{productTypes.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2"><Label htmlFor="edit-attribute-name">Nome</Label><Input id="edit-attribute-name" value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} /></div>
        <div className="space-y-2"><Label>Tipo</Label><Select value={editing.type} onValueChange={(value) => setEditing({ ...editing, type: value as Draft["type"], allowMultiple: value === "MULTI_SELECT" })}><SelectTrigger><SelectValue>{(value) => (({ TEXT: "Texto", NUMBER: "Número", BOOLEAN: "Sim/Não", SELECT: "Seleção única", MULTI_SELECT: "Seleção múltipla", DATE: "Data", COLOR: "Cor", RANGE: "Faixa", DIMENSION: "Dimensão" } as Record<string, string>)[String(value)] ?? String(value ?? ""))}</SelectValue></SelectTrigger><SelectContent>{ATTRIBUTE_TYPES.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2"><Label htmlFor="edit-attribute-values">Valores (separados por vírgula)</Label><Input id="edit-attribute-values" value={editing.values} onChange={(event) => setEditing({ ...editing, values: event.target.value })} /></div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><Switch checked={editing.isVariantDefining} onCheckedChange={(value) => setEditing({ ...editing, isVariantDefining: value })} />Define variante</label>
          <label className="flex items-center gap-2"><Switch checked={editing.isFilterable} onCheckedChange={(value) => setEditing({ ...editing, isFilterable: value })} />Filtrável</label>
          <label className="flex items-center gap-2"><Switch checked={editing.isRequired} onCheckedChange={(value) => setEditing({ ...editing, isRequired: value })} />Obrigatório</label>
        </div>
        <div className="flex gap-2"><Button onClick={saveEdit} disabled={pending || !editing.name.trim()}>{pending ? "Salvando..." : "Salvar alterações"}</Button><Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancelar</Button></div>
      </> : <>
        <h2 className="text-sm font-semibold">Novo atributo</h2>
        <div className="space-y-2"><Label>Tipo de produto</Label><Select value={productTypeId} onValueChange={(value) => value && setProductTypeId(value)}><SelectTrigger><SelectValue>{(value) => productTypes.find((item) => item.id === value)?.name ?? "Selecione"}</SelectValue></SelectTrigger><SelectContent>{productTypes.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2"><Label htmlFor="attr-name">Nome</Label><Input id="attr-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Material" /></div>
        <div className="space-y-2"><Label>Tipo</Label><Select value={type} onValueChange={(value) => setType(value as Draft["type"])}><SelectTrigger><SelectValue>{(value) => (({ TEXT: "Texto", NUMBER: "Número", BOOLEAN: "Sim/Não", SELECT: "Seleção única", MULTI_SELECT: "Seleção múltipla", DATE: "Data", COLOR: "Cor", RANGE: "Faixa", DIMENSION: "Dimensão" } as Record<string, string>)[String(value)] ?? String(value ?? ""))}</SelectValue></SelectTrigger><SelectContent>{ATTRIBUTE_TYPES.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2"><Label htmlFor="attr-values">Valores (separados por vírgula)</Label><Input id="attr-values" value={values} onChange={(event) => setValues(event.target.value)} placeholder="Algodão, Poliéster" /></div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><Switch checked={isVariantDefining} onCheckedChange={setIsVariantDefining} />Define variante</label>
          <label className="flex items-center gap-2"><Switch checked={isFilterable} onCheckedChange={setIsFilterable} />Filtrável</label>
          <label className="flex items-center gap-2"><Switch checked={isRequired} onCheckedChange={setIsRequired} />Obrigatório</label>
        </div>
        <Button onClick={submit} disabled={pending || !name.trim() || !productTypeId}>{pending ? "Criando..." : <><Plus className="mr-1 size-4" />Criar atributo</>}</Button>
      </>}
    </section>
  </div>;
}
