ALTER TABLE "homepage_banners" ALTER COLUMN "media_asset_id" DROP NOT NULL;
ALTER TABLE "homepage_banners" ADD CONSTRAINT "homepage_banners_published_media_check"
  CHECK ("status" <> 'PUBLISHED' OR "media_asset_id" IS NOT NULL);
