"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { confirmEmailAction } from "@/modules/customers/email-auth.actions";

export function ConfirmEmailForm({ token }: { token: string }) {
  const [pending, start] = useTransition(),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  if (message)
    return (
      <div className="space-y-4">
        <p role="status">{message}</p>
        <Button className="w-full" render={<Link href="/login" />}>
          Entrar na minha conta
        </Button>
      </div>
    );
  return (
    <div className="space-y-4">
      <p>Confirme abaixo para ativar sua conta.</p>
      <Button
        className="min-h-11 w-full"
        disabled={pending}
        onClick={() => {
          setError("");
          start(async () => {
            try {
              const result = await confirmEmailAction(token);
              if (result.ok) setMessage(result.message);
              else setError(result.error);
            } catch {
              setError("Não foi possível confirmar o e-mail. Tente novamente.");
            }
          });
        }}
      >
        {pending ? "Confirmando…" : "Confirmar meu e-mail"}
      </Button>
      {error ? (
        <>
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
          <Link href="/confirmar-email" className="underline">
            Solicitar novo link
          </Link>
        </>
      ) : null}
    </div>
  );
}
