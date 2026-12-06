import { encryptAgentToken, decryptAgentToken } from "./token-crypto.js";
import { createHmac, timingSafeEqual } from "node:crypto";
import { config } from "./config.js";
const key = Buffer.from(config.MASTER_ENCRYPTION_KEY, "hex");

export function encrypt(text: string) {
  return encryptAgentToken(text, key);
}
export function decrypt(value: string) {
  return decryptAgentToken(value, key);
}
export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function validMetaSignature(body: Buffer, signature: string | undefined) {
  if (!signature?.startsWith("sha256=")) return false;
  const expected =
    "sha256=" + createHmac("sha256", config.META_APP_SECRET).update(body).digest("hex");
  return safeEqual(signature, expected);
}
