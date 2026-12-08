import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/db/prisma";
import { PUBLIC_STOREFRONT_STORE_ID } from "./appearance";

export const getPublicStoreContact = cache(async () => {
  // Read only the public number of the agent bound to this storefront.
  // No admin API, access token, secret or conversation is loaded.
  const rows = await prisma.$queryRaw<{ whatsappNumber: string }[]>`
    SELECT a.whatsapp_number AS "whatsappNumber"
    FROM stores s JOIN agent_stores a ON a.id::text = s."agentServiceId"
    WHERE s.id = ${PUBLIC_STOREFRONT_STORE_ID}
    LIMIT 1
  `;
  const phone = (rows[0]?.whatsappNumber ?? "")
    .trim()
    .replace(/^\+/, "")
    .replace(/[\s()-]/g, "");
  if (!/^[1-9]\d{7,14}$/.test(phone)) return null;
  const brazil = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(phone);
  return {
    href: `https://wa.me/${phone}`,
    label: brazil ? `+55 (${brazil[1]}) ${brazil[2]}-${brazil[3]}` : `+${phone}`,
  };
});
