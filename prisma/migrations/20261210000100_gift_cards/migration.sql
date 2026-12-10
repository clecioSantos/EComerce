BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TYPE "GiftCardStatus" AS ENUM ('PENDING', 'ACTIVE', 'RESERVED', 'USED', 'VOID');
ALTER TABLE "orders" ADD COLUMN "giftCardDiscount" DECIMAL(12,2) NOT NULL DEFAULT 0;

CREATE TABLE "gift_card_settings" (
  "storeId" TEXT NOT NULL PRIMARY KEY REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "amounts" INTEGER[] NOT NULL DEFAULT ARRAY[5000,10000,20000]::INTEGER[],
  "allowCustomAmount" BOOLEAN NOT NULL DEFAULT false,
  "minAmount" INTEGER NOT NULL DEFAULT 1000,
  "maxAmount" INTEGER NOT NULL DEFAULT 500000,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "gift_card_settings_limits" CHECK ("minAmount" >= 100 AND "maxAmount" >= "minAmount" AND "maxAmount" <= 10000000),
  CONSTRAINT "gift_card_settings_amounts" CHECK (0 < ALL("amounts"))
);

CREATE TABLE "gift_cards" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "storeId" TEXT NOT NULL REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "token" TEXT NOT NULL,
  "issueKey" TEXT NOT NULL,
  "amount" INTEGER NOT NULL CHECK ("amount" >= 100 AND "amount" <= 10000000),
  "status" "GiftCardStatus" NOT NULL DEFAULT 'PENDING',
  "orderId" TEXT REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "redemptionOrderId" TEXT REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "buyerId" TEXT,
  "issuedById" TEXT,
  "paymentReference" TEXT,
  "activatedAt" TIMESTAMP(3),
  "usedAt" TIMESTAMP(3),
  "usedById" TEXT,
  "usedChannel" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "gift_card_used_state" CHECK (
    ("status" = 'USED' AND "usedAt" IS NOT NULL AND "usedById" IS NOT NULL) OR
    ("status" <> 'USED' AND "usedAt" IS NULL AND "usedById" IS NULL)
  ),
  CONSTRAINT "gift_card_reserved_state" CHECK ("status" <> 'RESERVED' OR "redemptionOrderId" IS NOT NULL)
);
CREATE UNIQUE INDEX "gift_cards_token_key" ON "gift_cards"("token");
CREATE UNIQUE INDEX "gift_cards_issueKey_key" ON "gift_cards"("issueKey");
CREATE UNIQUE INDEX "gift_cards_orderId_key" ON "gift_cards"("orderId");
CREATE UNIQUE INDEX "gift_cards_redemptionOrderId_key" ON "gift_cards"("redemptionOrderId");
CREATE INDEX "gift_cards_storeId_createdAt_idx" ON "gift_cards"("storeId", "createdAt");
CREATE INDEX "gift_cards_buyerId_idx" ON "gift_cards"("buyerId");

-- Only the server's database role may access bearer codes and configuration.
ALTER TABLE "gift_cards" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "gift_card_settings" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "gift_cards", "gift_card_settings" FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON "gift_cards", "gift_card_settings" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON "gift_cards", "gift_card_settings" FROM authenticated;
  END IF;
END $$;
COMMIT;
