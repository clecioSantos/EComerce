-- Existing catalog belongs to the legacy storefront. Measures stay NULL;
-- fallback defaults are resolved dynamically and never backfilled.
ALTER TABLE "categories"
  ADD COLUMN "storeId" TEXT NOT NULL DEFAULT 'legacy-store',
  ADD COLUMN "weight" DECIMAL(10,3),
  ADD COLUMN "height" DECIMAL(10,2),
  ADD COLUMN "width" DECIMAL(10,2),
  ADD COLUMN "length" DECIMAL(10,2);
CREATE INDEX "categories_storeId_idx" ON "categories"("storeId");
ALTER TABLE "categories" ADD CONSTRAINT "categories_storeId_fkey"
  FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "categories"
  ADD CONSTRAINT "categories_weight_positive" CHECK ("weight" IS NULL OR "weight" > 0),
  ADD CONSTRAINT "categories_height_positive" CHECK ("height" IS NULL OR "height" > 0),
  ADD CONSTRAINT "categories_width_positive" CHECK ("width" IS NULL OR "width" > 0),
  ADD CONSTRAINT "categories_length_positive" CHECK ("length" IS NULL OR "length" > 0);
