ALTER TABLE "media_assets" ADD COLUMN "deletion_pending_at" TIMESTAMPTZ(3);

-- Serialize new references with the operation that marks an asset for deletion.
CREATE FUNCTION require_attachable_media(asset_id UUID) RETURNS VOID
LANGUAGE plpgsql AS $$
DECLARE pending TIMESTAMPTZ;
BEGIN
  IF asset_id IS NULL THEN RETURN; END IF;
  SELECT deletion_pending_at INTO pending FROM media_assets WHERE id = asset_id FOR SHARE;
  IF NOT FOUND OR pending IS NOT NULL THEN
    RAISE EXCEPTION 'Media asset is unavailable for attachment' USING ERRCODE = '23514';
  END IF;
END;
$$;

CREATE FUNCTION guard_media_attachment() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM require_attachable_media(NEW.media_asset_id);
  RETURN NEW;
END;
$$;

CREATE TRIGGER gallery_items_attachable_media
  BEFORE INSERT OR UPDATE OF media_asset_id ON gallery_items
  FOR EACH ROW EXECUTE FUNCTION guard_media_attachment();
CREATE TRIGGER homepage_banners_attachable_media
  BEFORE INSERT OR UPDATE OF media_asset_id ON homepage_banners
  FOR EACH ROW EXECUTE FUNCTION guard_media_attachment();

CREATE FUNCTION guard_agency_media_attachment() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM require_attachable_media(NEW.logo_media_id);
  PERFORM require_attachable_media(NEW.footer_media_id);
  PERFORM require_attachable_media(NEW.planning_media_id);
  RETURN NEW;
END;
$$;

CREATE TRIGGER agency_settings_attachable_media
  BEFORE INSERT OR UPDATE OF logo_media_id, footer_media_id, planning_media_id ON agency_settings
  FOR EACH ROW EXECUTE FUNCTION guard_agency_media_attachment();
