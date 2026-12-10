"use client";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { operationAction } from "@/modules/operations/operations.actions";

export function OperationForm({
  operation,
  values = {},
  label,
  children,
  className = "",
  success = "Alteração registrada.",
}: {
  operation: string;
  values?: Record<string, string>;
  label: string;
  children?: ReactNode;
  className?: string;
  success?: string;
}) {
  const router = useRouter(),
    request = useRef<string | null>(null);
  const [pending, start] = useTransition(),
    [error, setError] = useState("");
  return (
    <form
      className={`min-w-0 space-y-3 ${className}`}
      onSubmit={(e) => {
        e.preventDefault();
        const data = Object.fromEntries(
          new FormData(e.currentTarget).entries(),
        ) as Record<string, string>;
        request.current ??= crypto.randomUUID();
        start(async () => {
          setError("");
          const result = await operationAction(operation, {
            ...data,
            ...values,
            requestKey: request.current!,
          });
          if (!result.ok) {
            setError(result.error);
            toast.error(result.error);
          } else {
            toast.success(success);
            request.current = null;
            router.refresh();
          }
        });
      }}
      onChange={() => {
        if (!pending) request.current = null;
      }}
    >
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        {children}
        <Button type="submit">{pending ? "Processando…" : label}</Button>
      </fieldset>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </form>
  );
}
export function OperationField({
  name,
  label,
  type = "text",
  value = "",
  required = false,
  min,
  max,
  step,
}: {
  name: string;
  label: string;
  type?: string;
  value?: string | number;
  required?: boolean;
  min?: string | number;
  max?: string | number;
  step?: string | number;
}) {
  return (
    <label className="grid min-w-0 gap-1 text-sm">
      <span>{label}</span>
      <input
        className="bg-background min-h-10 min-w-0 rounded-md border px-3"
        name={name}
        type={type}
        defaultValue={value}
        required={required}
        min={min}
        max={max}
        step={step}
        autoComplete={type === "password" ? "new-password" : undefined}
      />
    </label>
  );
}
