ALTER TABLE "stores" ADD COLUMN "installmentSettings" JSONB;
ALTER TABLE "orders" ADD COLUMN "financingTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
                     ADD COLUMN "paymentTerms" JSONB;
