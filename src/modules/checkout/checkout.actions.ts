"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/dal";

import { placeOrder, type PaymentResult } from "./checkout.service";
import { checkoutOrderSchema } from "@/modules/orders/schemas";
import {
  friendlyMercadoPagoMessage,
  MercadoPagoError,
} from "@/modules/payments/providers/mercadopago/errors";

export interface PlaceOrderActionResult {
  ok: boolean;
  orderId?: string;
  orderNumber?: string;
  paymentStatus?: string;
  payment?: PaymentResult | null;
  error?: string;
  /** Detalhe técnico (sem secrets) para depuração no console do navegador. */
  detail?: {
    kind?: string;
    status?: number;
    code?: string;
    message?: string;
    /** Payload (redigido) enviado ao Mercado Pago. */
    payload?: unknown;
  };
}

export async function placeOrderAction(input: unknown): Promise<PlaceOrderActionResult> {
  let registeredCustomer = false;
  try {
    const user = await getCurrentUser();
    registeredCustomer = Boolean(user);
    // Resolve the account before parsing: browser autofill or a stale session must
    // never replace the authenticated buyer's registered contact information.
    let request = input;
    if (user && input && typeof input === "object" && !Array.isArray(input)) {
      const payload = input as Record<string, unknown>;
      const customer =
        payload.customer &&
        typeof payload.customer === "object" &&
        !Array.isArray(payload.customer)
          ? (payload.customer as Record<string, unknown>)
          : {};
      request = {
        ...payload,
        customer: {
          ...customer,
          name: user.name?.trim() || customer.name,
          email: user.email,
          phone: customer.phone ?? user.phone ?? null,
        },
      };
    }
    const parsed = checkoutOrderSchema.parse(request);
    const result = await placeOrder(user?.id ?? null, parsed);
    revalidatePath("/carrinho");
    revalidatePath("/conta/pedidos");
    return {
      ok: true,
      orderId: result.orderId,
      orderNumber: result.orderNumber,
      paymentStatus: result.paymentStatus,
      payment: result.payment ?? null,
    };
  } catch (error) {
    if (error instanceof MercadoPagoError) {
      return {
        ok: false,
        error: friendlyMercadoPagoMessage(error, { registeredCustomer }),
        detail: {
          kind: error.kind,
          status: error.status,
          code: error.code,
          message: error.message,
          payload: error.requestPayload,
        },
      };
    }
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "Não foi possível concluir o pedido.",
    };
  }
}
