ALTER TABLE "agency_settings"
  ADD COLUMN "description" TEXT,
  ADD COLUMN "about" TEXT,
  ADD COLUMN "privacy_policy" TEXT,
  ADD COLUMN "terms_and_conditions" TEXT,
  ADD COLUMN "business_hours" VARCHAR(500),
  ADD COLUMN "footer_heading" VARCHAR(160),
  ADD COLUMN "footer_message" VARCHAR(500),
  ADD COLUMN "contact_message" VARCHAR(1000),
  ADD COLUMN "footer_media_id" UUID,
  ADD COLUMN "planning_media_id" UUID;

ALTER TABLE "agency_settings" ADD CONSTRAINT "agency_settings_footer_media_id_fkey"
  FOREIGN KEY ("footer_media_id") REFERENCES "media_assets" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "agency_settings" ADD CONSTRAINT "agency_settings_planning_media_id_fkey"
  FOREIGN KEY ("planning_media_id") REFERENCES "media_assets" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "agency_settings_footer_media_id_idx" ON "agency_settings" ("footer_media_id");
CREATE INDEX "agency_settings_planning_media_id_idx" ON "agency_settings" ("planning_media_id");
