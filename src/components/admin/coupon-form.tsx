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
import { createCouponAction, updateCouponAction, deleteCouponAction } from "@/modules/admin/admin.actions";

type CouponType = "PERCENTAGE" | "FIXED_AMOUNT" | "FREE_SHIPPING";
type Coupon = {
  id: string; code: string; description: string | null; type: CouponType; value: number;
  minSubtotal: number | null; maxUses: number | null; maxUsesPerUser: number | null;
  usedCount: number; isActive: boolean; startsAt: Date | null; endsAt: Date | null;
};
type Draft = {
  id?: string; code: string; description: string; type: CouponType; value: string;
  minSubtotal: string; maxUses: string; maxUsesPerUser: string;
  isActive: boolean; startsAt: string; endsAt: string;
};
const emptyDraft = (): Draft => ({ code: "", description: "", type: "PERCENTAGE", value: "10", minSubtotal: "", maxUses: "", maxUsesPerUser: "", isActive: true, startsAt: "", endsAt: "" });
function dateInput(value: Date | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export function CouponForm({ coupons }: { coupons: Coupon[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const editing = Boolean(draft.id);
  function beginEdit(item: Coupon) {
    setDraft({
      id: item.id, code: item.code, description: item.description ?? "", type: item.type,
      value: String(item.value), minSubtotal: item.minSubtotal == null ? "" : String(item.minSubtotal),
      maxUses: item.maxUses == null ? "" : String(item.maxUses),
      maxUsesPerUser: item.maxUsesPerUser == null ? "" : String(item.maxUsesPerUser),
      isActive: item.isActive, startsAt: dateInput(item.startsAt), endsAt: dateInput(item.endsAt),
    });
  }
  function payload() {
    return {
      code: draft.code, description: draft.description || null, type: draft.type,
      value: draft.type === "FREE_SHIPPING" ? 0 : Number(draft.value),
      minSubtotal: draft.minSubtotal ? Number(draft.minSubtotal) : null,
      maxUses: draft.maxUses ? Number(draft.maxUses) : null,
      maxUsesPerUser: draft.maxUsesPerUser ? Number(draft.maxUsesPerUser) : null,
      isActive: draft.isActive,
      startsAt: draft.startsAt ? new Date(draft.startsAt).toISOString() : null,
      endsAt: draft.endsAt ? new Date(draft.endsAt).toISOString() : null,
    };
  }
  function submit() {
    if (draft.code.trim().length < 3) return toast.error("Informe um código com ao menos 3 caracteres.");
    startTransition(async () => {
      const result = editing ? await updateCouponAction({ id: draft.id, ...payload() }) : await createCouponAction(payload());
      if (!result.ok) { toast.error(result.error ?? "Não foi possível salvar o cupom."); return; }
      toast.success(editing ? "Cupom atualizado." : "Cupom criado."); setDraft(emptyDraft()); router.refresh();
    });
  }
  function remove(item: Coupon) {
    if (!window.confirm(`Excluir o cupom "${item.code}"?`)) return;
    startTransition(async () => {
      const result = await deleteCouponAction(item.id);
      if (!result.ok) { toast.error(result.error ?? "Erro ao excluir cupom."); return; }
      toast.success("Cupom excluído."); if (draft.id === item.id) setDraft(emptyDraft()); router.refresh();
    });
  }
  return <div className="grid gap-6 lg:grid-cols-[1fr_420px]">
    <section className="bg-background overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left"><tr><th className="px-4 py-3 font-medium">Código</th><th className="px-4 py-3 font-medium">Desconto</th><th className="px-4 py-3 font-medium">Usos</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Ações</th></tr></thead>
        <tbody className="divide-y">
          {coupons.map((item) => <tr key={item.id}>
            <td className="px-4 py-3"><span className="font-semibold">{item.code}</span>{item.description ? <span className="text-muted-foreground block text-xs">{item.description}</span> : null}</td>
            <td className="px-4 py-3">{item.type === "PERCENTAGE" ? `${item.value}%` : item.type === "FREE_SHIPPING" ? "Frete grátis" : `R$ ${item.value.toFixed(2)}`}</td>
            <td className="px-4 py-3">{item.usedCount}{item.maxUses ? ` / ${item.maxUses}` : ""}</td>
            <td className="px-4 py-3">{item.isActive ? "Ativo" : "Inativo"}</td>
            <td className="px-4 py-3"><div className="flex gap-1"><Button type="button" size="icon" variant="outline" aria-label={`Editar ${item.code}`} onClick={() => beginEdit(item)}><Pencil className="size-4" /></Button><Button type="button" size="icon" variant="ghost" aria-label={`Excluir ${item.code}`} onClick={() => remove(item)}><Trash2 className="size-4" /></Button></div></td>
          </tr>)}
          {coupons.length === 0 ? <tr><td colSpan={5} className="text-muted-foreground px-4 py-8 text-center">Nenhum cupom cadastrado.</td></tr> : null}
        </tbody>
      </table>
    </section>
    <section className="bg-background h-fit space-y-4 rounded-lg border p-5">
      <div className="flex items-center justify-between"><h2 className="text-sm font-semibold">{editing ? "Editar cupom" : "Novo cupom"}</h2>{editing ? <Button type="button" size="icon" variant="ghost" onClick={() => setDraft(emptyDraft())} aria-label="Cancelar edição"><X className="size-4" /></Button> : null}</div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2"><Label htmlFor="coupon-code">Código</Label><Input id="coupon-code" value={draft.code} onChange={(event) => setDraft({ ...draft, code: event.target.value.toUpperCase() })} placeholder="BEMVINDO10" /></div>
        <div className="space-y-2"><Label>Tipo</Label><Select value={draft.type} onValueChange={(value) => setDraft({ ...draft, type: value as CouponType })}><SelectTrigger><SelectValue>{(value) => (({ PERCENTAGE: "Percentual", FIXED_AMOUNT: "Valor fixo", FREE_SHIPPING: "Frete grátis" } as Record<string, string>)[String(value)] ?? "Selecione")}</SelectValue></SelectTrigger><SelectContent><SelectItem value="PERCENTAGE">Percentual</SelectItem><SelectItem value="FIXED_AMOUNT">Valor fixo</SelectItem><SelectItem value="FREE_SHIPPING">Frete grátis</SelectItem></SelectContent></Select></div>
        {draft.type !== "FREE_SHIPPING" ? <div className="space-y-2"><Label htmlFor="coupon-value">{draft.type === "PERCENTAGE" ? "Percentual (%)" : "Valor (R$)"}</Label><Input id="coupon-value" type="number" min="0" step="0.01" value={draft.value} onChange={(event) => setDraft({ ...draft, value: event.target.value })} /></div> : null}
        <div className="space-y-2"><Label htmlFor="coupon-min">Subtotal mínimo (R$)</Label><Input id="coupon-min" type="number" min="0" step="0.01" value={draft.minSubtotal} onChange={(event) => setDraft({ ...draft, minSubtotal: event.target.value })} /></div>
        <div className="space-y-2"><Label htmlFor="coupon-max">Limite total de usos</Label><Input id="coupon-max" type="number" min="1" value={draft.maxUses} onChange={(event) => setDraft({ ...draft, maxUses: event.target.value })} /></div>
        <div className="space-y-2"><Label htmlFor="coupon-user-max">Usos por cliente</Label><Input id="coupon-user-max" type="number" min="1" value={draft.maxUsesPerUser} onChange={(event) => setDraft({ ...draft, maxUsesPerUser: event.target.value })} /></div>
        <div className="space-y-2 sm:col-span-2"><Label htmlFor="coupon-description">Descrição</Label><Input id="coupon-description" value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></div>
        <div className="space-y-2"><Label htmlFor="coupon-start">Início</Label><Input id="coupon-start" type="datetime-local" value={draft.startsAt} onChange={(event) => setDraft({ ...draft, startsAt: event.target.value })} /></div>
        <div className="space-y-2"><Label htmlFor="coupon-end">Término</Label><Input id="coupon-end" type="datetime-local" value={draft.endsAt} onChange={(event) => setDraft({ ...draft, endsAt: event.target.value })} /></div>
      </div>
      <label className="flex items-center gap-2 text-sm"><Switch checked={draft.isActive} onCheckedChange={(value) => setDraft({ ...draft, isActive: value })} />Cupom ativo</label>
      <div className="flex gap-2"><Button onClick={submit} disabled={pending || draft.code.trim().length < 3 || (draft.type === "PERCENTAGE" && (Number(draft.value) <= 0 || Number(draft.value) > 100))}>{pending ? "Salvando..." : editing ? "Salvar alterações" : <><Plus className="mr-1 size-4" />Criar cupom</>}</Button>{editing ? <Button type="button" variant="outline" onClick={() => setDraft(emptyDraft())}>Cancelar</Button> : null}</div>
    </section>
  </div>;
}
