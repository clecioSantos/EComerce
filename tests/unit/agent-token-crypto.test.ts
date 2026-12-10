// @vitest-environment node
import { createCipheriv } from "node:crypto";
import { it, expect } from "vitest";
import {
  encryptAgentToken,
  decryptAgentToken,
} from "../../agent-service/src/token-crypto";
it("lê o formato cifrado já utilizado pelo agente", () => {
  const key = Buffer.alloc(32, 42),
    iv = Buffer.alloc(12, 7),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  const payload = Buffer.concat([
    cipher.update("existing-token", "utf8"),
    cipher.final(),
  ]);
  const old = [
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    payload.toString("hex"),
  ].join(".");
  expect(decryptAgentToken(old, key)).toBe("existing-token");
  expect(decryptAgentToken(encryptAgentToken("new-token", key), key)).toBe("new-token");
  expect(() => decryptAgentToken(old, Buffer.alloc(32, 43))).toThrow();
  expect(() => decryptAgentToken(old + ".unexpected", key)).toThrow();
});
