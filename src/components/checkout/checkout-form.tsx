"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { PixPanel } from "@/components/checkout/pix-panel";
import { useInstallments } from "@/components/checkout/use-installments";
import { installmentLabel } from "@/modules/payments/installments";
import { formatCurrency } from "@/lib/format";
import { getMercadoPagoInstance } from "@/lib/mercadopago/client";
import { saveCardAction } from "@/modules/payments/cards.actions";
import type { SavedCardDTO } from "@/modules/payments/cards.service";
import { publicKeyMatchesEnvironment } from "@/modules/payments/providers/mercadopago/environment";
import type { CartDTO } from "@/modules/cart/types";
import { placeOrderAction } from "@/modules/checkout/checkout.actions";
import { createAddressAction } from "@/modules/customers/address.actions";
import type { CustomerAddressDTO } from "@/modules/customers/types";
import type { PricingResult } from "@/modules/pricing/engine";
import { isValidCep, onlyDigits } from "@/modules/shipping/schemas";
import type { ShippingOption } from "@/modules/shipping/types";
import { validateCheckoutGiftCardAction } from "@/modules/gift-cards/gift-card.actions";
import { clearGiftCardSelectionAction } from "@/modules/gift-cards/selection.actions";
import { giftCardDeduction, giftCardsPurchaseTotal } from "@/modules/gift-cards/rules";

/** Gera uma chave idempotente por tentativa de checkout. */
function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `key_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

function formatDelivery(option: ShippingOption): string | null {
  const { estimatedDaysMin: min, estimatedDaysMax: max } = option;
  if (min != null && max != null && min !== max) return `${min} a ${max} dias úteis`;
  if (min != null || max != null) return `${min ?? max} dias úteis`;
  return null;
}

function formatAddressOption(address: CustomerAddressDTO): string {
  const prefix = address.label ? `${address.label} — ` : "";
  return `${prefix}${address.recipient} · ${address.city}/${address.state}`;
}

function normalizeYear(year: string): string {
  const digits = onlyDigits(year);
  return digits.length === 2 ? `20${digits}` : digits;
}

interface FormValues {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  recipient: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postalCode: string;
  paymentMethod: "PIX" | "CREDIT_CARD" | "BOLETO";
  notes: string;
}

interface CardFormValues {
  number: string;
  holder: string;
  expiryMonth: string;
  expiryYear: string;
  cvv: string;
  installments: string;
  docType: string;
  docNumber: string;
}

const EMPTY_CARD: CardFormValues = {
  number: "",
  holder: "",
  expiryMonth: "",
  expiryYear: "",
  cvv: "",
  installments: "1",
  docType: "CPF",
  docNumber: "",
};

export function CheckoutForm({
  cart,
  pricing,
  couponCode,
  addresses,
  savedCards,
  canSaveAddress,
  defaultCustomer,
  paymentProvider,
  mercadoPagoEnvironment,
  mercadoPagoPublicKey,
  initialGiftCard = null,
}: {
  cart: CartDTO;
  /** Preços sem frete (o frete é somado no cliente conforme a seleção). */
  pricing: PricingResult;
  couponCode: string | null;
  addresses: CustomerAddressDTO[];
  savedCards: SavedCardDTO[];
  canSaveAddress: boolean;
  defaultCustomer: { name: string; email: string; phone?: string | null };
  paymentProvider: string;
  mercadoPagoEnvironment: "sandbox" | "production";
  mercadoPagoPublicKey: string | null;
  initialGiftCard?: { token: string; code: string; amount: number } | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const digitalOnly =
    cart.items.length > 0 && cart.items.every((item) => item.giftCardAmount != null);
  const [pending, startTransition] = useTransition();
  const [coupon, setCoupon] = useState(couponCode ?? "");
  const [giftCardCode, setGiftCardCode] = useState(
    initialGiftCard?.code ?? searchParams.get("giftCard") ?? "",
  );
  const [giftCard, setGiftCard] = useState<{ token: string; amount: number } | null>(
    initialGiftCard,
  );
  const [checkingGiftCard, setCheckingGiftCard] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<FormValues["paymentMethod"]>("PIX");
  const [options, setOptions] = useState<ShippingOption[]>(
    digitalOnly
      ? [{ id: "digital", provider: "digital", label: "Entrega digital", price: 0 }]
      : [],
  );
  const [selectedId, setSelectedId] = useState<string | null>(
    digitalOnly ? "digital" : null,
  );
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  const defaultAddress =
    addresses.find((address) => address.isDefault) ?? addresses[0] ?? null;
  const [selectedAddressId, setSelectedAddressId] = useState<string>(
    defaultAddress?.id ?? "new",
  );
  const [saveAddress, setSaveAddress] = useState(false);
  const [card, setCard] = useState<CardFormValues>(EMPTY_CARD);
  const [selectedCardId, setSelectedCardId] = useState<string>(
    savedCards.length > 0
      ? (savedCards.find((item) => item.isDefault)?.id ?? savedCards[0].id)
      : "new",
  );
  const [cardCvv, setCardCvv] = useState("");
  const [saveNewCard, setSaveNewCard] = useState(false);
  const selectedSavedCard = savedCards.find((item) => item.id === selectedCardId) ?? null;
  const [paymentResult, setPaymentResult] = useState<{
    orderId: string;
    orderNumber: string;
    payment: {
      status: string;
      method: string;
      qrCode?: string;
      qrCodeBase64?: string;
      ticketUrl?: string;
      expiresAt?: string;
    };
  } | null>(null);
  const { register, handleSubmit, getValues, setValue, control } = useForm<FormValues>({
    defaultValues: {
      customerName: defaultCustomer.name,
      customerEmail: defaultCustomer.email,
      customerPhone: defaultCustomer.phone || defaultAddress?.phone || "",
      recipient: defaultAddress?.recipient ?? defaultCustomer.name,
      line1: defaultAddress?.line1 ?? "",
      line2: defaultAddress?.line2 ?? "",
      city: defaultAddress?.city ?? "",
      state: defaultAddress?.state ?? "",
      postalCode: defaultAddress?.postalCode ?? "",
      paymentMethod: "PIX",
      notes: "",
    },
  });

  const selectedOption = options.find((option) => option.id === selectedId) ?? null;
  const shippingCost = selectedOption?.price ?? 0;
  const shippingDiscount = pricing.freeShipping ? shippingCost : 0;
  const shippingToPay = shippingCost - shippingDiscount;
  const totalBeforeGiftCard = pricing.grandTotal + shippingToPay;
  const giftCardPayment = giftCard
    ? giftCardDeduction(
        totalBeforeGiftCard,
        giftCard.amount,
        giftCardsPurchaseTotal(cart.items),
      )
    : { discount: 0, total: totalBeforeGiftCard };
  const grandTotal = giftCardPayment.total;

  async function applyGiftCard() {
    setCheckingGiftCard(true);
    try {
      const result = await validateCheckoutGiftCardAction(giftCardCode);
      if (result.ok && result.token && result.amount) {
        setGiftCard({ token: result.token, amount: result.amount });
        if (result.code) setGiftCardCode(result.code);
        toast.success(
          "Cartão de presente aplicado. A disponibilidade será confirmada ao finalizar.",
        );
      } else {
        setGiftCard(null);
        toast.error(result.error ?? "Não foi possível validar o cartão.");
      }
    } finally {
      setCheckingGiftCard(false);
    }
  }
  const postalCode = useWatch({ control, name: "postalCode" });
  const installments = useInstallments({
    active:
      grandTotal > 0 &&
      paymentProvider === "mercadopago" &&
      paymentMethod === "CREDIT_CARD",
    bin: onlyDigits(card.number).slice(0, 6),
    savedCardId: selectedSavedCard?.id,
    shippingOptionId: selectedId,
    postalCode: digitalOnly ? "" : onlyDigits(postalCode),
    couponCode,
    baseAmount: grandTotal,
    giftCardCode: giftCard?.token ?? null,
  });
  const selectedInstallment =
    installments.quotes.find((q) => String(q.installments) === card.installments) ??
    installments.quotes[0];
  const installmentSelect = (
    <div className="space-y-1">
      <Label htmlFor="card-installments">Parcelas</Label>
      <Select
        disabled={installments.loading || !installments.quotes.length || pending}
        value={selectedInstallment ? String(selectedInstallment.installments) : ""}
        onValueChange={(value) => {
          if (value) setCard((c) => ({ ...c, installments: value }));
        }}
      >
        <SelectTrigger id="card-installments" className="w-full">
          <SelectValue>
            {() =>
              selectedInstallment ? installmentLabel(selectedInstallment) : "Selecione"
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {installments.quotes.map((quote) => (
            <SelectItem key={quote.installments} value={String(quote.installments)}>
              {installmentLabel(quote)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p aria-live="polite" className="text-muted-foreground text-xs">
        {installments.loading
          ? "Consultando condições do cartão…"
          : (installments.error ?? installments.hint)}
      </p>
      {installments.error ? (
        <Button type="button" variant="outline" size="sm" onClick={installments.refresh}>
          Consultar novamente
        </Button>
      ) : null}
    </div>
  );

  function selectAddress(value: string) {
    setSelectedAddressId(value);
    // Endereço mudou: a cotação anterior não vale mais.
    setOptions([]);
    setSelectedId(null);
    setQuoteError(null);
    setSaveAddress(false);

    if (value === "new") {
      setValue("recipient", defaultCustomer.name);
      setValue("line1", "");
      setValue("line2", "");
      setValue("city", "");
      setValue("state", "");
      setValue("postalCode", "");
      return;
    }

    const address = addresses.find((item) => item.id === value);
    if (!address) return;
    setValue("recipient", address.recipient);
    setValue("line1", address.line1);
    setValue("line2", address.line2 ?? "");
    setValue("city", address.city);
    setValue("state", address.state);
    setValue("postalCode", address.postalCode);
  }

  function addressLabel(value: unknown): string {
    if (value == null || value === "new") return "Novo endereço";
    const address = addresses.find((item) => item.id === value);
    return address ? formatAddressOption(address) : "Selecione um endereço";
  }

  function applyCoupon() {
    const params = new URLSearchParams(searchParams.toString());
    if (coupon.trim().length > 0) params.set("coupon", coupon.trim().toUpperCase());
    else params.delete("coupon");
    router.push(`/checkout?${params.toString()}`);
  }

  async function calculateShipping() {
    const cep = onlyDigits(getValues("postalCode") ?? "");
    if (!isValidCep(cep)) {
      setQuoteError("Informe um CEP válido (8 dígitos).");
      return;
    }

    setQuoting(true);
    setQuoteError(null);
    try {
      const response = await fetch("/api/shipping/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postalCode: cep }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        options?: ShippingOption[];
        error?: string;
      };

      if (!response.ok || !data.ok) {
        setOptions([]);
        setSelectedId(null);
        setQuoteError(data.error ?? "Não foi possível calcular o frete.");
        return;
      }

      setOptions(data.options ?? []);
      setSelectedId(null);
    } catch {
      setOptions([]);
      setSelectedId(null);
      setQuoteError("Não foi possível calcular o frete agora. Tente novamente.");
    } finally {
      setQuoting(false);
    }
  }

  async function buildCardPayload() {
    if (!selectedInstallment || installments.loading) {
      toast.error("Consulte e selecione as parcelas antes de finalizar.");
      return undefined;
    }
    const terms = {
      installments: selectedInstallment.installments,
      expectedTotal: selectedInstallment.totalAmount,
      expectedChargeAmount: selectedInstallment.chargeAmount,
      expectedInstallmentAmount: selectedInstallment.installmentAmount,
    };
    if (!mercadoPagoPublicKey) {
      toast.error("Pagamento com cartão indisponível no momento.");
      return undefined;
    }
    // Front (Public Key) e back (Access Token) precisam ser do MESMO ambiente,
    // senão o MP responde "Unauthorized use of live credentials".
    if (!publicKeyMatchesEnvironment(mercadoPagoPublicKey, mercadoPagoEnvironment)) {
      console.warn(
        "[pagamento] Public Key e ambiente divergem:",
        {
          environment: mercadoPagoEnvironment,
          publicKeyPrefix: mercadoPagoPublicKey.slice(0, 9),
        },
        `esperado ${mercadoPagoEnvironment === "sandbox" ? "TEST-" : "APP_USR-"}`,
      );
    }

    const mp = await getMercadoPagoInstance(mercadoPagoPublicKey);

    try {
      // Cartão salvo: o cliente informa apenas o CVV.
      if (selectedSavedCard) {
        if (!cardCvv) {
          toast.error("Informe o código de segurança (CVV).");
          return undefined;
        }
        const token = await mp.createCardToken({
          cardId: selectedSavedCard.providerCardId,
          securityCode: cardCvv,
        });
        return {
          token: token.id,
          ...terms,
          paymentMethodId: selectedSavedCard.paymentMethodId ?? token.payment_method_id,
          issuerId: selectedSavedCard.issuerId ?? undefined,
        };
      }

      if (
        !card.number ||
        !card.cvv ||
        !card.expiryMonth ||
        !card.expiryYear ||
        !card.holder
      ) {
        toast.error("Preencha os dados do cartão.");
        return undefined;
      }

      const token = await mp.createCardToken({
        cardNumber: onlyDigits(card.number),
        securityCode: card.cvv,
        expirationMonth: card.expiryMonth.padStart(2, "0"),
        expirationYear: normalizeYear(card.expiryYear),
        cardholderName: card.holder,
        identificationType: card.docNumber ? card.docType : undefined,
        identificationNumber: card.docNumber ? onlyDigits(card.docNumber) : undefined,
      });

      const paymentMethodId = selectedInstallment.paymentMethodId;
      const issuerId = selectedInstallment.issuerId;

      // "Salvar este cartão": salva com um token e paga com outro (tokens são
      // de uso único). Depois o cartão fica disponível para próximas compras.
      if (saveNewCard && canSaveAddress) {
        const saved = await saveCardAction({
          token: token.id,
          setDefault: savedCards.length === 0,
        });
        if (!saved.ok || !saved.card) {
          toast.error(saved.error ?? "Não foi possível salvar o cartão.");
          return undefined;
        }
        const payToken = await mp.createCardToken({
          cardId: saved.card.providerCardId,
          securityCode: card.cvv,
        });
        return {
          token: payToken.id,
          ...terms,
          paymentMethodId: saved.card.paymentMethodId ?? paymentMethodId,
          issuerId: saved.card.issuerId ?? issuerId,
        };
      }

      return {
        token: token.id,
        ...terms,
        paymentMethodId,
        issuerId,
        identification: card.docNumber
          ? { type: card.docType, number: onlyDigits(card.docNumber) }
          : undefined,
      };
    } catch (error) {
      console.error("[pagamento] erro ao tokenizar cartão:", error);
      toast.error(
        error instanceof Error
          ? `Cartão inválido: ${error.message}`
          : "Não foi possível validar o cartão. Confira os dados.",
      );
      return undefined;
    }
  }

  const onSubmit = handleSubmit((values) => {
    if (!selectedId) {
      toast.error("Selecione uma opção de frete.");
      return;
    }

    startTransition(async () => {
      // Nova chave por tentativa: evita "envenenar" a chave após uma falha.
      const idempotencyKey = generateIdempotencyKey();

      // Salva o novo endereço na conta, quando solicitado (não bloqueia o pedido).
      if (!digitalOnly && saveAddress && selectedAddressId === "new" && canSaveAddress) {
        const saved = await createAddressAction({
          label: null,
          recipient: values.recipient,
          line1: values.line1,
          line2: values.line2 || null,
          city: values.city,
          state: values.state,
          postalCode: values.postalCode,
          country: "BR",
          phone: values.customerPhone || null,
          isDefault: addresses.length === 0,
        });
        if (saved.ok) toast.success("Endereço salvo na sua conta.");
        else toast.error(saved.error ?? "Não foi possível salvar o endereço.");
      }

      const cardPayload =
        grandTotal > 0 &&
        paymentMethod === "CREDIT_CARD" &&
        paymentProvider === "mercadopago"
          ? await buildCardPayload()
          : undefined;
      if (
        paymentMethod === "CREDIT_CARD" &&
        grandTotal > 0 &&
        paymentProvider === "mercadopago" &&
        !cardPayload
      ) {
        return;
      }

      const orderInput = {
        customer: {
          name: values.customerName,
          ...(!canSaveAddress ? { email: values.customerEmail } : {}),
          phone: values.customerPhone || null,
        },
        shippingAddress: digitalOnly
          ? null
          : {
              recipient: values.recipient,
              line1: values.line1,
              line2: values.line2 || null,
              city: values.city,
              state: values.state,
              postalCode: values.postalCode,
              country: "BR",
              phone: values.customerPhone || null,
            },
        shippingOptionId: selectedId,
        paymentMethod,
        card: cardPayload ?? null,
        couponCode: couponCode,
        giftCardCode: giftCard?.token ?? null,
        notes: values.notes || null,
        idempotencyKey,
      };

      console.info("[pagamento] enviando pedido ao servidor:", {
        ...orderInput,
        giftCardCode: orderInput.giftCardCode ? "***" : null,
      });

      const result = await placeOrderAction(orderInput);
      console.info("[pagamento] resposta do servidor:", result);
      if (result.payment?.mpRequest) {
        console.info(
          "[pagamento] payload enviado ao Mercado Pago:",
          result.payment.mpRequest,
        );
      }
      if (result.payment?.mpResponse) {
        console.info("[pagamento] resposta do Mercado Pago:", result.payment.mpResponse);
      }

      if (result.ok && result.orderId) {
        const payment = result.payment;

        if (payment && payment.status === "PAID") {
          toast.success("Pagamento aprovado!");
          router.push(`/checkout/sucesso?orderId=${result.orderId}`);
          router.refresh();
          return;
        }

        if (
          payment &&
          (payment.status === "PENDING" || payment.status === "AUTHORIZED")
        ) {
          toast.success(
            payment.method === "PIX"
              ? "Pedido criado. Pague o PIX para confirmar."
              : "Pedido criado. Aguardando confirmação do pagamento.",
          );
          setPaymentResult({
            orderId: result.orderId,
            orderNumber: result.orderNumber ?? "",
            payment,
          });
          // Não faz refresh: o carrinho é preservado até o pagamento confirmar.
          return;
        }

        if (payment && (payment.status === "FAILED" || payment.status === "CANCELED")) {
          console.error(
            "[pagamento] pagamento recusado:",
            payment,
            "resposta do Mercado Pago:",
            payment.mpResponse,
          );
          toast.error(
            "Pagamento não aprovado. Seus itens continuam no carrinho — revise os dados e tente novamente.",
          );
          return;
        }

        // Sem detalhe de pagamento (ex.: provider mock já aprovado).
        toast.success("Pedido realizado!");
        router.push(`/checkout/sucesso?orderId=${result.orderId}`);
        router.refresh();
      } else {
        console.error(
          "[pagamento] erro ao finalizar:",
          result.error,
          "detalhe (inclui payload enviado):",
          result.detail,
        );
        toast.error(result.error ?? "Não foi possível concluir o pedido.");
        if (paymentMethod === "CREDIT_CARD") installments.refresh();
      }
    });
  });

  if (paymentResult) {
    if (paymentResult.payment.method === "PIX") {
      return (
        <div className="mx-auto w-full max-w-xl rounded-lg border p-6">
          <PixPanel
            orderId={paymentResult.orderId}
            orderNumber={paymentResult.orderNumber}
            qrCode={paymentResult.payment.qrCode ?? null}
            qrCodeBase64={paymentResult.payment.qrCodeBase64 ?? null}
            ticketUrl={paymentResult.payment.ticketUrl ?? null}
            expiresAt={paymentResult.payment.expiresAt ?? null}
          />
        </div>
      );
    }
    return (
      <div className="mx-auto w-full max-w-xl rounded-lg border p-6">
        <p className="text-sm">
          Pedido <strong>{paymentResult.orderNumber}</strong> criado e aguardando
          confirmação do pagamento.
        </p>
      </div>
    );
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
      <form onSubmit={onSubmit} className="min-w-0 space-y-8">
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Seus dados</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="customerName">Nome completo</Label>
              <Input id="customerName" required {...register("customerName")} />
            </div>
            {!canSaveAddress ? (
              <div className="space-y-2">
                <Label htmlFor="customerEmail">E-mail</Label>
                <Input
                  id="customerEmail"
                  type="email"
                  autoComplete="email"
                  required
                  {...register("customerEmail")}
                />
              </div>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="customerPhone">Telefone</Label>
              <Input id="customerPhone" {...register("customerPhone")} />
            </div>
          </div>
        </section>

        {!digitalOnly ? (
          <fieldset className="min-w-0 space-y-8">
            <section className="space-y-4">
              <h2 className="text-lg font-semibold">Endereço de entrega</h2>

              {addresses.length > 0 ? (
                <div className="space-y-2">
                  <Label>Endereço salvo</Label>
                  <Select
                    value={selectedAddressId}
                    onValueChange={(value) => {
                      if (value) selectAddress(value);
                    }}
                  >
                    <SelectTrigger className="w-full sm:w-96">
                      <SelectValue>{(value) => addressLabel(value)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {addresses.map((address) => (
                        <SelectItem key={address.id} value={address.id}>
                          {formatAddressOption(address)}
                        </SelectItem>
                      ))}
                      <SelectItem value="new">Novo endereço</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="recipient">Destinatário</Label>
                  <Input id="recipient" required {...register("recipient")} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="line1">Endereço</Label>
                  <Input id="line1" required {...register("line1")} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="line2">Complemento</Label>
                  <Input id="line2" {...register("line2")} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="city">Cidade</Label>
                  <Input id="city" required {...register("city")} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="state">Estado</Label>
                  <Input id="state" required {...register("state")} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="postalCode">CEP</Label>
                  <Input id="postalCode" required {...register("postalCode")} />
                </div>
              </div>

              {canSaveAddress && selectedAddressId === "new" ? (
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="saveAddress"
                    checked={saveAddress}
                    onCheckedChange={(value) => setSaveAddress(value === true)}
                  />
                  <Label htmlFor="saveAddress">Salvar este endereço na minha conta</Label>
                </div>
              ) : null}
            </section>

            <section className="space-y-4">
              <h2 className="text-lg font-semibold">Entrega</h2>
              <div className="flex flex-wrap items-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={calculateShipping}
                  disabled={quoting}
                >
                  {quoting ? "Calculando..." : "Calcular frete"}
                </Button>
              </div>

              {quoteError ? (
                <p className="text-destructive text-sm">{quoteError}</p>
              ) : null}

              {options.length > 0 ? (
                <div className="space-y-2">
                  {options.map((option) => {
                    const delivery = formatDelivery(option);
                    const detail = [option.companyName, delivery]
                      .filter(Boolean)
                      .join(" · ");
                    return (
                      <button
                        type="button"
                        key={option.id}
                        onClick={() => setSelectedId(option.id)}
                        className={`flex w-full items-center justify-between rounded-md border p-3 text-left text-sm transition-colors ${
                          selectedId === option.id ? "border-foreground" : ""
                        }`}
                      >
                        <span className="min-w-0 break-words">
                          <span className="block font-medium">{option.label}</span>
                          {detail ? (
                            <span className="text-muted-foreground block text-xs">
                              {detail}
                            </span>
                          ) : null}
                        </span>
                        <span className="shrink-0 whitespace-nowrap font-medium">
                          {option.price === 0 ? "Grátis" : formatCurrency(option.price)}
                        </span>
                      </button>
                    );
                  })}
                  {!selectedId ? (
                    <p className="text-muted-foreground text-xs">
                      Selecione uma opção de entrega para finalizar o pedido.
                    </p>
                  ) : null}
                </div>
              ) : !quoteError ? (
                <p className="text-muted-foreground text-sm">
                  Informe o CEP e clique em “Calcular frete” para ver as opções.
                </p>
              ) : null}
            </section>
          </fieldset>
        ) : (
          <p className="rounded-md border p-4 text-sm">
            Entrega digital, sem frete. Os cartões em PDF serão liberados neste pedido
            após a confirmação do pagamento.
          </p>
        )}

        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Pagamento</h2>
          {grandTotal === 0 && giftCard ? (
            <p className="bg-muted rounded-md p-3 text-sm">
              O cartão de presente cobre o total. Nenhuma cobrança adicional será feita.
            </p>
          ) : null}
          <Select
            value={paymentMethod}
            onValueChange={(value) => {
              if (value) setPaymentMethod(value as FormValues["paymentMethod"]);
            }}
          >
            <SelectTrigger className="w-full sm:w-72">
              <SelectValue>
                {(value) =>
                  (
                    ({
                      PIX: "PIX",
                      CREDIT_CARD: "Cartão de crédito",
                      BOLETO: "Boleto",
                    }) as Record<string, string>
                  )[String(value)] ?? "Selecione"
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="PIX">PIX</SelectItem>
              <SelectItem value="CREDIT_CARD">Cartão de crédito</SelectItem>
              {paymentProvider !== "mercadopago" ? (
                <SelectItem value="BOLETO">Boleto</SelectItem>
              ) : null}
            </SelectContent>
          </Select>

          {paymentProvider === "mercadopago" && paymentMethod === "PIX" ? (
            <p className="text-muted-foreground text-xs">
              O QR Code PIX será exibido após a confirmação do pedido.
            </p>
          ) : null}

          {grandTotal > 0 &&
          paymentProvider === "mercadopago" &&
          paymentMethod === "CREDIT_CARD" ? (
            <div className="space-y-3">
              {savedCards.length > 0 ? (
                <div className="space-y-1">
                  <Label>Cartão</Label>
                  <Select
                    value={selectedCardId}
                    onValueChange={(value) => {
                      if (value) setSelectedCardId(value);
                    }}
                  >
                    <SelectTrigger className="w-full sm:w-96">
                      <SelectValue>
                        {(value) =>
                          value === "new"
                            ? "Novo cartão"
                            : (() => {
                                const card = savedCards.find((item) => item.id === value);
                                return card
                                  ? `${card.brand ?? "Cartão"} •••• ${card.lastFourDigits}${card.isDefault ? " (padrão)" : ""}`
                                  : "Selecione";
                              })()
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="new">Novo cartão</SelectItem>
                      {savedCards.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.brand ?? "Cartão"} •••• {item.lastFourDigits}
                          {item.isDefault ? " (padrão)" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}

              {selectedSavedCard ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="saved-card-cvv">CVV</Label>
                    <Input
                      id="saved-card-cvv"
                      inputMode="numeric"
                      maxLength={4}
                      autoComplete="cc-csc"
                      value={cardCvv}
                      onChange={(event) => setCardCvv(event.target.value)}
                    />
                  </div>
                  {installmentSelect}
                  <p className="text-muted-foreground text-xs sm:col-span-2">
                    Pedimos o CVV a cada compra por segurança. Ele não é armazenado.
                  </p>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="card-number">Número do cartão</Label>
                    <Input
                      id="card-number"
                      inputMode="numeric"
                      autoComplete="cc-number"
                      value={card.number}
                      onChange={(event) =>
                        setCard({ ...card, number: event.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="card-holder">Nome impresso no cartão</Label>
                    <Input
                      id="card-holder"
                      autoComplete="cc-name"
                      value={card.holder}
                      onChange={(event) =>
                        setCard({ ...card, holder: event.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="card-exp-month">Validade (MM/AA)</Label>
                    <div className="flex gap-2">
                      <Input
                        id="card-exp-month"
                        placeholder="MM"
                        maxLength={2}
                        value={card.expiryMonth}
                        onChange={(event) =>
                          setCard({ ...card, expiryMonth: event.target.value })
                        }
                      />
                      <Input
                        placeholder="AA"
                        maxLength={2}
                        value={card.expiryYear}
                        onChange={(event) =>
                          setCard({ ...card, expiryYear: event.target.value })
                        }
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="card-cvv">CVV</Label>
                    <Input
                      id="card-cvv"
                      inputMode="numeric"
                      maxLength={4}
                      autoComplete="cc-csc"
                      value={card.cvv}
                      onChange={(event) => setCard({ ...card, cvv: event.target.value })}
                    />
                  </div>
                  {installmentSelect}
                  <div className="space-y-1">
                    <Label htmlFor="card-doc">CPF/CNPJ do titular</Label>
                    <Input
                      id="card-doc"
                      inputMode="numeric"
                      value={card.docNumber}
                      onChange={(event) =>
                        setCard({ ...card, docNumber: event.target.value })
                      }
                    />
                  </div>
                  {canSaveAddress ? (
                    <div className="flex items-center gap-2 sm:col-span-2">
                      <Checkbox
                        id="save-card"
                        checked={saveNewCard}
                        onCheckedChange={(value) => setSaveNewCard(value === true)}
                      />
                      <Label htmlFor="save-card">
                        Salvar este cartão para próximas compras
                      </Label>
                    </div>
                  ) : null}
                  <p className="text-muted-foreground text-xs sm:col-span-2">
                    Os dados do cartão são tokenizados pelo Mercado Pago no seu navegador.
                    O CVV nunca é armazenado.
                  </p>
                </div>
              )}
            </div>
          ) : null}

          {paymentProvider === "mercadopago" && mercadoPagoEnvironment === "sandbox" ? (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
              Modo sandbox do Mercado Pago ativo: use contas e cartões de teste.
            </p>
          ) : null}

          <p className="text-muted-foreground text-xs">
            {paymentProvider === "mercadopago"
              ? "Pagamento processado pelo Mercado Pago."
              : "Pagamento simulado (provider de desenvolvimento). Nenhuma cobrança real é feita."}
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Cupom</h2>
          <div className="flex gap-2">
            <Input
              value={coupon}
              onChange={(event) => setCoupon(event.target.value)}
              placeholder="Código do cupom"
            />
            <Button type="button" variant="secondary" onClick={applyCoupon}>
              Aplicar
            </Button>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Cartão de presente</h2>
          <Label htmlFor="gift-card-code">Código ou link do cartão</Label>
          <div className="flex gap-2">
            <Input
              id="gift-card-code"
              value={giftCardCode}
              onChange={(event) => {
                setGiftCardCode(event.target.value);
                setGiftCard(null);
              }}
              placeholder="Ex.: ABCD2345EF"
              autoCapitalize="characters"
              spellCheck={false}
              autoComplete="off"
            />
            <Button
              type="button"
              variant="secondary"
              onClick={applyGiftCard}
              disabled={checkingGiftCard || !giftCardCode.trim()}
            >
              {checkingGiftCard ? "Validando..." : "Aplicar"}
            </Button>
          </div>
          <p className="text-muted-foreground text-xs">
            Uso único no site ou na loja física. O valor não utilizado nesta compra não
            gera saldo.
          </p>
          {giftCard ? (
            <div className="flex items-center justify-between gap-2 text-sm">
              <span>Cartão de {formatCurrency(giftCard.amount / 100)} aplicado.</span>
              <Button
                type="button"
                variant="ghost"
                onClick={async () => {
                  setGiftCard(null);
                  setGiftCardCode("");
                  await clearGiftCardSelectionAction();
                  if (searchParams.has("giftCard")) {
                    const params = new URLSearchParams(searchParams.toString());
                    params.delete("giftCard");
                    router.replace(`/checkout${params.size ? `?${params}` : ""}`);
                  }
                }}
              >
                Remover
              </Button>
            </div>
          ) : null}
        </section>

        <section className="space-y-2">
          <Label htmlFor="notes">Observações</Label>
          <Textarea id="notes" {...register("notes")} />
        </section>

        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={
            pending ||
            (grandTotal > 0 &&
              paymentMethod === "CREDIT_CARD" &&
              paymentProvider === "mercadopago" &&
              !selectedInstallment)
          }
        >
          {pending ? "Processando..." : "Finalizar pedido"}
        </Button>
      </form>

      <aside className="h-fit min-w-0 space-y-4 rounded-lg border p-5 lg:sticky lg:top-24">
        <h2 className="text-sm font-semibold">Resumo do pedido</h2>
        <ul className="space-y-3">
          {cart.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-2 text-sm">
              <span className="text-muted-foreground min-w-0 break-words">
                {item.quantity}× {item.productName}
              </span>
              <span className="shrink-0 whitespace-nowrap">
                {formatCurrency(item.lineTotal)}
              </span>
            </li>
          ))}
        </ul>
        <Separator />
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Subtotal</span>
            <span>{formatCurrency(pricing.subtotal)}</span>
          </div>
          {pricing.promotionsDiscount > 0 ? (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Promoções</span>
              <span>-{formatCurrency(pricing.promotionsDiscount)}</span>
            </div>
          ) : null}
          {pricing.couponDiscount > 0 ? (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Cupom {couponCode}</span>
              <span>-{formatCurrency(pricing.couponDiscount)}</span>
            </div>
          ) : null}
          <div className="flex justify-between">
            <span className="text-muted-foreground">Frete</span>
            <span>
              {!selectedOption
                ? "Selecione"
                : shippingCost <= 0
                  ? "Grátis"
                  : formatCurrency(shippingCost)}
            </span>
          </div>
          {shippingDiscount > 0 ? (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Frete grátis</span>
              <span>-{formatCurrency(shippingDiscount)}</span>
            </div>
          ) : null}
          {paymentMethod === "CREDIT_CARD" && selectedInstallment?.surchargeAmount ? (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Acréscimo do parcelamento</span>
              <span>{formatCurrency(selectedInstallment.surchargeAmount)}</span>
            </div>
          ) : null}
          {paymentMethod === "CREDIT_CARD" &&
          selectedInstallment?.gatewayInterestAmount ? (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Juros do Mercado Pago</span>
              <span>{formatCurrency(selectedInstallment.gatewayInterestAmount)}</span>
            </div>
          ) : null}
        </div>
        <Separator />
        {giftCardPayment.discount > 0 ? (
          <div className="flex justify-between text-sm">
            <span>Cartão de presente</span>
            <span>-{formatCurrency(giftCardPayment.discount)}</span>
          </div>
        ) : null}
        <div className="flex justify-between text-base font-semibold">
          <span>Total</span>
          <span>
            {formatCurrency(
              paymentMethod === "CREDIT_CARD" && selectedInstallment
                ? selectedInstallment.totalAmount
                : grandTotal,
            )}
          </span>
        </div>
        {paymentMethod === "CREDIT_CARD" && selectedInstallment ? (
          <p className="text-muted-foreground text-sm">
            {installmentLabel(selectedInstallment)}
          </p>
        ) : null}
        {couponCode ? (
          <p className="text-muted-foreground text-xs">
            Cupom <strong>{couponCode}</strong> aplicado.
          </p>
        ) : null}
      </aside>
    </div>
  );
}
