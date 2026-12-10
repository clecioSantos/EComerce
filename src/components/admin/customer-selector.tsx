"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { searchContactsAction } from "@/modules/operations/operations.actions";
export type SelectedContact = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
};
export function CustomerSelector({
  onSelect,
  disabled = false,
}: {
  onSelect: (c: SelectedContact) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState(""),
    [contacts, setContacts] = useState<SelectedContact[]>([]),
    [pending, start] = useTransition();
  return (
    <div className="space-y-2 rounded-md border p-3">
      <p className="text-sm font-medium">Vincular cliente do histórico (opcional)</p>
      <div className="flex gap-2">
        <Input
          aria-label="Buscar cliente do histórico"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          disabled={disabled}
          placeholder="Nome, e-mail ou telefone"
        />
        <Button
          type="button"
          variant="outline"
          disabled={disabled || pending}
          onClick={() =>
            start(async () => {
              const r = await searchContactsAction(query);
              if (r.ok) setContacts(r.contacts);
              else toast.error(r.error);
            })
          }
        >
          Buscar cliente
        </Button>
      </div>
      <ul className="max-h-48 divide-y overflow-y-auto">
        {contacts.map((c) => (
          <li className="flex items-center justify-between gap-2 py-2 text-sm" key={c.id}>
            <span>
              {c.name} · {c.email ?? c.phone ?? "Sem contato"}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => {
                onSelect(c);
                setContacts([]);
                toast.success("Cliente vinculado.");
              }}
            >
              Selecionar cliente
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
