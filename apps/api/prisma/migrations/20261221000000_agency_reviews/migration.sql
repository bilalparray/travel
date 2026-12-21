BEGIN;
CREATE TYPE "review_status" AS ENUM ('PENDING', 'APPROVED', 'HIDDEN');
CREATE TABLE "agency_reviews" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "submission_key" UUID NOT NULL,
  "display_name" VARCHAR(80) NOT NULL,
  "rating" SMALLINT NOT NULL CHECK ("rating" BETWEEN 1 AND 5),
  "comment" VARCHAR(2000) NOT NULL CHECK (length(trim("comment")) > 0),
  "status" "review_status" NOT NULL DEFAULT 'PENDING',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("id"),
  UNIQUE ("submission_key")
);
CREATE INDEX "agency_reviews_status_created_at_idx" ON "agency_reviews" ("status", "created_at");
ALTER TABLE audit_logs DROP CONSTRAINT audit_logs_action_check;
ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_action_check
  CHECK (action IN ('CREATE', 'UPDATE', 'PUBLISH', 'ARCHIVE', 'STATUS_CHANGE',
    'ANONYMIZE', 'REVOKE_SESSION', 'DISABLE', 'ENABLE', 'DELETE')
    AND entity_type IN ('ADMIN_ACCOUNT', 'ADMIN_SESSION', 'AGENCY_SETTINGS',
      'MEDIA_ASSET', 'GALLERY', 'DESTINATION', 'TOUR_PACKAGE', 'HOTEL', 'CAR',
      'VEHICLE_CATEGORY', 'ROOM_CATEGORY', 'AMENITY', 'CUSTOMER', 'INQUIRY', 'BOOKING',
      'HOMEPAGE_SETTINGS', 'HOMEPAGE_BANNER', 'HOMEPAGE_VIDEO', 'HOMEPAGE_BENEFIT', 'HOMEPAGE_FAQ', 'AGENCY_REVIEW'));
COMMIT;
