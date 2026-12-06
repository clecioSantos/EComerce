CREATE TYPE "ReturnKind" AS ENUM ('RETURN', 'EXCHANGE');
CREATE TYPE "ReturnSettlementMethod" AS ENUM ('MANUAL', 'GATEWAY');
CREATE TYPE "ReturnSettlementStatus" AS ENUM ('PENDING', 'PROCESSING', 'SETTLED');
CREATE TYPE "ReturnDestination" AS ENUM ('AVAILABLE', 'QUARANTINE');
ALTER TABLE "orders" ADD COLUMN "returnedTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
                     ADD COLUMN "refundPending" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "orders" ADD CONSTRAINT "orders_returnedTotal_valid" CHECK ("returnedTotal" >= 0 AND "returnedTotal" <= "grandTotal");
CREATE TABLE "return_cases" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "number" TEXT NOT NULL,
  "orderId" TEXT NOT NULL REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "replacementOrderId" TEXT REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "paymentId" TEXT REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "actorUserId" TEXT REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "kind" "ReturnKind" NOT NULL,
  "reason" TEXT NOT NULL,
  "creditTotal" DECIMAL(12,2) NOT NULL CHECK ("creditTotal" >= 0),
  "extraRefundAmount" DECIMAL(12,2) NOT NULL DEFAULT 0 CHECK ("extraRefundAmount" >= 0),
  "balance" DECIMAL(12,2) NOT NULL,
  "settlementMethod" "ReturnSettlementMethod" NOT NULL,
  "settlementStatus" "ReturnSettlementStatus" NOT NULL DEFAULT 'PENDING',
  "settlementNote" TEXT,
  "settledAt" TIMESTAMP(3),
  "processingUntil" TIMESTAMP(3),
  "providerRefundId" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "return_cases_number_key" ON "return_cases"("number");
CREATE UNIQUE INDEX "return_cases_replacementOrderId_key" ON "return_cases"("replacementOrderId");
CREATE UNIQUE INDEX "return_cases_providerRefundId_key" ON "return_cases"("providerRefundId");
CREATE UNIQUE INDEX "return_cases_idempotencyKey_key" ON "return_cases"("idempotencyKey");
CREATE INDEX "return_cases_orderId_createdAt_idx" ON "return_cases"("orderId", "createdAt");
CREATE INDEX "return_cases_settlementStatus_createdAt_idx" ON "return_cases"("settlementStatus", "createdAt");
CREATE INDEX "return_cases_paymentId_idx" ON "return_cases"("paymentId");
CREATE INDEX "return_cases_actorUserId_idx" ON "return_cases"("actorUserId");
CREATE TABLE "return_lines" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "returnCaseId" TEXT NOT NULL REFERENCES "return_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "orderItemId" TEXT NOT NULL REFERENCES "order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "quantity" INTEGER NOT NULL CHECK ("quantity" > 0),
  "approvedQuantity" INTEGER NOT NULL DEFAULT 0,
  "discardedQuantity" INTEGER NOT NULL DEFAULT 0,
  "destination" "ReturnDestination" NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL CHECK ("amount" >= 0),
  CONSTRAINT "return_lines_resolution_valid" CHECK ("approvedQuantity" >= 0 AND "discardedQuantity" >= 0 AND "approvedQuantity" + "discardedQuantity" <= "quantity")
);
CREATE UNIQUE INDEX "return_lines_returnCaseId_orderItemId_key" ON "return_lines"("returnCaseId", "orderItemId");
CREATE INDEX "return_lines_orderItemId_idx" ON "return_lines"("orderItemId");
-- Access is exclusively server-side through Prisma and the application's admin DAL.
ALTER TABLE "return_cases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "return_lines" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON "return_cases", "return_lines" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON "return_cases", "return_lines" FROM authenticated;
  END IF;
END $$;
