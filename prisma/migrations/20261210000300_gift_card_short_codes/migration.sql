BEGIN;
SET LOCAL lock_timeout = '5s';

-- 32 unambiguous symbols; each character uses five random bits from a UUID v4.
-- The default also supports cards issued by the previous application version.
CREATE FUNCTION public.new_gift_card_code() RETURNS TEXT
LANGUAGE SQL VOLATILE SECURITY INVOKER
SET search_path = pg_catalog
AS $$
  SELECT string_agg(
    substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
      (get_byte(decode(replace(gen_random_uuid()::text, '-', ''), 'hex'), 0) & 31) + 1,
      1), '' ORDER BY n)
  FROM generate_series(1, 10) AS chars(n);
$$;

REVOKE ALL ON FUNCTION public.new_gift_card_code() FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.new_gift_card_code() FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION public.new_gift_card_code() FROM authenticated;
  END IF;
END $$;

ALTER TABLE "gift_cards" ADD COLUMN "code" TEXT NOT NULL DEFAULT public.new_gift_card_code();
ALTER TABLE "gift_cards" ADD CONSTRAINT "gift_cards_code_format" CHECK ("code" ~ '^[A-HJ-NP-Z2-9]{10}$');
CREATE UNIQUE INDEX "gift_cards_code_key" ON "gift_cards"("code");
COMMIT;
