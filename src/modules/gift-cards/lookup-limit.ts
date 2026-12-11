import "server-only";

import { headers } from "next/headers";

const attempts = new Map<string, { count: number; expiresAt: number }>();
const WINDOW_MS = 60_000;

export function allowGiftCardCodeLookup(key: string, now = Date.now()): boolean {
  const current = attempts.get(key);
  if (current && current.expiresAt > now) {
    if (current.count >= 30) return false;
    current.count++;
    return true;
  }
  if (attempts.size >= 10_000) {
    for (const [id, entry] of attempts) if (entry.expiresAt <= now) attempts.delete(id);
    if (!attempts.has(key) && attempts.size >= 10_000) return false;
  }
  attempts.set(key, { count: 1, expiresAt: now + WINDOW_MS });
  return true;
}

export class GiftCardLookupLimitError extends Error {
  constructor() {
    super("Muitas tentativas de consultar cartões. Aguarde um minuto e tente novamente.");
  }
}

export async function assertGiftCardCodeLookupAllowed() {
  const h = await headers();
  const ip = (
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip") ||
    "unknown"
  ).slice(0, 128);
  if (!allowGiftCardCodeLookup(ip)) throw new GiftCardLookupLimitError();
}
