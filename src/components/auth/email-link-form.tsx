"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestAuthEmailAction } from "@/modules/customers/email-auth.actions";

export function EmailLinkForm({
  purpose,
  initialEmail = "",
}: {
  purpose: "verify" | "reset";
  initialEmail?: string;
}) {
  const [pending, start] = useTransition(),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const email = String(new FormData(event.currentTarget).get("email") ?? "");
        setError("");
        setMessage("");
        start(async () => {
          try {
            const result = await requestAuthEmailAction({ email, purpose });
            if (result.ok) setMessage(result.message);
            else setError(result.error);
          } catch {
            setError("Não foi possível enviar a solicitação. Tente novamente.");
          }
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor={`email-${purpose}`}>E-mail da sua conta</Label>
        <Input
          id={`email-${purpose}`}
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={initialEmail}
          maxLength={254}
          required
          disabled={pending}
        />
      </div>
      {message ? (
        <p role="status" className="text-sm">
          {message}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <Button type="submit" className="min-h-11 w-full" disabled={pending}>
        {pending
          ? "Enviando…"
          : purpose === "reset"
            ? "Enviar link para redefinir senha"
            : "Reenviar confirmação"}
      </Button>
    </form>
  );
}
