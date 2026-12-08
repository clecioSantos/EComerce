"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginAction } from "@/modules/customers/auth.actions";
import Link from "next/link";
import { safeAuthRedirect } from "@/lib/auth/options";

export function LoginForm({ callbackUrl = "/conta" }: { callbackUrl?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const { register, handleSubmit } = useForm<{ email: string; password: string }>();

  const onSubmit = handleSubmit((values) => {
    setError(null);
    startTransition(async () => {
      const result = await loginAction(values);
      if (result.ok) {
        toast.success("Bem-vindo de volta!");
        router.push(safeAuthRedirect(callbackUrl));
        router.refresh();
      } else {
        setError(result.error ?? "Não foi possível entrar.");
        setNeedsVerification(Boolean(result.needsVerification));
      }
    });
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="email">E-mail</Label>
        <Input id="email" type="email" required {...register("email")} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">Senha</Label>
        <Input id="password" type="password" required {...register("password")} />
      </div>
      <Link href="/esqueci-minha-senha" className="block text-sm underline">
        Esqueci minha senha
      </Link>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      {needsVerification ? (
        <Link href="/confirmar-email" className="block text-sm underline">
          Reenviar confirmação de e-mail
        </Link>
      ) : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Entrando..." : "Entrar"}
      </Button>
    </form>
  );
}
