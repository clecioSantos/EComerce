"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addAttributeOption } from "@/modules/catalog/attribute-option.actions";
import type { AttributeDTO, AttributeValueDTO } from "@/modules/products/types";

export function AttributeOptionInput({
  attribute,
  disabled,
  onAdded,
  onPendingChange,
}: {
  attribute: AttributeDTO;
  disabled?: boolean;
  onAdded: (option: AttributeValueDTO) => void;
  onPendingChange: (pending: boolean) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!["SELECT", "MULTI_SELECT", "COLOR"].includes(attribute.type)) return null;

  async function save() {
    if (pending || disabled || !value.trim()) return;
    setPending(true);
    onPendingChange(true);
    setError(null);
    try {
      const result = await addAttributeOption({ attributeId: attribute.id, value });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onAdded(result.option);
      toast.success(`Opção “${result.option.value}” disponível em ${attribute.name}.`);
      setValue("");
      setOpen(false);
    } catch {
      setError("Não foi possível adicionar a opção. Tente novamente.");
    } finally {
      setPending(false);
      onPendingChange(false);
    }
  }

  return open ? (
    <div className="space-y-2 rounded-md border p-3">
      <Label htmlFor={id}>Nova opção em {attribute.name}</Label>
      <div className="flex flex-wrap gap-2">
        <Input
          id={id}
          autoFocus
          maxLength={120}
          value={value}
          disabled={pending || disabled}
          className="min-w-0 flex-1"
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void save();
            }
          }}
        />
        <Button
          type="button"
          size="sm"
          onClick={() => void save()}
          disabled={pending || disabled || !value.trim()}
        >
          {pending ? "Adicionando..." : "Adicionar opção"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
        >
          Cancelar
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">
        A opção ficará disponível também para outros produtos deste tipo.
      </p>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  ) : (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={disabled}
      onClick={() => setOpen(true)}
    >
      + Nova opção em {attribute.name}
    </Button>
  );
}
