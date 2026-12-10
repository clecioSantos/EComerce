"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changePasswordAction } from "@/modules/customers/security.actions";
import { changePasswordSchema } from "@/modules/customers/security.schemas";

export function ChangePasswordForm() {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const parsed = changePasswordSchema.safeParse(
          Object.fromEntries(new FormData(form)),
        );
        setSuccess(false);
        setError("");
        if (!parsed.success) {
          setError(parsed.error.issues[0].message);
          return;
        }
        start(async () => {
          try {
            const result = await changePasswordAction(parsed.data);
            if (!result.ok) {
              setError(result.error ?? "Não foi possível alterar a senha.");
              return;
            }
            form.reset();
            setSuccess(true);
            toast.success("Senha alterada com sucesso.");
          } catch {
            setError("Não foi possível alterar a senha. Tente novamente.");
          }
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="current-password">Senha atual</Label>
        <Input
          id="current-password"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
          maxLength={256}
          disabled={pending}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="new-password">Nova senha</Label>
        <Input
          id="new-password"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={72}
          disabled={pending}
          aria-describedby="password-help"
        />
        <p id="password-help" className="text-muted-foreground text-sm">
          Use pelo menos 8 caracteres.
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirm-password">Confirmar nova senha</Label>
        <Input
          id="confirm-password"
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
      {success ? (
        <p role="status" className="text-sm">
          Senha alterada com sucesso.
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Alterando…" : "Alterar senha"}
      </Button>
    </form>
  );
}
