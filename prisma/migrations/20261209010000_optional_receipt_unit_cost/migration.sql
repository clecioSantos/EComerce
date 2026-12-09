-- Unknown costs remain distinct from explicitly zero-cost merchandise.
ALTER TABLE "purchase_receipt_lines" ALTER COLUMN "unitCost" DROP NOT NULL;
