"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency } from "@/lib/format";
import { issueManualGiftCardAction } from "@/modules/gift-cards/gift-card.actions";
import { manualGiftCardSchema, parseReais } from "@/modules/gift-cards/rules";

export function CreateGiftCardButton({ amounts }: { amounts: number[] }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [reference, setReference] = useState("");
  const [attempt, setAttempt] = useState<{
    key: string;
    amount: number;
    paymentReference: string;
  } | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!pending) setOpen(nextOpen);
      }}
    >
      <DialogTrigger render={<Button />}>
        <Plus aria-hidden="true" />
        Criar cartão de presente
      </DialogTrigger>
      <DialogContent
        showCloseButton={!pending}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>Criar cartão presencial</DialogTitle>
          <DialogDescription>
            O cartão fica válido imediatamente, sem cobrança online. Receba o pagamento
            pessoalmente.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const amount = parseReais(value);
            const paymentReference = reference.trim();
            const current =
              attempt?.amount === amount && attempt.paymentReference === paymentReference
                ? attempt
                : { key: crypto.randomUUID(), amount, paymentReference };
            const parsed = manualGiftCardSchema.safeParse({
              amount,
              paymentReference,
              issueKey: current.key,
            });
            if (!parsed.success) {
              toast.error(
                "Informe um valor entre R$ 1,00 e R$ 100.000,00, com até duas casas decimais.",
              );
              return;
            }
            setAttempt(current);
            startTransition(async () => {
              const result = await issueManualGiftCardAction(parsed.data);
              if (!result.ok || !result.token) {
                toast.error(result.error ?? "Não foi possível criar o cartão.");
                return;
              }
              setOpen(false);
              setAttempt(null);
              setValue("");
              setReference("");
              toast.success("Cartão criado. O PDF já está disponível.");
              router.push(`/admin/cartoes-presente/${result.token}`);
              router.refresh();
            });
          }}
        >
          <fieldset disabled={pending} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="manual-gift-value">Valor do cartão (R$)</Label>
              <Input
                id="manual-gift-value"
                inputMode="decimal"
                autoComplete="off"
                required
                value={value}
                onChange={(event) => setValue(event.target.value)}
                placeholder="100,00"
              />
              {amounts.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {amounts.map((amount) => (
                    <Button
                      key={amount}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setValue((amount / 100).toFixed(2).replace(".", ","))
                      }
                    >
                      {formatCurrency(amount / 100)}
                    </Button>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="manual-gift-reference">
                Referência do pagamento presencial (opcional)
              </Label>
              <Input
                id="manual-gift-reference"
                maxLength={200}
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder="Ex.: recibo ou identificação da venda"
              />
            </div>
            <p className="text-muted-foreground text-xs">
              Uso único no site ou na loja física, sem saldo remanescente.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit">
                {pending ? "Criando..." : "Criar cartão sem cobrança online"}
              </Button>
            </div>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}
