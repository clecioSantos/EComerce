"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { subscribeRestockAction } from "@/modules/operations/restock.actions";
export function RestockSignup({
  variantId,
  label,
}: {
  variantId: string;
  label: string;
}) {
  const router = useRouter();
  const [phone, setPhone] = useState(""),
    [consent, setConsent] = useState(false),
    [pending, start] = useTransition(),
    [saved, setSaved] = useState(false),
    [error, setError] = useState("");
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">Avise-me no WhatsApp</h3>
      <p className="text-muted-foreground text-sm">
        {label}. Você recebe um aviso para esta combinação quando houver reposição. O
        aviso não reserva uma unidade.
      </p>
      {saved ? (
        <p className="text-sm">
          Pedido de aviso registrado.{" "}
          <Link className="underline" href="/conta/avisos">
            Gerenciar meus avisos
          </Link>
        </p>
      ) : (
        <>
          <label className="grid gap-1 text-sm">
            Seu WhatsApp com DDI e DDD
            <Input
              aria-label="WhatsApp para aviso de reposição"
              inputMode="tel"
              type="tel"
              value={phone}
              maxLength={30}
              disabled={pending}
              placeholder="+55 11 99999-9999"
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={consent}
              disabled={pending}
              onChange={(e) => setConsent(e.target.checked)}
            />
            Confirmo que este é meu WhatsApp e quero receber um aviso de reposição desta
            opção. Posso cancelar na minha conta ou pelo link da mensagem.
          </label>
          <Button
            type="button"
            disabled={pending || !consent || !phone}
            onClick={() =>
              start(async () => {
                setError("");
                const r = await subscribeRestockAction({ variantId, phone, consent });
                if (r.ok) {
                  setSaved(true);
                  toast.success("Aviso de reposição cadastrado.");
                } else if (r.login) {
                  router.push(
                    `/login?callbackUrl=${encodeURIComponent(window.location.pathname)}`,
                  );
                } else {
                  setError(r.error);
                  toast.error(r.error);
                }
              })
            }
          >
            {pending ? "Cadastrando…" : "Quero receber o aviso"}
          </Button>
          {error ? (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
