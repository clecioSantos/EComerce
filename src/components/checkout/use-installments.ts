"use client";
import { useEffect, useState } from "react";
import { quoteInstallmentsAction } from "@/modules/payments/installments.actions";
import type { InstallmentQuote } from "@/modules/payments/installments";

export function useInstallments(input: {
  active: boolean;
  bin: string;
  savedCardId?: string;
  shippingOptionId: string | null;
  postalCode: string;
  couponCode: string | null;
  baseAmount: number;
  giftCardCode?: string | null;
}) {
  const [revision, setRevision] = useState(0);
  const {
    active,
    bin,
    savedCardId,
    shippingOptionId,
    postalCode,
    couponCode,
    baseAmount,
    giftCardCode,
  } = input;
  const ready =
    active && Boolean(shippingOptionId) && (Boolean(savedCardId) || bin.length >= 6);
  const key = JSON.stringify([
    active,
    bin,
    savedCardId,
    shippingOptionId,
    postalCode,
    couponCode,
    baseAmount,
    giftCardCode,
    revision,
  ]);
  const [result, setResult] = useState<{
    key: string;
    quotes: InstallmentQuote[];
    error?: string;
  }>({ key: "", quotes: [] });
  useEffect(() => {
    if (!ready || !shippingOptionId) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const response = await quoteInstallmentsAction({
          bin: savedCardId ? undefined : bin,
          savedCardId,
          shippingOptionId,
          postalCode,
          couponCode,
          giftCardCode,
        });
        if (!cancelled)
          setResult({ key, quotes: response.quotes, error: response.error });
      } catch {
        if (!cancelled)
          setResult({
            key,
            quotes: [],
            error: "Não foi possível consultar as parcelas. Tente novamente.",
          });
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    ready,
    key,
    bin,
    savedCardId,
    shippingOptionId,
    postalCode,
    couponCode,
    giftCardCode,
  ]);
  return {
    quotes: ready && result.key === key ? result.quotes : [],
    loading: ready && result.key !== key,
    error: ready && result.key === key ? result.error : undefined,
    hint: !shippingOptionId
      ? "Selecione o frete para consultar as parcelas."
      : !ready
        ? "Informe os primeiros dígitos do cartão para consultar as parcelas."
        : undefined,
    refresh: () => setRevision((n) => n + 1),
  };
}
