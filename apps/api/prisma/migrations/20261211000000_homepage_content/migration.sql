BEGIN;

CREATE TABLE homepage_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton BOOLEAN NOT NULL UNIQUE DEFAULT true CHECK (singleton),
  hero_visible BOOLEAN NOT NULL DEFAULT true,
  sections JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(sections) = 'array' AND jsonb_array_length(sections) <= 9),
  gallery_id UUID REFERENCES galleries(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);
INSERT INTO homepage_settings (sections) VALUES (
  '[{"type":"destinations","heading":null,"visible":true},
    {"type":"packages","heading":null,"visible":true},
    {"type":"hotels","heading":null,"visible":true},
    {"type":"cars","heading":null,"visible":true},
    {"type":"videos","heading":null,"visible":true},
    {"type":"gallery","heading":null,"visible":true},
    {"type":"benefits","heading":null,"visible":true},
    {"type":"faqs","heading":null,"visible":true},
    {"type":"contact","heading":null,"visible":true}]'
);

CREATE TABLE homepage_banners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(160) NOT NULL,
  subtitle VARCHAR(350),
  media_asset_id UUID NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  cta_label VARCHAR(60),
  cta_path VARCHAR(180),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 9999),
  status publication_status NOT NULL DEFAULT 'DRAFT',
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CHECK ((cta_label IS NULL) = (cta_path IS NULL)),
  CHECK (cta_path IS NULL OR cta_path ~ '^(/contact|/(destinations|packages|hotels|cars)(/[a-z0-9]+(-[a-z0-9]+)*)?)$')
);
CREATE INDEX homepage_banners_status_position_idx ON homepage_banners(status, position);
CREATE INDEX homepage_banners_media_asset_id_idx ON homepage_banners(media_asset_id);

CREATE TABLE homepage_videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  youtube_id VARCHAR(11) NOT NULL UNIQUE CHECK (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  is_short BOOLEAN NOT NULL DEFAULT false,
  title VARCHAR(160) NOT NULL,
  description VARCHAR(600),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 9999),
  status publication_status NOT NULL DEFAULT 'DRAFT',
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);
CREATE INDEX homepage_videos_status_position_idx ON homepage_videos(status, position);

CREATE TABLE homepage_benefits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(120) NOT NULL,
  description VARCHAR(350) NOT NULL,
  icon VARCHAR(16) NOT NULL CHECK (icon IN ('compass', 'map', 'calendar', 'car')),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 9999),
  status publication_status NOT NULL DEFAULT 'DRAFT',
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);
CREATE INDEX homepage_benefits_status_position_idx ON homepage_benefits(status, position);

CREATE TABLE homepage_faqs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question VARCHAR(200) NOT NULL,
  answer VARCHAR(2000) NOT NULL,
  position INTEGER NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 9999),
  status publication_status NOT NULL DEFAULT 'DRAFT',
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);
CREATE INDEX homepage_faqs_status_position_idx ON homepage_faqs(status, position);

ALTER TABLE audit_logs DROP CONSTRAINT audit_logs_action_check;
ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_action_check
  CHECK (action IN ('CREATE', 'UPDATE', 'PUBLISH', 'ARCHIVE', 'STATUS_CHANGE',
    'ANONYMIZE', 'REVOKE_SESSION', 'DISABLE', 'ENABLE', 'DELETE')
    AND entity_type IN ('ADMIN_ACCOUNT', 'ADMIN_SESSION', 'AGENCY_SETTINGS',
      'MEDIA_ASSET', 'GALLERY', 'DESTINATION', 'TOUR_PACKAGE', 'HOTEL', 'CAR',
      'VEHICLE_CATEGORY', 'ROOM_CATEGORY', 'AMENITY', 'CUSTOMER', 'INQUIRY', 'BOOKING',
      'HOMEPAGE_SETTINGS', 'HOMEPAGE_BANNER', 'HOMEPAGE_VIDEO', 'HOMEPAGE_BENEFIT', 'HOMEPAGE_FAQ'));

COMMIT;
