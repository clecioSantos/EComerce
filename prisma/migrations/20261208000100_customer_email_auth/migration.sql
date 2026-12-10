ALTER TABLE "users" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;

-- Existing accounts retain access. Only registrations created after this migration
-- must prove ownership of the mailbox before signing in with a password.
UPDATE "users" SET "emailVerified" = CURRENT_TIMESTAMP WHERE "emailVerified" IS NULL;
