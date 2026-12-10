CREATE TYPE "OrderSalesChannel" AS ENUM ('ONLINE', 'IN_STORE');
ALTER TABLE "orders"
  ADD COLUMN "salesChannel" "OrderSalesChannel" NOT NULL DEFAULT 'ONLINE',
  ALTER COLUMN "customerEmail" DROP NOT NULL,
  ALTER COLUMN "shippingAddress" DROP NOT NULL;
CREATE INDEX "orders_storeId_salesChannel_createdAt_idx" ON "orders"("storeId", "salesChannel", "createdAt");
ALTER TABLE "orders" ADD CONSTRAINT "orders_online_customer_and_shipping_check"
  CHECK ("salesChannel" = 'IN_STORE' OR ("customerEmail" IS NOT NULL AND "shippingAddress" IS NOT NULL));
ALTER TABLE "orders" ADD CONSTRAINT "orders_in_store_fulfillment_check"
  CHECK ("salesChannel" <> 'IN_STORE' OR (
    "shippingTotal" = 0 AND "shippingAddress" IS NULL
    AND "shippingProvider" IS NULL AND "shippingMethod" IS NULL AND "trackingCode" IS NULL
    AND (("status" = 'DELIVERED' AND "paymentStatus" = 'PAID')
      OR ("status" = 'CANCELED' AND "paymentStatus" = 'CANCELED'))
  ));
