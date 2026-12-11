BEGIN;
SET LOCAL lock_timeout = '5s';
DROP INDEX "gift_cards_orderId_key";
CREATE INDEX "gift_cards_orderId_idx" ON "gift_cards"("orderId");
CREATE TABLE "cart_gift_cards" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "cartId" TEXT NOT NULL REFERENCES "carts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "amount" INTEGER NOT NULL CHECK ("amount" >= 100 AND "amount" <= 10000000),
  "quantity" INTEGER NOT NULL DEFAULT 1 CHECK ("quantity" >= 1 AND "quantity" <= 99),
  "requestKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "cart_gift_cards_requestKey_key" ON "cart_gift_cards"("requestKey");
CREATE INDEX "cart_gift_cards_cartId_idx" ON "cart_gift_cards"("cartId");
ALTER TABLE "cart_gift_cards" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "cart_gift_cards" FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON "cart_gift_cards" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON "cart_gift_cards" FROM authenticated;
  END IF;
END $$;
COMMIT;
