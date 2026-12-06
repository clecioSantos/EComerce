import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// Shared by the agent and the storefront; preserves the existing ciphertext format.
export function encryptAgentToken(text: string, key: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return [
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    ciphertext.toString("hex"),
  ].join(".");
}
export function decryptAgentToken(value: string, key: Buffer) {
  const [iv, tag, payload, extra] = value.split(".");
  if (
    extra !== undefined ||
    !/^[a-f0-9]{24}$/i.test(iv ?? "") ||
    !/^[a-f0-9]{32}$/i.test(tag ?? "") ||
    !/^(?:[a-f0-9]{2})*$/i.test(payload ?? "") ||
    payload === undefined
  )
    throw new Error("Invalid ciphertext");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "hex"));
  decipher.setAuthTag(Buffer.from(tag, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(payload, "hex")),
    decipher.final(),
  ]).toString("utf8");
}
