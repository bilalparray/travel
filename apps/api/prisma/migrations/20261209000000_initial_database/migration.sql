BEGIN;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "admin_role" AS ENUM ('OWNER', 'MANAGER', 'AGENT');

-- CreateEnum
CREATE TYPE "publication_status" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "package_term_kind" AS ENUM ('INCLUSION', 'EXCLUSION');

-- CreateEnum
CREATE TYPE "booking_type" AS ENUM ('PACKAGE', 'HOTEL', 'CAR');

-- CreateEnum
CREATE TYPE "booking_status" AS ENUM ('PENDING', 'CONTACTED', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "booking_source" AS ENUM ('WEBSITE', 'WHATSAPP', 'PHONE', 'WALK_IN', 'ADMIN');

-- CreateEnum
CREATE TYPE "inquiry_kind" AS ENUM ('GENERAL', 'CUSTOM_TRIP');

-- CreateEnum
CREATE TYPE "inquiry_status" AS ENUM ('NEW', 'CONTACTED', 'CLOSED');

-- CreateEnum
CREATE TYPE "package_category" AS ENUM ('ADVENTURE', 'CULTURAL', 'FAMILY', 'HONEYMOON', 'LEISURE', 'OTHER');

-- CreateEnum
CREATE TYPE "pricing_type" AS ENUM ('PER_PERSON', 'PER_GROUP');

-- CreateEnum
CREATE TYPE "vehicle_category" AS ENUM ('HATCHBACK', 'SEDAN', 'SUV', 'VAN', 'MINIBUS', 'BUS', 'OTHER');

-- CreateEnum
CREATE TYPE "hotel_category" AS ENUM ('HOTEL', 'RESORT', 'HOMESTAY', 'GUEST_HOUSE', 'HOSTEL', 'HOUSEBOAT', 'COTTAGE', 'OTHER');

-- CreateEnum
CREATE TYPE "hotel_meal_plan" AS ENUM ('ROOM_ONLY', 'BREAKFAST', 'HALF_BOARD', 'FULL_BOARD', 'ALL_INCLUSIVE');

-- CreateEnum
CREATE TYPE "car_pricing_type" AS ENUM ('PER_DAY', 'PER_KILOMETRE', 'FIXED_TRIP', 'ON_REQUEST');

-- CreateEnum
CREATE TYPE "car_transmission" AS ENUM ('MANUAL', 'AUTOMATIC');

-- CreateEnum
CREATE TYPE "car_trip_type" AS ENUM ('ONE_WAY', 'ROUND_TRIP', 'LOCAL_SIGHTSEEING', 'MULTI_DAY');

-- CreateTable
CREATE TABLE "admin_accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" VARCHAR(254) NOT NULL,
    "display_name" VARCHAR(120) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "admin_role" NOT NULL,
    "disabled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "admin_id" UUID NOT NULL,
    "refresh_token_hash" BYTEA NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "last_used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "imagekit_file_id" VARCHAR(255) NOT NULL,
    "url" TEXT NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "default_alt_text" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "galleries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(150) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "galleries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gallery_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "gallery_id" UUID NOT NULL,
    "media_asset_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "alt_text_override" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gallery_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agency_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "singleton" BOOLEAN NOT NULL DEFAULT true,
    "name" VARCHAR(120),
    "full_name" VARCHAR(200),
    "tagline" VARCHAR(250),
    "logo_media_id" UUID,
    "logo_url" TEXT,
    "favicon_url" TEXT,
    "primary_color" VARCHAR(7),
    "secondary_color" VARCHAR(7),
    "email" VARCHAR(254),
    "phone" VARCHAR(32),
    "whatsapp" VARCHAR(32),
    "address" TEXT,
    "website_url" TEXT,
    "facebook_url" TEXT,
    "instagram_url" TEXT,
    "youtube_url" TEXT,
    "default_currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "default_timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    "inquiry_retention_months" SMALLINT NOT NULL DEFAULT 12,
    "rejected_booking_retention_months" SMALLINT NOT NULL DEFAULT 12,
    "updated_by_admin_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agency_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "destinations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "slug" VARCHAR(160) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "country_code" VARCHAR(2) NOT NULL,
    "region" VARCHAR(120),
    "description" TEXT,
    "status" "publication_status" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMPTZ(3),
    "gallery_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "destinations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tour_packages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "slug" VARCHAR(160) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "category" "package_category" NOT NULL,
    "pricing_type" "pricing_type" NOT NULL,
    "summary" TEXT,
    "description" TEXT,
    "starting_price" DECIMAL(14,2),
    "discounted_price" DECIMAL(14,2),
    "duration_nights" SMALLINT NOT NULL,
    "min_travellers" SMALLINT,
    "max_travellers" SMALLINT,
    "accommodation_details" TEXT,
    "transportation_details" TEXT,
    "meal_details" TEXT,
    "important_information" TEXT,
    "cancellation_policy" TEXT,
    "youtube_url" TEXT,
    "seo_title" VARCHAR(70),
    "seo_description" VARCHAR(180),
    "currency_code" VARCHAR(3),
    "status" "publication_status" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMPTZ(3),
    "gallery_id" UUID,
    "is_featured" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tour_packages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "package_destinations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "package_id" UUID NOT NULL,
    "destination_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "package_destinations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "package_itinerary_days" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "package_id" UUID NOT NULL,
    "day_number" INTEGER NOT NULL,
    "title" VARCHAR(180) NOT NULL,
    "description" TEXT NOT NULL,
    "destination_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "package_itinerary_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "package_terms" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "package_id" UUID NOT NULL,
    "kind" "package_term_kind" NOT NULL,
    "position" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "package_terms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hotels" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "destination_id" UUID NOT NULL,
    "slug" VARCHAR(160) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "category" "hotel_category" NOT NULL,
    "description" TEXT,
    "address" TEXT,
    "star_rating" SMALLINT,
    "check_in_time" TIME(0),
    "check_out_time" TIME(0),
    "google_maps_url" TEXT,
    "cancellation_policy" TEXT,
    "youtube_url" TEXT,
    "seo_title" VARCHAR(70),
    "seo_description" VARCHAR(180),
    "meal_plans" "hotel_meal_plan"[] DEFAULT ARRAY[]::"hotel_meal_plan"[],
    "status" "publication_status" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMPTZ(3),
    "gallery_id" UUID,
    "is_featured" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hotels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hotel_room_categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hotel_id" UUID NOT NULL,
    "slug" VARCHAR(160) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "description" TEXT,
    "max_guests" SMALLINT NOT NULL,
    "nightly_price" DECIMAL(14,2),
    "currency_code" VARCHAR(3),
    "status" "publication_status" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMPTZ(3),
    "gallery_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hotel_room_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "amenities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "amenities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hotel_amenities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hotel_id" UUID NOT NULL,
    "amenity_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hotel_amenities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" "vehicle_category" NOT NULL,
    "slug" VARCHAR(160) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" TEXT,
    "status" "publication_status" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cars" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "vehicle_category_id" UUID NOT NULL,
    "slug" VARCHAR(160) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "description" TEXT,
    "seats" SMALLINT NOT NULL,
    "manufacturer" VARCHAR(120) NOT NULL,
    "model" VARCHAR(120) NOT NULL,
    "luggage_capacity" SMALLINT NOT NULL,
    "has_ac" BOOLEAN NOT NULL,
    "transmission" "car_transmission" NOT NULL,
    "driver_included" BOOLEAN NOT NULL,
    "starting_price" DECIMAL(14,2),
    "pricing_type" "car_pricing_type" NOT NULL DEFAULT 'ON_REQUEST',
    "included_charges" TEXT,
    "excluded_charges" TEXT,
    "terms_and_conditions" TEXT,
    "youtube_url" TEXT,
    "seo_title" VARCHAR(70),
    "seo_description" VARCHAR(180),
    "currency_code" VARCHAR(3),
    "status" "publication_status" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMPTZ(3),
    "gallery_id" UUID,
    "is_featured" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cars_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "full_name" VARCHAR(180),
    "email" VARCHAR(254),
    "phone" VARCHAR(32),
    "archived_at" TIMESTAMPTZ(3),
    "anonymized_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inquiries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" "inquiry_kind" NOT NULL,
    "status" "inquiry_status" NOT NULL DEFAULT 'NEW',
    "source" "booking_source" NOT NULL,
    "customer_id" UUID,
    "contact_name" VARCHAR(180),
    "contact_email" VARCHAR(254),
    "contact_phone" VARCHAR(32),
    "anonymized_at" TIMESTAMPTZ(3),
    "subject" VARCHAR(200),
    "message" TEXT,
    "internal_admin_notes" TEXT,
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inquiries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custom_trip_inquiry_details" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "inquiry_id" UUID NOT NULL,
    "preferred_destination_id" UUID,
    "destination_notes" TEXT,
    "accommodation_preference" TEXT,
    "transportation_preference" TEXT,
    "preferred_start_date" DATE,
    "preferred_end_date" DATE,
    "adult_count" SMALLINT,
    "child_count" SMALLINT NOT NULL DEFAULT 0,
    "budget_min" DECIMAL(14,2),
    "budget_max" DECIMAL(14,2),
    "currency_code" VARCHAR(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "custom_trip_inquiry_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bookings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference" VARCHAR(24) NOT NULL,
    "type" "booking_type" NOT NULL,
    "status" "booking_status" NOT NULL DEFAULT 'PENDING',
    "source" "booking_source" NOT NULL,
    "customer_id" UUID,
    "created_by_admin_id" UUID,
    "origin_inquiry_id" UUID,
    "contact_name" VARCHAR(180),
    "contact_email" VARCHAR(254),
    "contact_phone" VARCHAR(32),
    "anonymized_at" TIMESTAMPTZ(3),
    "request_notes" TEXT,
    "internal_admin_notes" TEXT,
    "estimated_amount" DECIMAL(14,2),
    "agreed_amount" DECIMAL(14,2),
    "currency_code" VARCHAR(3),
    "confirmed_at" TIMESTAMPTZ(3),
    "confirmed_by_id" UUID,
    "confirmed_details" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "package_booking_details" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "package_id" UUID NOT NULL,
    "departure_date" DATE NOT NULL,
    "adult_count" SMALLINT NOT NULL,
    "child_count" SMALLINT NOT NULL DEFAULT 0,
    "catalogue_snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "package_booking_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hotel_booking_details" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "hotel_id" UUID NOT NULL,
    "room_category_id" UUID,
    "check_in_date" DATE NOT NULL,
    "check_out_date" DATE NOT NULL,
    "room_count" SMALLINT NOT NULL,
    "adult_count" SMALLINT NOT NULL,
    "child_count" SMALLINT NOT NULL DEFAULT 0,
    "catalogue_snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hotel_booking_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "car_booking_details" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "car_id" UUID NOT NULL,
    "trip_type" "car_trip_type" NOT NULL,
    "pickup_at" TIMESTAMPTZ(3) NOT NULL,
    "return_at" TIMESTAMPTZ(3),
    "travel_timezone" VARCHAR(64) NOT NULL,
    "pickup_location" TEXT,
    "dropoff_location" TEXT,
    "passenger_count" SMALLINT NOT NULL,
    "catalogue_snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "car_booking_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_status_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "from_status" "booking_status",
    "to_status" "booking_status" NOT NULL,
    "changed_by_admin_id" UUID,
    "reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_admin_id" UUID,
    "action" VARCHAR(80) NOT NULL,
    "entity_type" VARCHAR(80) NOT NULL,
    "entity_id" UUID NOT NULL,
    "request_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admin_accounts_email_key" ON "admin_accounts"("email");

-- CreateIndex
CREATE UNIQUE INDEX "admin_sessions_refresh_token_hash_key" ON "admin_sessions"("refresh_token_hash");

-- CreateIndex
CREATE INDEX "admin_sessions_admin_id_revoked_at_idx" ON "admin_sessions"("admin_id", "revoked_at");

-- CreateIndex
CREATE INDEX "admin_sessions_expires_at_idx" ON "admin_sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_imagekit_file_id_key" ON "media_assets"("imagekit_file_id");

-- CreateIndex
CREATE INDEX "gallery_items_media_asset_id_idx" ON "gallery_items"("media_asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "gallery_items_gallery_id_position_key" ON "gallery_items"("gallery_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "gallery_items_gallery_id_media_asset_id_key" ON "gallery_items"("gallery_id", "media_asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "agency_settings_singleton_key" ON "agency_settings"("singleton");

-- CreateIndex
CREATE INDEX "agency_settings_logo_media_id_idx" ON "agency_settings"("logo_media_id");

-- CreateIndex
CREATE INDEX "agency_settings_updated_by_admin_id_idx" ON "agency_settings"("updated_by_admin_id");

-- CreateIndex
CREATE UNIQUE INDEX "destinations_slug_key" ON "destinations"("slug");

-- CreateIndex
CREATE INDEX "destinations_gallery_id_idx" ON "destinations"("gallery_id");

-- CreateIndex
CREATE INDEX "destinations_status_country_code_name_idx" ON "destinations"("status", "country_code", "name");

-- CreateIndex
CREATE UNIQUE INDEX "tour_packages_slug_key" ON "tour_packages"("slug");

-- CreateIndex
CREATE INDEX "tour_packages_gallery_id_idx" ON "tour_packages"("gallery_id");

-- CreateIndex
CREATE INDEX "tour_packages_status_is_featured_published_at_idx" ON "tour_packages"("status", "is_featured", "published_at" DESC);

-- CreateIndex
CREATE INDEX "package_destinations_destination_id_package_id_idx" ON "package_destinations"("destination_id", "package_id");

-- CreateIndex
CREATE UNIQUE INDEX "package_destinations_package_id_destination_id_key" ON "package_destinations"("package_id", "destination_id");

-- CreateIndex
CREATE UNIQUE INDEX "package_destinations_package_id_position_key" ON "package_destinations"("package_id", "position");

-- CreateIndex
CREATE INDEX "package_itinerary_days_destination_id_idx" ON "package_itinerary_days"("destination_id");

-- CreateIndex
CREATE UNIQUE INDEX "package_itinerary_days_package_id_day_number_key" ON "package_itinerary_days"("package_id", "day_number");

-- CreateIndex
CREATE UNIQUE INDEX "package_terms_package_id_kind_position_key" ON "package_terms"("package_id", "kind", "position");

-- CreateIndex
CREATE UNIQUE INDEX "hotels_slug_key" ON "hotels"("slug");

-- CreateIndex
CREATE INDEX "hotels_gallery_id_idx" ON "hotels"("gallery_id");

-- CreateIndex
CREATE INDEX "hotels_status_is_featured_published_at_idx" ON "hotels"("status", "is_featured", "published_at" DESC);

-- CreateIndex
CREATE INDEX "hotels_destination_id_status_idx" ON "hotels"("destination_id", "status");

-- CreateIndex
CREATE INDEX "hotel_room_categories_gallery_id_idx" ON "hotel_room_categories"("gallery_id");

-- CreateIndex
CREATE INDEX "hotel_room_categories_hotel_id_status_idx" ON "hotel_room_categories"("hotel_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "hotel_room_categories_hotel_id_slug_key" ON "hotel_room_categories"("hotel_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "hotel_room_categories_hotel_id_id_key" ON "hotel_room_categories"("hotel_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "amenities_code_key" ON "amenities"("code");

-- CreateIndex
CREATE INDEX "hotel_amenities_amenity_id_hotel_id_idx" ON "hotel_amenities"("amenity_id", "hotel_id");

-- CreateIndex
CREATE UNIQUE INDEX "hotel_amenities_hotel_id_amenity_id_key" ON "hotel_amenities"("hotel_id", "amenity_id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_categories_code_key" ON "vehicle_categories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_categories_slug_key" ON "vehicle_categories"("slug");

-- CreateIndex
CREATE INDEX "vehicle_categories_status_name_idx" ON "vehicle_categories"("status", "name");

-- CreateIndex
CREATE UNIQUE INDEX "cars_slug_key" ON "cars"("slug");

-- CreateIndex
CREATE INDEX "cars_gallery_id_idx" ON "cars"("gallery_id");

-- CreateIndex
CREATE INDEX "cars_status_is_featured_published_at_idx" ON "cars"("status", "is_featured", "published_at" DESC);

-- CreateIndex
CREATE INDEX "cars_vehicle_category_id_status_idx" ON "cars"("vehicle_category_id", "status");

-- CreateIndex
CREATE INDEX "customers_email_idx" ON "customers"("email");

-- CreateIndex
CREATE INDEX "customers_phone_idx" ON "customers"("phone");

-- CreateIndex
CREATE INDEX "inquiries_status_created_at_idx" ON "inquiries"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "inquiries_status_closed_at_idx" ON "inquiries"("status", "closed_at");

-- CreateIndex
CREATE INDEX "inquiries_customer_id_created_at_idx" ON "inquiries"("customer_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "custom_trip_inquiry_details_inquiry_id_key" ON "custom_trip_inquiry_details"("inquiry_id");

-- CreateIndex
CREATE INDEX "custom_trip_inquiry_details_preferred_destination_id_idx" ON "custom_trip_inquiry_details"("preferred_destination_id");

-- CreateIndex
CREATE UNIQUE INDEX "bookings_reference_key" ON "bookings"("reference");

-- CreateIndex
CREATE INDEX "bookings_status_created_at_idx" ON "bookings"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "bookings_type_created_at_idx" ON "bookings"("type", "created_at" DESC);

-- CreateIndex
CREATE INDEX "bookings_customer_id_created_at_idx" ON "bookings"("customer_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "bookings_created_by_admin_id_idx" ON "bookings"("created_by_admin_id");

-- CreateIndex
CREATE INDEX "bookings_confirmed_by_id_idx" ON "bookings"("confirmed_by_id");

-- CreateIndex
CREATE INDEX "bookings_origin_inquiry_id_idx" ON "bookings"("origin_inquiry_id");

-- CreateIndex
CREATE UNIQUE INDEX "package_booking_details_booking_id_key" ON "package_booking_details"("booking_id");

-- CreateIndex
CREATE INDEX "package_booking_details_package_id_departure_date_idx" ON "package_booking_details"("package_id", "departure_date");

-- CreateIndex
CREATE UNIQUE INDEX "hotel_booking_details_booking_id_key" ON "hotel_booking_details"("booking_id");

-- CreateIndex
CREATE INDEX "hotel_booking_details_hotel_id_check_in_date_idx" ON "hotel_booking_details"("hotel_id", "check_in_date");

-- CreateIndex
CREATE INDEX "hotel_booking_details_hotel_id_room_category_id_idx" ON "hotel_booking_details"("hotel_id", "room_category_id");

-- CreateIndex
CREATE UNIQUE INDEX "car_booking_details_booking_id_key" ON "car_booking_details"("booking_id");

-- CreateIndex
CREATE INDEX "car_booking_details_car_id_pickup_at_idx" ON "car_booking_details"("car_id", "pickup_at");

-- CreateIndex
CREATE INDEX "booking_status_history_changed_by_admin_id_idx" ON "booking_status_history"("changed_by_admin_id");

-- CreateIndex
CREATE INDEX "booking_status_history_to_status_created_at_idx" ON "booking_status_history"("to_status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "booking_status_history_booking_id_sequence_key" ON "booking_status_history"("booking_id", "sequence");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_created_at_idx" ON "audit_logs"("entity_type", "entity_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_actor_admin_id_created_at_idx" ON "audit_logs"("actor_admin_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_request_id_idx" ON "audit_logs"("request_id");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- AddForeignKey
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admin_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gallery_items" ADD CONSTRAINT "gallery_items_gallery_id_fkey" FOREIGN KEY ("gallery_id") REFERENCES "galleries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gallery_items" ADD CONSTRAINT "gallery_items_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agency_settings" ADD CONSTRAINT "agency_settings_logo_media_id_fkey" FOREIGN KEY ("logo_media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agency_settings" ADD CONSTRAINT "agency_settings_updated_by_admin_id_fkey" FOREIGN KEY ("updated_by_admin_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "destinations" ADD CONSTRAINT "destinations_gallery_id_fkey" FOREIGN KEY ("gallery_id") REFERENCES "galleries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_packages" ADD CONSTRAINT "tour_packages_gallery_id_fkey" FOREIGN KEY ("gallery_id") REFERENCES "galleries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_destinations" ADD CONSTRAINT "package_destinations_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "tour_packages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_destinations" ADD CONSTRAINT "package_destinations_destination_id_fkey" FOREIGN KEY ("destination_id") REFERENCES "destinations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_itinerary_days" ADD CONSTRAINT "package_itinerary_days_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "tour_packages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_itinerary_days" ADD CONSTRAINT "package_itinerary_days_destination_id_fkey" FOREIGN KEY ("destination_id") REFERENCES "destinations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_terms" ADD CONSTRAINT "package_terms_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "tour_packages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hotels" ADD CONSTRAINT "hotels_destination_id_fkey" FOREIGN KEY ("destination_id") REFERENCES "destinations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hotels" ADD CONSTRAINT "hotels_gallery_id_fkey" FOREIGN KEY ("gallery_id") REFERENCES "galleries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hotel_room_categories" ADD CONSTRAINT "hotel_room_categories_hotel_id_fkey" FOREIGN KEY ("hotel_id") REFERENCES "hotels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hotel_room_categories" ADD CONSTRAINT "hotel_room_categories_gallery_id_fkey" FOREIGN KEY ("gallery_id") REFERENCES "galleries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hotel_amenities" ADD CONSTRAINT "hotel_amenities_hotel_id_fkey" FOREIGN KEY ("hotel_id") REFERENCES "hotels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hotel_amenities" ADD CONSTRAINT "hotel_amenities_amenity_id_fkey" FOREIGN KEY ("amenity_id") REFERENCES "amenities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cars" ADD CONSTRAINT "cars_vehicle_category_id_fkey" FOREIGN KEY ("vehicle_category_id") REFERENCES "vehicle_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cars" ADD CONSTRAINT "cars_gallery_id_fkey" FOREIGN KEY ("gallery_id") REFERENCES "galleries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custom_trip_inquiry_details" ADD CONSTRAINT "custom_trip_inquiry_details_inquiry_id_fkey" FOREIGN KEY ("inquiry_id") REFERENCES "inquiries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custom_trip_inquiry_details" ADD CONSTRAINT "custom_trip_inquiry_details_preferred_destination_id_fkey" FOREIGN KEY ("preferred_destination_id") REFERENCES "destinations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_created_by_admin_id_fkey" FOREIGN KEY ("created_by_admin_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_origin_inquiry_id_fkey" FOREIGN KEY ("origin_inquiry_id") REFERENCES "inquiries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_confirmed_by_id_fkey" FOREIGN KEY ("confirmed_by_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_booking_details" ADD CONSTRAINT "package_booking_details_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_booking_details" ADD CONSTRAINT "package_booking_details_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "tour_packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hotel_booking_details" ADD CONSTRAINT "hotel_booking_details_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hotel_booking_details" ADD CONSTRAINT "hotel_booking_details_hotel_id_fkey" FOREIGN KEY ("hotel_id") REFERENCES "hotels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hotel_booking_details" ADD CONSTRAINT "hotel_booking_details_hotel_id_room_category_id_fkey" FOREIGN KEY ("hotel_id", "room_category_id") REFERENCES "hotel_room_categories"("hotel_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "car_booking_details" ADD CONSTRAINT "car_booking_details_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "car_booking_details" ADD CONSTRAINT "car_booking_details_car_id_fkey" FOREIGN KEY ("car_id") REFERENCES "cars"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_status_history" ADD CONSTRAINT "booking_status_history_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_status_history" ADD CONSTRAINT "booking_status_history_changed_by_admin_id_fkey" FOREIGN KEY ("changed_by_admin_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_admin_id_fkey" FOREIGN KEY ("actor_admin_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- PostgreSQL constraints and triggers that Prisma relations cannot express.

ALTER TABLE "destinations"
  ADD CONSTRAINT "destinations_slug_check" CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  ADD CONSTRAINT "destinations_publication_check" CHECK (status <> 'PUBLISHED' OR published_at IS NOT NULL);

ALTER TABLE "tour_packages"
  ADD CONSTRAINT "tour_packages_slug_check" CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  ADD CONSTRAINT "tour_packages_publication_check" CHECK (status <> 'PUBLISHED' OR published_at IS NOT NULL);

ALTER TABLE "hotels"
  ADD CONSTRAINT "hotels_slug_check" CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  ADD CONSTRAINT "hotels_publication_check" CHECK (status <> 'PUBLISHED' OR published_at IS NOT NULL);

ALTER TABLE "hotel_room_categories"
  ADD CONSTRAINT "hotel_room_categories_slug_check" CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  ADD CONSTRAINT "hotel_room_categories_publication_check" CHECK (status <> 'PUBLISHED' OR published_at IS NOT NULL);

ALTER TABLE "vehicle_categories"
  ADD CONSTRAINT "vehicle_categories_slug_check" CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  ADD CONSTRAINT "vehicle_categories_publication_check" CHECK (status <> 'PUBLISHED' OR published_at IS NOT NULL);

ALTER TABLE "cars"
  ADD CONSTRAINT "cars_slug_check" CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  ADD CONSTRAINT "cars_publication_check" CHECK (status <> 'PUBLISHED' OR published_at IS NOT NULL);

CREATE FUNCTION guard_public_slug() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.published_at IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Archive catalogue records after publication' USING ERRCODE = '23514';
    END IF;
    IF NEW.slug <> OLD.slug OR NEW.published_at IS DISTINCT FROM OLD.published_at
      OR (TG_TABLE_NAME = 'hotel_room_categories'
        AND (to_jsonb(NEW)->'hotel_id') IS DISTINCT FROM (to_jsonb(OLD)->'hotel_id')) THEN
      RAISE EXCEPTION 'Published slug, parent and first publication timestamp are immutable' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER destinations_public_slug BEFORE UPDATE OR DELETE ON destinations
  FOR EACH ROW EXECUTE FUNCTION guard_public_slug();
CREATE TRIGGER tour_packages_public_slug BEFORE UPDATE OR DELETE ON tour_packages
  FOR EACH ROW EXECUTE FUNCTION guard_public_slug();
CREATE TRIGGER hotels_public_slug BEFORE UPDATE OR DELETE ON hotels
  FOR EACH ROW EXECUTE FUNCTION guard_public_slug();
CREATE TRIGGER hotel_room_categories_public_slug BEFORE UPDATE OR DELETE ON hotel_room_categories
  FOR EACH ROW EXECUTE FUNCTION guard_public_slug();
CREATE TRIGGER vehicle_categories_public_slug BEFORE UPDATE OR DELETE ON vehicle_categories
  FOR EACH ROW EXECUTE FUNCTION guard_public_slug();
CREATE TRIGGER cars_public_slug BEFORE UPDATE OR DELETE ON cars
  FOR EACH ROW EXECUTE FUNCTION guard_public_slug();

ALTER TABLE admin_accounts ADD CONSTRAINT admin_accounts_email_check
  CHECK (email <> '' AND email = lower(btrim(email)));

ALTER TABLE admin_sessions ADD CONSTRAINT admin_sessions_lifetime_check
  CHECK (octet_length(refresh_token_hash) = 32 AND expires_at > created_at
    AND (revoked_at IS NULL OR revoked_at >= created_at)
    AND (last_used_at IS NULL OR last_used_at >= created_at));

ALTER TABLE media_assets ADD CONSTRAINT media_assets_dimensions_check
  CHECK ((width IS NULL OR width > 0) AND (height IS NULL OR height > 0));

ALTER TABLE gallery_items ADD CONSTRAINT gallery_items_position_check CHECK (position >= 0);

ALTER TABLE agency_settings ADD CONSTRAINT agency_settings_values_check
  CHECK (singleton AND inquiry_retention_months > 0 AND rejected_booking_retention_months > 0
    AND (primary_color IS NULL OR primary_color ~ '^#[0-9A-Fa-f]{6}$')
    AND (secondary_color IS NULL OR secondary_color ~ '^#[0-9A-Fa-f]{6}$')
    AND default_currency ~ '^[A-Z]{3}$' AND btrim(default_timezone) <> '');

ALTER TABLE destinations ADD CONSTRAINT destinations_country_code_check CHECK (country_code ~ '^[A-Z]{2}$');

ALTER TABLE tour_packages ADD CONSTRAINT tour_packages_price_check CHECK ((starting_price IS NULL AND currency_code IS NULL)
    OR (starting_price BETWEEN 0 AND 999999999999.99 AND starting_price IS NOT NULL AND currency_code IS NOT NULL AND currency_code ~ '^[A-Z]{3}$')),
  ADD CONSTRAINT tour_packages_discount_check CHECK (discounted_price IS NULL OR
    (starting_price IS NOT NULL AND discounted_price BETWEEN 0 AND 999999999999.99
      AND discounted_price <= starting_price)),
  ADD CONSTRAINT tour_packages_duration_travellers_check CHECK (
    duration_nights >= 0 AND (min_travellers IS NULL OR min_travellers > 0)
    AND (max_travellers IS NULL OR max_travellers > 0)
    AND (min_travellers IS NULL OR max_travellers IS NULL OR min_travellers <= max_travellers)
  );
ALTER TABLE package_destinations ADD CONSTRAINT package_destinations_position_check CHECK (position >= 0);
ALTER TABLE package_itinerary_days ADD CONSTRAINT package_itinerary_days_number_check CHECK (day_number > 0);
ALTER TABLE package_terms ADD CONSTRAINT package_terms_position_check CHECK (position >= 0);
CREATE FUNCTION valid_hotel_meal_plans(plans hotel_meal_plan[]) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT cardinality(plans) = count(DISTINCT plan) FROM unnest(plans) AS meals(plan);
$$;

ALTER TABLE hotels
  ADD CONSTRAINT hotels_star_rating_check CHECK (star_rating BETWEEN 1 AND 5),
  ADD CONSTRAINT hotels_meal_plans_check CHECK (meal_plans IS NOT NULL AND valid_hotel_meal_plans(meal_plans)),
  ADD CONSTRAINT hotels_local_times_check CHECK (
    (check_in_time IS NULL OR check_in_time < TIME '24:00')
    AND (check_out_time IS NULL OR check_out_time < TIME '24:00')
  );

ALTER TABLE hotel_room_categories
  ADD CONSTRAINT hotel_room_categories_capacity_check CHECK (max_guests > 0),
  ADD CONSTRAINT hotel_room_categories_price_check CHECK ((nightly_price IS NULL AND currency_code IS NULL)
    OR (nightly_price BETWEEN 0 AND 999999999999.99 AND nightly_price IS NOT NULL AND currency_code IS NOT NULL AND currency_code ~ '^[A-Z]{3}$'));

ALTER TABLE cars
  ADD CONSTRAINT cars_capacity_check CHECK (seats > 0 AND luggage_capacity >= 0),
  ADD CONSTRAINT cars_identity_check CHECK (btrim(manufacturer) <> '' AND btrim(model) <> ''),
  ADD CONSTRAINT cars_price_check CHECK (
    (starting_price IS NULL AND currency_code IS NULL AND (pricing_type = 'ON_REQUEST' OR status <> 'PUBLISHED'))
    OR (pricing_type <> 'ON_REQUEST' AND starting_price IS NOT NULL
      AND starting_price BETWEEN 0 AND 999999999999.99
      AND currency_code IS NOT NULL AND currency_code ~ '^[A-Z]{3}$')
  );

CREATE FUNCTION valid_contact_channels(email text, phone text, require_phone boolean) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT (email IS NULL OR (email = lower(email) AND email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'))
    AND (phone IS NULL OR phone ~ '^\+[1-9][0-9]{7,14}$')
    AND (phone IS NOT NULL OR (NOT require_phone AND email IS NOT NULL));
$$;

CREATE FUNCTION guard_contact_anonymization() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.anonymized_at IS NOT NULL THEN
      RAISE EXCEPTION 'Create identifying records before anonymizing them' USING ERRCODE = '23514';
    END IF;
  ELSIF OLD.anonymized_at IS NOT NULL AND NEW.anonymized_at IS DISTINCT FROM OLD.anonymized_at THEN
    RAISE EXCEPTION 'Anonymization cannot be undone' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER customers_anonymization BEFORE INSERT OR UPDATE OF anonymized_at ON customers
  FOR EACH ROW EXECUTE FUNCTION guard_contact_anonymization();
CREATE TRIGGER inquiries_anonymization BEFORE INSERT OR UPDATE OF anonymized_at ON inquiries
  FOR EACH ROW EXECUTE FUNCTION guard_contact_anonymization();

ALTER TABLE customers ADD CONSTRAINT customers_identity_check CHECK (
  (anonymized_at IS NULL AND COALESCE(full_name ~ '[^[:space:]]', false) AND valid_contact_channels(email, phone, false))
  OR (anonymized_at IS NOT NULL AND full_name IS NULL AND email IS NULL AND phone IS NULL)
);

ALTER TABLE inquiries
  ADD CONSTRAINT inquiries_closed_check CHECK ((status = 'CLOSED') = (closed_at IS NOT NULL)),
  ADD CONSTRAINT inquiries_contact_check CHECK (
    (anonymized_at IS NULL AND COALESCE(contact_name ~ '[^[:space:]]', false)
      AND valid_contact_channels(contact_email, contact_phone, false)
      AND NULLIF(btrim(message), '') IS NOT NULL)
    OR (anonymized_at IS NOT NULL AND contact_name IS NULL AND contact_email IS NULL
      AND contact_phone IS NULL AND subject IS NULL AND message IS NULL AND internal_admin_notes IS NULL)
  );

ALTER TABLE custom_trip_inquiry_details ADD CONSTRAINT custom_trip_request_check CHECK (
  (preferred_start_date IS NULL OR preferred_end_date IS NULL OR preferred_end_date >= preferred_start_date)
  AND (adult_count IS NULL OR adult_count > 0) AND child_count >= 0
  AND (budget_min IS NULL OR budget_min BETWEEN 0 AND 999999999999.99)
  AND (budget_max IS NULL OR budget_max BETWEEN 0 AND 999999999999.99)
  AND (budget_min IS NULL OR budget_max IS NULL OR budget_max >= budget_min)
  AND ((budget_min IS NULL AND budget_max IS NULL AND currency_code IS NULL)
    OR ((budget_min IS NOT NULL OR budget_max IS NOT NULL) AND currency_code IS NOT NULL AND currency_code ~ '^[A-Z]{3}$'))
);

ALTER TABLE bookings
  ADD CONSTRAINT bookings_reference_check CHECK (reference ~ '^[A-Z0-9-]{8,24}$'),
  ADD CONSTRAINT bookings_source_check CHECK (source <> 'ADMIN' OR created_by_admin_id IS NOT NULL),
  ADD CONSTRAINT bookings_contact_check CHECK (
    (anonymized_at IS NULL AND COALESCE(contact_name ~ '[^[:space:]]', false)
      AND valid_contact_channels(contact_email, contact_phone, source = 'WEBSITE'))
    OR (anonymized_at IS NOT NULL AND contact_name IS NULL AND contact_email IS NULL
      AND contact_phone IS NULL AND request_notes IS NULL AND internal_admin_notes IS NULL)
  ),
  ADD CONSTRAINT bookings_amount_check CHECK (
    (estimated_amount IS NULL OR estimated_amount BETWEEN 0 AND 999999999999.99)
    AND (agreed_amount IS NULL OR agreed_amount BETWEEN 0 AND 999999999999.99)
    AND ((estimated_amount IS NULL AND agreed_amount IS NULL AND currency_code IS NULL)
      OR ((estimated_amount IS NOT NULL OR agreed_amount IS NOT NULL) AND currency_code IS NOT NULL AND currency_code ~ '^[A-Z]{3}$'))
    AND (confirmed_at IS NULL OR agreed_amount IS NOT NULL)
  ),
  ADD CONSTRAINT bookings_confirmation_metadata_check CHECK (
    (confirmed_at IS NULL AND confirmed_by_id IS NULL AND status NOT IN ('CONFIRMED', 'COMPLETED'))
    OR (confirmed_at IS NOT NULL AND confirmed_by_id IS NOT NULL AND confirmed_details IS NOT NULL
      AND status IN ('CONFIRMED', 'COMPLETED', 'CANCELLED'))
  );

CREATE FUNCTION valid_catalogue_snapshot(snapshot jsonb, allowed_bases text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT
AS $$
  SELECT COALESCE(
    jsonb_typeof(snapshot) = 'object'
    AND snapshot->'version' = '1'::jsonb
    AND jsonb_typeof(snapshot->'name') = 'string' AND btrim(snapshot->>'name') <> ''
    AND jsonb_typeof(snapshot->'slug') = 'string'
    AND snapshot->>'slug' ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    AND (
      snapshot->'cataloguePrice' = 'null'::jsonb OR (
        jsonb_typeof(snapshot->'cataloguePrice') = 'object'
        AND jsonb_typeof(snapshot->'cataloguePrice'->'amount') = 'string'
        AND snapshot->'cataloguePrice'->>'amount' ~ '^[0-9]{1,12}(\.[0-9]{1,2})?$'
        AND snapshot->'cataloguePrice'->>'currencyCode' ~ '^[A-Z]{3}$'
        AND snapshot->'cataloguePrice'->>'basis' = ANY (allowed_bases)
      )
    )
    AND (NOT (snapshot ? 'catalogueDiscountedPrice') OR (
      jsonb_typeof(snapshot->'catalogueDiscountedPrice') = 'string'
      AND snapshot->>'catalogueDiscountedPrice' ~ '^[0-9]{1,12}(\.[0-9]{1,2})?$'
      AND snapshot->'cataloguePrice'->>'basis' IN ('PER_PERSON', 'PER_GROUP')
      AND CASE WHEN snapshot->>'catalogueDiscountedPrice' ~ '^[0-9]{1,12}(\.[0-9]{1,2})?$'
        AND snapshot->'cataloguePrice'->>'amount' ~ '^[0-9]{1,12}(\.[0-9]{1,2})?$'
        THEN (snapshot->>'catalogueDiscountedPrice')::numeric <= (snapshot->'cataloguePrice'->>'amount')::numeric
        ELSE false END
    )),
    false
  );
$$;

CREATE FUNCTION valid_car_schedule(kind car_trip_type, pickup timestamptz, return_time timestamptz)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT pickup IS NOT NULL AND (return_time IS NULL OR return_time > pickup)
    AND CASE kind
      WHEN 'ONE_WAY' THEN return_time IS NULL
      WHEN 'ROUND_TRIP' THEN return_time IS NOT NULL
      WHEN 'MULTI_DAY' THEN return_time IS NOT NULL
      WHEN 'LOCAL_SIGHTSEEING' THEN true
      ELSE false
    END;
$$;

ALTER TABLE package_booking_details ADD CONSTRAINT package_booking_request_check
  CHECK (adult_count > 0 AND child_count >= 0 AND valid_catalogue_snapshot(catalogue_snapshot, ARRAY['PER_PERSON', 'PER_GROUP']));

ALTER TABLE hotel_booking_details ADD CONSTRAINT hotel_booking_request_check
  CHECK (check_out_date > check_in_date AND room_count > 0 AND adult_count > 0
    AND child_count >= 0 AND valid_catalogue_snapshot(catalogue_snapshot, ARRAY['PER_NIGHT']));

ALTER TABLE car_booking_details ADD CONSTRAINT car_booking_request_check
  CHECK (valid_car_schedule(trip_type, pickup_at, return_at) AND passenger_count > 0
    AND btrim(travel_timezone) <> ''
    AND valid_catalogue_snapshot(catalogue_snapshot, ARRAY['PER_DAY', 'PER_KILOMETRE', 'FIXED_TRIP']));

ALTER TABLE booking_status_history ADD CONSTRAINT booking_status_history_event_check
  CHECK ((sequence = 1 AND from_status IS NULL AND to_status = 'PENDING')
    OR (sequence > 1 AND from_status IS NOT NULL AND from_status <> to_status)),
  ADD CONSTRAINT booking_status_history_reason_check
    CHECK (to_status NOT IN ('REJECTED', 'CANCELLED') OR (reason IS NOT NULL AND reason ~ '[^[:space:]]'));

ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_action_check
  CHECK (action IN ('CREATE', 'UPDATE', 'PUBLISH', 'ARCHIVE', 'STATUS_CHANGE',
    'ANONYMIZE', 'REVOKE_SESSION', 'DISABLE', 'ENABLE', 'DELETE')
    AND entity_type IN ('ADMIN_ACCOUNT', 'ADMIN_SESSION', 'AGENCY_SETTINGS',
      'MEDIA_ASSET', 'GALLERY', 'DESTINATION', 'TOUR_PACKAGE', 'HOTEL', 'CAR',
      'VEHICLE_CATEGORY', 'ROOM_CATEGORY', 'AMENITY', 'CUSTOMER', 'INQUIRY', 'BOOKING'));

CREATE FUNCTION reject_historical_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Historical records in % are append-only', TG_TABLE_NAME
    USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER package_booking_details_immutable
  BEFORE UPDATE OR DELETE ON package_booking_details FOR EACH ROW EXECUTE FUNCTION reject_historical_mutation();
CREATE TRIGGER hotel_booking_details_immutable
  BEFORE UPDATE OR DELETE ON hotel_booking_details FOR EACH ROW EXECUTE FUNCTION reject_historical_mutation();
CREATE FUNCTION guard_booking_history_redaction() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.reason = '[redacted]' AND OLD.reason IS NOT NULL
    AND (to_jsonb(NEW) - 'reason') = (to_jsonb(OLD) - 'reason') THEN
    PERFORM 1 FROM bookings WHERE id = OLD.booking_id AND anonymized_at IS NOT NULL FOR UPDATE;
    IF FOUND THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'Booking history is immutable except for reason redaction' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER booking_status_history_immutable
  BEFORE UPDATE OR DELETE ON booking_status_history FOR EACH ROW EXECUTE FUNCTION guard_booking_history_redaction();
CREATE TRIGGER audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION reject_historical_mutation();

CREATE FUNCTION ensure_booking_detail_type() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target bookings%ROWTYPE;
BEGIN
  SELECT * INTO STRICT target FROM bookings WHERE id = NEW.booking_id FOR UPDATE;
  IF target.type::text <> TG_ARGV[0] THEN
    RAISE EXCEPTION 'Booking detail does not match booking type' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER package_booking_details_type
  BEFORE INSERT ON package_booking_details FOR EACH ROW EXECUTE FUNCTION ensure_booking_detail_type('PACKAGE');
CREATE TRIGGER hotel_booking_details_type
  BEFORE INSERT ON hotel_booking_details FOR EACH ROW EXECUTE FUNCTION ensure_booking_detail_type('HOTEL');
CREATE TRIGGER car_booking_details_type
  BEFORE INSERT ON car_booking_details FOR EACH ROW EXECUTE FUNCTION ensure_booking_detail_type('CAR');

CREATE FUNCTION ensure_booking_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  capacity integer;
  minimum integer;
BEGIN
  IF TG_TABLE_NAME = 'package_booking_details' THEN
    SELECT min_travellers, max_travellers INTO STRICT minimum, capacity
      FROM tour_packages WHERE id = NEW.package_id FOR SHARE;
    IF NEW.adult_count + NEW.child_count < minimum OR NEW.adult_count + NEW.child_count > capacity THEN
      RAISE EXCEPTION 'Party is outside the selected package traveller range' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'hotel_booking_details' THEN
    IF NEW.room_category_id IS NOT NULL THEN
      SELECT max_guests INTO STRICT capacity FROM hotel_room_categories
        WHERE hotel_id = NEW.hotel_id AND id = NEW.room_category_id FOR SHARE;
      IF NEW.adult_count + NEW.child_count > capacity * NEW.room_count THEN
        RAISE EXCEPTION 'Party exceeds selected room capacity' USING ERRCODE = '23514';
      END IF;
    END IF;
  ELSE
    SELECT seats INTO STRICT capacity FROM cars WHERE id = NEW.car_id FOR SHARE;
    IF NEW.passenger_count > capacity THEN
      RAISE EXCEPTION 'Party exceeds selected car capacity' USING ERRCODE = '23514';
    END IF;
    IF NOT COALESCE(NEW.pickup_location ~ '[^[:space:]]' AND NEW.dropoff_location ~ '[^[:space:]]', false) THEN
      RAISE EXCEPTION 'Car booking requires pickup and drop-off locations' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER package_booking_details_capacity
  BEFORE INSERT ON package_booking_details FOR EACH ROW EXECUTE FUNCTION ensure_booking_capacity();
CREATE TRIGGER hotel_booking_details_capacity
  BEFORE INSERT ON hotel_booking_details FOR EACH ROW EXECUTE FUNCTION ensure_booking_capacity();
CREATE TRIGGER car_booking_details_capacity
  BEFORE INSERT ON car_booking_details FOR EACH ROW EXECUTE FUNCTION ensure_booking_capacity();

-- Car location strings can contain customer addresses. Only their erasure is permitted.
CREATE FUNCTION guard_car_booking_redaction() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    PERFORM 1 FROM bookings WHERE id = OLD.booking_id AND anonymized_at IS NOT NULL FOR UPDATE;
    IF FOUND AND NEW.pickup_location IS NULL AND NEW.dropoff_location IS NULL
      AND (to_jsonb(NEW) - 'pickup_location' - 'dropoff_location')
        = (to_jsonb(OLD) - 'pickup_location' - 'dropoff_location') THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'Car booking details may only be redacted' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER car_booking_details_immutable BEFORE UPDATE OR DELETE ON car_booking_details
  FOR EACH ROW EXECUTE FUNCTION guard_car_booking_redaction();

CREATE FUNCTION ensure_booking_details_complete() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target bookings%ROWTYPE;
  valid_details boolean;
BEGIN
  SELECT * INTO STRICT target FROM bookings WHERE id = NEW.id;
  CASE target.type
    WHEN 'PACKAGE' THEN
      SELECT EXISTS (SELECT 1 FROM package_booking_details WHERE booking_id = target.id) INTO valid_details;
    WHEN 'HOTEL' THEN
      SELECT EXISTS (SELECT 1 FROM hotel_booking_details WHERE booking_id = target.id) INTO valid_details;
    WHEN 'CAR' THEN
      SELECT EXISTS (
        SELECT 1 FROM car_booking_details WHERE booking_id = target.id AND (
          (target.anonymized_at IS NULL AND pickup_location IS NOT NULL AND dropoff_location IS NOT NULL)
          OR (target.anonymized_at IS NOT NULL AND pickup_location IS NULL AND dropoff_location IS NULL)
        )
      ) INTO valid_details;
  END CASE;
  IF NOT valid_details THEN
    RAISE EXCEPTION 'Booking requires its matching detail row and consistent redaction'
      USING ERRCODE = '23514';
  END IF;
  IF target.anonymized_at IS NOT NULL AND EXISTS (
    SELECT 1 FROM booking_status_history
    WHERE booking_id = target.id AND reason IS NOT NULL AND reason <> '[redacted]'
  ) THEN
    RAISE EXCEPTION 'Anonymization requires redaction of booking history reasons'
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER bookings_details_complete
  AFTER INSERT OR UPDATE OF anonymized_at ON bookings DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ensure_booking_details_complete();

CREATE FUNCTION allowed_booking_transition(previous booking_status, next_status booking_status)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT EXISTS (
    SELECT 1 FROM (VALUES
      -- BEGIN BOOKING TRANSITIONS
      ('PENDING', 'CONTACTED'),
      ('PENDING', 'CONFIRMED'),
      ('PENDING', 'REJECTED'),
      ('PENDING', 'CANCELLED'),
      ('CONTACTED', 'CONFIRMED'),
      ('CONTACTED', 'REJECTED'),
      ('CONTACTED', 'CANCELLED'),
      ('CONFIRMED', 'COMPLETED'),
      ('CONFIRMED', 'CANCELLED')
      -- END BOOKING TRANSITIONS
    ) AS edge(from_status, to_status)
    WHERE edge.from_status = previous::text AND edge.to_status = next_status::text
  );
$$;

CREATE FUNCTION valid_snapshot_count(snapshot jsonb, field text, minimum integer) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT COALESCE(
    jsonb_typeof(snapshot->field) = 'number' AND
    CASE WHEN snapshot->>field ~ '^[0-9]{1,5}$'
      THEN (snapshot->>field)::integer BETWEEN minimum AND 32767 ELSE false END,
    false
  );
$$;

CREATE FUNCTION valid_confirmed_details(snapshot jsonb, expected booking_type, redacted boolean)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE
  pickup timestamptz;
  return_time timestamptz;
BEGIN
  IF jsonb_typeof(snapshot) <> 'object' OR snapshot->'version' IS DISTINCT FROM '1'::jsonb
    OR snapshot->>'type' IS DISTINCT FROM expected::text THEN
    RETURN false;
  END IF;

  CASE expected
    WHEN 'PACKAGE' THEN
      RETURN COALESCE(
        snapshot - ARRAY['version', 'type', 'packageId', 'departureDate', 'adultCount', 'childCount'] = '{}'::jsonb
        AND jsonb_typeof(snapshot->'packageId') = 'string' AND (snapshot->>'packageId')::uuid IS NOT NULL
        AND (snapshot->>'departureDate') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        AND (snapshot->>'departureDate')::date IS NOT NULL
        AND valid_snapshot_count(snapshot, 'adultCount', 1) AND valid_snapshot_count(snapshot, 'childCount', 0),
        false
      );
    WHEN 'HOTEL' THEN
      RETURN COALESCE(
        snapshot - ARRAY['version', 'type', 'hotelId', 'roomCategoryId', 'roomCategoryName',
          'checkInDate', 'checkOutDate', 'roomCount', 'adultCount', 'childCount'] = '{}'::jsonb
        AND jsonb_typeof(snapshot->'hotelId') = 'string' AND (snapshot->>'hotelId')::uuid IS NOT NULL
        AND (NOT snapshot ? 'roomCategoryId' OR (
          jsonb_typeof(snapshot->'roomCategoryId') = 'string' AND (snapshot->>'roomCategoryId')::uuid IS NOT NULL
        ))
        AND (NOT snapshot ? 'roomCategoryName' OR (
          jsonb_typeof(snapshot->'roomCategoryName') = 'string' AND length(snapshot->>'roomCategoryName') BETWEEN 1 AND 180
        ))
        AND (snapshot->>'checkInDate') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        AND (snapshot->>'checkOutDate') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        AND (snapshot->>'checkOutDate')::date > (snapshot->>'checkInDate')::date
        AND valid_snapshot_count(snapshot, 'roomCount', 1) AND valid_snapshot_count(snapshot, 'adultCount', 1)
        AND valid_snapshot_count(snapshot, 'childCount', 0),
        false
      );
    WHEN 'CAR' THEN
      IF NOT COALESCE(
        (snapshot->>'pickupAt') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?Z$'
        AND (snapshot->>'returnAt' IS NULL OR
          snapshot->>'returnAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?Z$'),
        false
      ) THEN
        RETURN false;
      END IF;
      pickup := (snapshot->>'pickupAt')::timestamptz;
      return_time := (snapshot->>'returnAt')::timestamptz;
      RETURN COALESCE(
        snapshot - ARRAY['version', 'type', 'carId', 'tripType', 'pickupAt', 'returnAt',
          'travelTimezone', 'pickupLocation', 'dropoffLocation', 'passengerCount'] = '{}'::jsonb
        AND jsonb_typeof(snapshot->'carId') = 'string' AND (snapshot->>'carId')::uuid IS NOT NULL
        AND valid_car_schedule((snapshot->>'tripType')::car_trip_type, pickup, return_time)
        AND jsonb_typeof(snapshot->'travelTimezone') = 'string' AND length(snapshot->>'travelTimezone') BETWEEN 1 AND 64
        AND valid_snapshot_count(snapshot, 'passengerCount', 1)
        AND CASE WHEN redacted THEN snapshot->'pickupLocation' = 'null'::jsonb AND snapshot->'dropoffLocation' = 'null'::jsonb
          ELSE jsonb_typeof(snapshot->'pickupLocation') = 'string' AND snapshot->>'pickupLocation' ~ '[^[:space:]]'
           AND jsonb_typeof(snapshot->'dropoffLocation') = 'string' AND snapshot->>'dropoffLocation' ~ '[^[:space:]]'
          END,
        false
      );
  END CASE;
EXCEPTION WHEN data_exception THEN
  RETURN false;
END;
$$;

CREATE FUNCTION check_booking_confirmation(target bookings, verify_capacity boolean) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  snapshot jsonb := target.confirmed_details;
  requested_id uuid;
  requested_room_id uuid;
  confirmed_room_id uuid;
  capacity integer;
  minimum integer;
  party_count integer;
BEGIN
  IF NOT COALESCE(valid_confirmed_details(snapshot, target.type, target.anonymized_at IS NOT NULL), false) THEN
    RAISE EXCEPTION 'Confirmation requires a valid versioned snapshot for its service type' USING ERRCODE = '23514';
  END IF;

  CASE target.type
    WHEN 'PACKAGE' THEN
      SELECT package_id INTO STRICT requested_id FROM package_booking_details WHERE booking_id = target.id;
      IF (snapshot->>'packageId')::uuid <> requested_id THEN
        RAISE EXCEPTION 'Confirmation must keep the requested package' USING ERRCODE = '23514';
      END IF;
      IF verify_capacity THEN
        SELECT min_travellers, max_travellers INTO STRICT minimum, capacity
          FROM tour_packages WHERE id = requested_id FOR SHARE;
        party_count := (snapshot->>'adultCount')::integer + (snapshot->>'childCount')::integer;
        IF party_count < minimum OR party_count > capacity THEN
          RAISE EXCEPTION 'Confirmed party is outside the package traveller range' USING ERRCODE = '23514';
        END IF;
      END IF;
    WHEN 'HOTEL' THEN
      SELECT hotel_id, room_category_id INTO STRICT requested_id, requested_room_id
        FROM hotel_booking_details WHERE booking_id = target.id;
      IF (snapshot->>'hotelId')::uuid <> requested_id THEN
        RAISE EXCEPTION 'Confirmation must keep the requested hotel' USING ERRCODE = '23514';
      END IF;
      confirmed_room_id := (snapshot->>'roomCategoryId')::uuid;
      IF requested_room_id IS NOT NULL AND confirmed_room_id IS NULL THEN
        RAISE EXCEPTION 'Confirmation requires a final room category when one was requested' USING ERRCODE = '23514';
      END IF;
      IF verify_capacity AND confirmed_room_id IS NOT NULL THEN
        SELECT max_guests INTO capacity FROM hotel_room_categories
          WHERE hotel_id = requested_id AND id = confirmed_room_id FOR SHARE;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'Confirmed room category must belong to the requested hotel' USING ERRCODE = '23514';
        END IF;
        party_count := (snapshot->>'adultCount')::integer + (snapshot->>'childCount')::integer;
        IF party_count > capacity * (snapshot->>'roomCount')::integer THEN
          RAISE EXCEPTION 'Confirmed party exceeds final room capacity' USING ERRCODE = '23514';
        END IF;
      END IF;
    WHEN 'CAR' THEN
      SELECT car_id INTO STRICT requested_id FROM car_booking_details WHERE booking_id = target.id;
      IF (snapshot->>'carId')::uuid <> requested_id THEN
        RAISE EXCEPTION 'Confirmation must keep the requested car listing' USING ERRCODE = '23514';
      END IF;
      IF verify_capacity THEN
        SELECT seats INTO STRICT capacity FROM cars WHERE id = requested_id FOR SHARE;
        IF (snapshot->>'passengerCount')::integer > capacity THEN
          RAISE EXCEPTION 'Confirmed party exceeds selected car capacity' USING ERRCODE = '23514';
        END IF;
      END IF;
  END CASE;
END;
$$;

CREATE FUNCTION ensure_confirmation_committed() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target bookings%ROWTYPE;
BEGIN
  SELECT * INTO STRICT target FROM bookings WHERE id = NEW.id;
  IF target.confirmed_at IS NOT NULL THEN
    PERFORM check_booking_confirmation(target, false);
  ELSIF target.confirmed_details IS NOT NULL THEN
    RAISE EXCEPTION 'Confirmation details must be committed with a confirmation event' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER bookings_confirmation_complete
  AFTER INSERT OR UPDATE OF confirmed_details, confirmed_at, anonymized_at ON bookings
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ensure_confirmation_committed();

CREATE FUNCTION guard_booking_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  event booking_status_history%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'PENDING' OR NEW.anonymized_at IS NOT NULL OR NEW.confirmed_at IS NOT NULL THEN
      RAISE EXCEPTION 'New bookings must begin in PENDING without redaction' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF NEW.id <> OLD.id OR NEW.type <> OLD.type OR NEW.reference <> OLD.reference
      OR NEW.created_at <> OLD.created_at OR NEW.source <> OLD.source
      OR NEW.created_by_admin_id IS DISTINCT FROM OLD.created_by_admin_id
      OR (OLD.anonymized_at IS NOT NULL AND NEW.anonymized_at IS DISTINCT FROM OLD.anonymized_at) THEN
      RAISE EXCEPTION 'Booking identity and completed redaction are immutable' USING ERRCODE = '23514';
    END IF;
    IF NEW.anonymized_at IS NULL AND
      (NEW.contact_name, NEW.contact_email, NEW.contact_phone, NEW.request_notes) IS DISTINCT FROM
      (OLD.contact_name, OLD.contact_email, OLD.contact_phone, OLD.request_notes) THEN
      RAISE EXCEPTION 'Original booking contact and request notes may only be redacted' USING ERRCODE = '23514';
    END IF;

    IF OLD.confirmed_at IS NOT NULL THEN
      IF (NEW.agreed_amount, NEW.currency_code) IS DISTINCT FROM (OLD.agreed_amount, OLD.currency_code) THEN
        RAISE EXCEPTION 'Confirmed amount and currency are immutable' USING ERRCODE = '23514';
      END IF;
      IF NEW.confirmed_details IS DISTINCT FROM OLD.confirmed_details AND NOT (
        OLD.type = 'CAR' AND OLD.anonymized_at IS NULL AND NEW.anonymized_at IS NOT NULL
        AND NEW.confirmed_details IS NOT DISTINCT FROM
          jsonb_set(jsonb_set(OLD.confirmed_details, '{pickupLocation}', 'null'), '{dropoffLocation}', 'null')
      ) THEN
        RAISE EXCEPTION 'Confirmed details may only be redacted' USING ERRCODE = '23514';
      END IF;
    END IF;

    IF NEW.status <> OLD.status THEN
      SELECT * INTO event FROM booking_status_history
        WHERE booking_id = OLD.id ORDER BY sequence DESC LIMIT 1;
      IF event.from_status IS DISTINCT FROM OLD.status OR event.to_status IS DISTINCT FROM NEW.status THEN
        RAISE EXCEPTION 'Change status by appending a booking status event' USING ERRCODE = '23514';
      END IF;
      IF NEW.status = 'CONFIRMED' THEN
        NEW.confirmed_at := event.created_at;
        NEW.confirmed_by_id := event.changed_by_admin_id;
      END IF;
    END IF;
    IF NEW.status <> 'CONFIRMED' OR OLD.status = 'CONFIRMED' THEN
      IF (NEW.confirmed_at, NEW.confirmed_by_id) IS DISTINCT FROM (OLD.confirmed_at, OLD.confirmed_by_id) THEN
        RAISE EXCEPTION 'Confirmation metadata belongs to the confirmation event' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER bookings_guard BEFORE INSERT OR UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION guard_booking_write();

CREATE FUNCTION initialize_booking_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO booking_status_history (booking_id, sequence, to_status, changed_by_admin_id)
    VALUES (NEW.id, 1, 'PENDING', NEW.created_by_admin_id);
  RETURN NULL;
END;
$$;

CREATE TRIGGER bookings_initial_history AFTER INSERT ON bookings
  FOR EACH ROW EXECUTE FUNCTION initialize_booking_history();

CREATE FUNCTION validate_booking_status_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target bookings%ROWTYPE;
  previous_sequence integer;
BEGIN
  SELECT * INTO STRICT target FROM bookings WHERE id = NEW.booking_id FOR UPDATE;
  IF target.anonymized_at IS NOT NULL AND NEW.reason IS NOT NULL AND NEW.reason <> '[redacted]' THEN
    RAISE EXCEPTION 'Anonymized bookings cannot store a new history reason' USING ERRCODE = '23514';
  END IF;
  SELECT max(sequence) INTO previous_sequence FROM booking_status_history WHERE booking_id = NEW.booking_id;
  IF previous_sequence IS NULL THEN
    IF NEW.sequence <> 1 OR NEW.from_status IS NOT NULL OR target.status <> 'PENDING'
      OR NEW.to_status <> 'PENDING' THEN
      RAISE EXCEPTION 'Invalid initial booking event' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.sequence <> previous_sequence + 1
    OR NEW.from_status IS DISTINCT FROM target.status
    OR NOT allowed_booking_transition(target.status, NEW.to_status)
    OR (NEW.to_status = 'CONFIRMED' AND (NEW.changed_by_admin_id IS NULL OR target.anonymized_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'Invalid booking status transition or sequence' USING ERRCODE = '23514';
  END IF;
  IF NEW.to_status = 'CONFIRMED' THEN
    PERFORM check_booking_confirmation(target, true);
  END IF;
  NEW.created_at := statement_timestamp();
  RETURN NEW;
END;
$$;

CREATE TRIGGER booking_status_history_validate BEFORE INSERT ON booking_status_history
  FOR EACH ROW EXECUTE FUNCTION validate_booking_status_event();

CREATE FUNCTION apply_booking_status_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE bookings SET status = NEW.to_status, updated_at = statement_timestamp()
    WHERE id = NEW.booking_id;
  RETURN NULL;
END;
$$;

CREATE TRIGGER booking_status_history_apply AFTER INSERT ON booking_status_history
  FOR EACH ROW WHEN (NEW.sequence > 1) EXECUTE FUNCTION apply_booking_status_event();

CREATE FUNCTION lock_custom_trip_parent() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  parent_kind inquiry_kind;
  parent_anonymized_at timestamptz;
  parent_id uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.inquiry_id <> OLD.inquiry_id THEN
    RAISE EXCEPTION 'Custom trip detail cannot change inquiry' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN parent_id := OLD.inquiry_id; ELSE parent_id := NEW.inquiry_id; END IF;
  SELECT kind, anonymized_at INTO parent_kind, parent_anonymized_at FROM inquiries WHERE id = parent_id FOR UPDATE;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF parent_kind IS DISTINCT FROM 'CUSTOM_TRIP'::inquiry_kind THEN
    RAISE EXCEPTION 'Custom trip detail requires a custom trip inquiry' USING ERRCODE = '23514';
  END IF;
  IF parent_anonymized_at IS NOT NULL AND (
    NEW.destination_notes IS NOT NULL OR NEW.accommodation_preference IS NOT NULL OR NEW.transportation_preference IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Anonymized custom trips cannot retain identifying preferences or notes' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER custom_trip_details_parent_lock BEFORE INSERT OR UPDATE OR DELETE ON custom_trip_inquiry_details
  FOR EACH ROW EXECUTE FUNCTION lock_custom_trip_parent();

CREATE FUNCTION ensure_inquiry_details_complete() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target_id uuid;
  target_kind inquiry_kind;
  target_anonymized_at timestamptz;
  details_exist boolean;
BEGIN
  IF TG_TABLE_NAME = 'inquiries' THEN
    target_id := NEW.id;
  ELSE
    target_id := OLD.inquiry_id;
  END IF;
  SELECT kind, anonymized_at INTO target_kind, target_anonymized_at FROM inquiries WHERE id = target_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT EXISTS (SELECT 1 FROM custom_trip_inquiry_details WHERE inquiry_id = target_id) INTO details_exist;
  IF (target_kind = 'CUSTOM_TRIP') <> details_exist THEN
    RAISE EXCEPTION 'Custom trip details do not match inquiry kind' USING ERRCODE = '23514';
  END IF;
  IF target_anonymized_at IS NOT NULL AND EXISTS (
    SELECT 1 FROM custom_trip_inquiry_details WHERE inquiry_id = target_id
      AND (destination_notes IS NOT NULL OR accommodation_preference IS NOT NULL OR transportation_preference IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'Anonymized custom trips cannot retain identifying preferences or notes' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER inquiries_details_complete AFTER INSERT OR UPDATE OF kind, anonymized_at ON inquiries
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ensure_inquiry_details_complete();
CREATE CONSTRAINT TRIGGER custom_trip_details_complete AFTER DELETE ON custom_trip_inquiry_details
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ensure_inquiry_details_complete();

COMMIT;
