"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resetPasswordAction } from "@/modules/customers/email-auth.actions";

export function ResetPasswordForm({ token }: { token: string }) {
  const [pending, start] = useTransition(),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  if (message)
    return (
      <div className="space-y-4">
        <p role="status">{message}</p>
        <Button className="w-full" render={<Link href="/login" />}>
          Entrar com a nova senha
        </Button>
      </div>
    );
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget,
          data = new FormData(form);
        setError("");
        if (data.get("password") !== data.get("confirmPassword")) {
          setError("A confirmação não corresponde à nova senha.");
          return;
        }
        start(async () => {
          try {
            const result = await resetPasswordAction({
              token,
              password: data.get("password"),
              confirmPassword: data.get("confirmPassword"),
            });
            if (result.ok) {
              form.reset();
              setMessage(result.message);
            } else setError(result.error);
          } catch {
            setError("Não foi possível redefinir a senha. Tente novamente.");
          }
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="reset-password">Nova senha</Label>
        <Input
          id="reset-password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={72}
          disabled={pending}
        />
        <p className="text-muted-foreground text-sm">Use pelo menos 8 caracteres.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="reset-confirm">Confirmar nova senha</Label>
        <Input
          id="reset-confirm"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={72}
          disabled={pending}
        />
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <Button type="submit" className="min-h-11 w-full" disabled={pending}>
        {pending ? "Salvando…" : "Redefinir senha"}
      </Button>
      <Link href="/esqueci-minha-senha" className="block text-sm underline">
        Solicitar novo link
      </Link>
    </form>
  );
}
