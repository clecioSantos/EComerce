"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { googleSignInAction } from "@/modules/customers/auth.actions";

export function GoogleButton({
  callbackUrl = "/conta",
  label = "Continuar com Google",
}: {
  callbackUrl?: string;
  label?: string;
}) {
  const [pending, start] = useTransition(),
    [error, setError] = useState("");
  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full"
        disabled={pending}
        onClick={() => {
          setError("");
          start(async () => {
            try {
              const result = await googleSignInAction(callbackUrl);
              if (result?.error) setError(result.error);
            } catch {
              setError("Não foi possível conectar ao Google. Tente novamente.");
            }
          });
        }}
      >
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48">
          <path
            fill="#4285F4"
            d="M43.61 24.46c0-1.36-.12-2.66-.35-3.92H24v7.41h11a9.4 9.4 0 0 1-4.08 6.18v5.14h6.61c3.87-3.56 6.08-8.8 6.08-14.81Z"
          />
          <path
            fill="#34A853"
            d="M24 44c5.51 0 10.13-1.83 13.51-4.95l-6.61-5.14c-1.83 1.23-4.17 1.98-6.9 1.98-5.32 0-9.84-3.59-11.46-8.44H5.72v5.3A20 20 0 0 0 24 44Z"
          />
          <path
            fill="#FBBC05"
            d="M12.54 27.45A12 12 0 0 1 11.91 24c0-1.2.22-2.36.63-3.45v-5.3H5.72A20 20 0 0 0 4 24c0 3.23.77 6.28 1.72 8.75l6.82-5.3Z"
          />
          <path
            fill="#EA4335"
            d="M24 12.11c3.01 0 5.7 1.04 7.83 3.09l5.87-5.87C34.12 5.99 29.51 4 24 4A20 20 0 0 0 5.72 15.25l6.82 5.3c1.62-4.85 6.14-8.44 11.46-8.44Z"
          />
        </svg>
        {pending ? "Conectando…" : label}
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
