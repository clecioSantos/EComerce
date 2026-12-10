ALTER TABLE "notification_settings"
ADD COLUMN "whatsappTemplateStatus" TEXT NOT NULL DEFAULT 'UNCONFIGURED',
ADD COLUMN "whatsappTemplateCheckedAt" TIMESTAMP(3),
ADD COLUMN "whatsappTemplateConnection" TEXT;
