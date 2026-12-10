-- CreateEnum
CREATE TYPE "MoneyMethod" AS ENUM ('CASH', 'PIX', 'CARD', 'OTHER');

-- CreateEnum
CREATE TYPE "CashEntryKind" AS ENUM ('SALE', 'REFUND', 'EXCHANGE', 'DEPOSIT', 'WITHDRAWAL', 'EXPENSE');

-- CreateEnum
CREATE TYPE "AssistedSaleStatus" AS ENUM ('ACTIVE', 'CONVERTED', 'EXPIRED', 'CANCELED');

-- CreateEnum
CREATE TYPE "RestockSubscriptionStatus" AS ENUM ('WAITING', 'QUEUED', 'NOTIFIED', 'CANCELED');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('WHATSAPP');

-- CreateEnum
CREATE TYPE "NotificationJobStatus" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'FAILED', 'UNKNOWN', 'CANCELED');

-- AlterTable
ALTER TABLE "product_variants" ADD COLUMN     "averageCost" DECIMAL(12,4);

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "crmIndexedAt" TIMESTAMP(3),
ADD COLUMN     "customerContactId" TEXT;

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "unitCost" DECIMAL(12,4);

-- CreateTable
CREATE TABLE "cash_sessions" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL DEFAULT 'legacy-store',
    "openedBy" TEXT NOT NULL,
    "closedBy" TEXT,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "openingAmount" DECIMAL(12,2) NOT NULL,
    "expectedClose" JSONB,
    "countedClose" JSONB,
    "variance" JSONB,
    "notes" TEXT,

    CONSTRAINT "cash_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_entries" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "orderId" TEXT,
    "returnCaseId" TEXT,
    "actorUserId" TEXT NOT NULL,
    "kind" "CashEntryKind" NOT NULL,
    "method" "MoneyMethod" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "fee" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "feeKnown" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL DEFAULT 'legacy-store',
    "name" TEXT NOT NULL,
    "document" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_receipts" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "storeId" TEXT NOT NULL DEFAULT 'legacy-store',
    "supplierId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "invoice" TEXT,
    "freight" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,

    CONSTRAINT "purchase_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_receipt_lines" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitCost" DECIMAL(12,4) NOT NULL,
    "freightShare" DECIMAL(12,2) NOT NULL,
    "totalCost" DECIMAL(12,2) NOT NULL,
    "previousCost" DECIMAL(12,4),
    "averageCost" DECIMAL(12,4),

    CONSTRAINT "purchase_receipt_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_contacts" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL DEFAULT 'legacy-store',
    "userId" TEXT,
    "lookupKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "preferences" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customer_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_expenses" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "note" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assisted_sales" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL DEFAULT 'legacy-store',
    "cartId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenCipher" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "claimedById" TEXT,
    "convertedOrderId" TEXT,
    "status" "AssistedSaleStatus" NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "customerName" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assisted_sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assisted_sale_lines" (
    "id" TEXT NOT NULL,
    "assistedSaleId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "assisted_sale_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_alerts" (
    "id" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "available" INTEGER NOT NULL,
    "threshold" INTEGER NOT NULL,
    "acknowledgedAt" TIMESTAMP(3),
    "acknowledgedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "restock_subscriptions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "status" "RestockSubscriptionStatus" NOT NULL DEFAULT 'WAITING',
    "generation" INTEGER NOT NULL DEFAULT 1,
    "recipient" TEXT NOT NULL,
    "unsubscribeHash" TEXT NOT NULL,
    "consentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "restock_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_jobs" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "generation" INTEGER NOT NULL,
    "status" "NotificationJobStatus" NOT NULL DEFAULT 'PENDING',
    "payload" JSONB NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "firstAttemptAt" TIMESTAMP(3),
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedUntil" TIMESTAMP(3),
    "providerId" TEXT,
    "attemptKey" TEXT,
    "error" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_settings" (
    "storeId" TEXT NOT NULL,
    "whatsappEnabled" BOOLEAN NOT NULL DEFAULT false,
    "whatsappPhoneId" TEXT NOT NULL DEFAULT '',
    "whatsappTemplate" TEXT NOT NULL DEFAULT '',
    "whatsappLanguage" TEXT NOT NULL DEFAULT 'pt_BR',
    "whatsappApiVersion" TEXT NOT NULL DEFAULT 'v27.0',
    "whatsappToken" TEXT,
    "whatsappAppSecret" TEXT,
    "whatsappVerifyToken" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_settings_pkey" PRIMARY KEY ("storeId")
);

-- CreateIndex
CREATE INDEX "cash_sessions_storeId_openedAt_idx" ON "cash_sessions"("storeId", "openedAt");

-- CreateIndex
CREATE UNIQUE INDEX "cash_entries_eventKey_key" ON "cash_entries"("eventKey");

-- CreateIndex
CREATE INDEX "cash_entries_sessionId_createdAt_idx" ON "cash_entries"("sessionId", "createdAt");

-- CreateIndex
CREATE INDEX "cash_entries_orderId_idx" ON "cash_entries"("orderId");

-- CreateIndex
CREATE INDEX "cash_entries_returnCaseId_idx" ON "cash_entries"("returnCaseId");

-- CreateIndex
CREATE INDEX "suppliers_storeId_name_idx" ON "suppliers"("storeId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipts_number_key" ON "purchase_receipts"("number");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipts_idempotencyKey_key" ON "purchase_receipts"("idempotencyKey");

-- CreateIndex
CREATE INDEX "purchase_receipts_storeId_receivedAt_idx" ON "purchase_receipts"("storeId", "receivedAt");

-- CreateIndex
CREATE INDEX "purchase_receipts_supplierId_idx" ON "purchase_receipts"("supplierId");

-- CreateIndex
CREATE INDEX "purchase_receipt_lines_variantId_idx" ON "purchase_receipt_lines"("variantId");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipt_lines_receiptId_variantId_key" ON "purchase_receipt_lines"("receiptId", "variantId");

-- CreateIndex
CREATE INDEX "customer_contacts_storeId_email_idx" ON "customer_contacts"("storeId", "email");

-- CreateIndex
CREATE INDEX "customer_contacts_userId_idx" ON "customer_contacts"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "customer_contacts_storeId_lookupKey_key" ON "customer_contacts"("storeId", "lookupKey");

-- CreateIndex
CREATE UNIQUE INDEX "order_expenses_eventKey_key" ON "order_expenses"("eventKey");

-- CreateIndex
CREATE INDEX "order_expenses_orderId_idx" ON "order_expenses"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "assisted_sales_cartId_key" ON "assisted_sales"("cartId");

-- CreateIndex
CREATE UNIQUE INDEX "assisted_sales_tokenHash_key" ON "assisted_sales"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "assisted_sales_idempotencyKey_key" ON "assisted_sales"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "assisted_sales_convertedOrderId_key" ON "assisted_sales"("convertedOrderId");

-- CreateIndex
CREATE INDEX "assisted_sales_storeId_status_expiresAt_idx" ON "assisted_sales"("storeId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "assisted_sales_claimedById_idx" ON "assisted_sales"("claimedById");

-- CreateIndex
CREATE INDEX "assisted_sale_lines_variantId_idx" ON "assisted_sale_lines"("variantId");

-- CreateIndex
CREATE UNIQUE INDEX "assisted_sale_lines_assistedSaleId_variantId_key" ON "assisted_sale_lines"("assistedSaleId", "variantId");

-- CreateIndex
CREATE UNIQUE INDEX "stock_alerts_variantId_key" ON "stock_alerts"("variantId");

-- CreateIndex
CREATE INDEX "stock_alerts_active_updatedAt_idx" ON "stock_alerts"("active", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "restock_subscriptions_unsubscribeHash_key" ON "restock_subscriptions"("unsubscribeHash");

-- CreateIndex
CREATE INDEX "restock_subscriptions_variantId_status_idx" ON "restock_subscriptions"("variantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "restock_subscriptions_userId_variantId_channel_key" ON "restock_subscriptions"("userId", "variantId", "channel");

-- CreateIndex
CREATE INDEX "notification_jobs_status_nextAttemptAt_idx" ON "notification_jobs"("status", "nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "notification_jobs_subscriptionId_generation_key" ON "notification_jobs"("subscriptionId", "generation");

-- CreateIndex
CREATE INDEX "orders_customerContactId_idx" ON "orders"("customerContactId");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_customerContactId_fkey" FOREIGN KEY ("customerContactId") REFERENCES "customer_contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_entries" ADD CONSTRAINT "cash_entries_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "cash_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_entries" ADD CONSTRAINT "cash_entries_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_entries" ADD CONSTRAINT "cash_entries_returnCaseId_fkey" FOREIGN KEY ("returnCaseId") REFERENCES "return_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_lines" ADD CONSTRAINT "purchase_receipt_lines_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "purchase_receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receipt_lines" ADD CONSTRAINT "purchase_receipt_lines_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_contacts" ADD CONSTRAINT "customer_contacts_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_contacts" ADD CONSTRAINT "customer_contacts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_expenses" ADD CONSTRAINT "order_expenses_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assisted_sales" ADD CONSTRAINT "assisted_sales_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assisted_sales" ADD CONSTRAINT "assisted_sales_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "carts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assisted_sales" ADD CONSTRAINT "assisted_sales_claimedById_fkey" FOREIGN KEY ("claimedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assisted_sales" ADD CONSTRAINT "assisted_sales_convertedOrderId_fkey" FOREIGN KEY ("convertedOrderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assisted_sale_lines" ADD CONSTRAINT "assisted_sale_lines_assistedSaleId_fkey" FOREIGN KEY ("assistedSaleId") REFERENCES "assisted_sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assisted_sale_lines" ADD CONSTRAINT "assisted_sale_lines_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_alerts" ADD CONSTRAINT "stock_alerts_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "restock_subscriptions" ADD CONSTRAINT "restock_subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "restock_subscriptions" ADD CONSTRAINT "restock_subscriptions_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_jobs" ADD CONSTRAINT "notification_jobs_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "restock_subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Only one drawer may be open for a store, even across multiple server processes.
CREATE UNIQUE INDEX cash_sessions_one_open_per_store ON cash_sessions ("storeId") WHERE "closedAt" IS NULL;
ALTER TABLE cash_sessions ADD CONSTRAINT cash_opening_nonnegative CHECK ("openingAmount" >= 0);
ALTER TABLE cash_entries ADD CONSTRAINT cash_fee_nonnegative CHECK (fee >= 0);
ALTER TABLE product_variants ADD CONSTRAINT variant_average_cost_nonnegative CHECK ("averageCost" IS NULL OR "averageCost" >= 0);
ALTER TABLE order_items ADD CONSTRAINT order_item_cost_nonnegative CHECK ("unitCost" IS NULL OR "unitCost" >= 0);
ALTER TABLE purchase_receipts ADD CONSTRAINT receipt_amounts_nonnegative CHECK (total >= 0 AND freight >= 0);
ALTER TABLE purchase_receipt_lines ADD CONSTRAINT receipt_line_valid CHECK (quantity > 0 AND "unitCost" >= 0 AND "totalCost" >= 0 AND "freightShare" >= 0 AND ("averageCost" IS NULL OR "averageCost" >= 0));
ALTER TABLE assisted_sale_lines ADD CONSTRAINT assisted_quantity_positive CHECK (quantity > 0);
ALTER TABLE restock_subscriptions ADD CONSTRAINT restock_generation_positive CHECK (generation > 0);
ALTER TABLE notification_jobs ADD CONSTRAINT notification_attempts_nonnegative CHECK (attempts >= 0 AND generation > 0);
-- These tables are accessible only through authenticated server-side services.
ALTER TABLE "cash_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cash_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "suppliers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "purchase_receipts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "purchase_receipt_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customer_contacts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "order_expenses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assisted_sales" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assisted_sale_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_alerts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "restock_subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_jobs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_settings" ENABLE ROW LEVEL SECURITY;
DO $$ DECLARE t text; r text; BEGIN
 FOREACH t IN ARRAY ARRAY['cash_sessions','cash_entries','suppliers','purchase_receipts','purchase_receipt_lines','customer_contacts','order_expenses','assisted_sales','assisted_sale_lines','stock_alerts','restock_subscriptions','notification_jobs','notification_settings'] LOOP
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
   IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=r) THEN EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', t, r); END IF;
  END LOOP;
 END LOOP;
END $$;
