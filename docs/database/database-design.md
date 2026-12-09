# TukTuk database design

**Status** Business requirements approved. Prisma schema and initial migration pending deployment approval.

## Existing project

The API workspace uses PostgreSQL with Prisma CLI, Client, and adapter-pg 7.10.1 and pg 8.23.1. The Prisma schema declares a PostgreSQL datasource and client generator, and maps the entities below to the database. The CLI configuration prefers `DIRECT_URL` and falls back to `DATABASE_URL`. The shared workspace exports `BRAND_CONFIG`, the requested API-facing enums and types, and the booking transition map. A contract test compares the shared enum values to generated Prisma enums and compares transition edges to those in the migration. The installed Angular core and TypeScript versions are 21.2.27 and 5.9.3, respectively.

## Database conventions

- Use plural snake_case tables, snake_case columns, PascalCase Prisma models, and explicit Prisma mappings where names differ. Initial application defaults are INR and Asia/Kolkata.
- Every table has an `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`, including join tables. UUIDs stay stable across imports and external integrations.
- Every table has `created_at timestamptz(3) DEFAULT now()`. Mutable tables also have `updated_at timestamptz(3) DEFAULT now()`, maintained on updates by the write path. Historical tables are identified below and only have `created_at`. The retention workflow permits controlled redaction of car booking locations and status-history reasons.
- Instants use `timestamptz(3)` and are serialized as UTC ISO 8601. Set database sessions to UTC for consistent display. Package departures, lodging stays, and trip windows use `date` and are exchanged as `YYYY-MM-DD`. Car pickups and returns use `timestamptz(3)` with a separate IANA timezone for local scheduling and display.
- Fields are required unless marked `?`. `FK` means a database foreign key. Each listed unique constraint also supplies its backing index. Extra indexes are listed with the tables. Leading columns of compound indexes cover the corresponding single-column access paths.
- Money uses `numeric(14,2)` and a separate `varchar(3)` ISO 4217 currency code. Validate supported codes and serialize decimal amounts as strings. Initial scope assumes supported currencies have at most two fractional digits. Prices and booking amounts may be zero.
- Public slugs are unique per catalogue resource, lowercase, hyphen-separated, and reserved across all statuses. Public queries filter for `PUBLISHED`. Validate publication readiness before changing status, including required display fields and publishable destinations/categories used for public navigation.

## Enums

- `admin_role` — `OWNER`, `MANAGER`, `AGENT`.
- `publication_status` — `DRAFT`, `PUBLISHED`, `ARCHIVED`.
- `package_term_kind` — `INCLUSION`, `EXCLUSION`.
- `booking_type` — `PACKAGE`, `HOTEL`, `CAR`.
- `booking_status` — `PENDING`, `CONTACTED`, `CONFIRMED`, `REJECTED`, `CANCELLED`, `COMPLETED`.
- `booking_source` — `WEBSITE`, `WHATSAPP`, `PHONE`, `WALK_IN`, `ADMIN`.
- `inquiry_kind` — `GENERAL`, `CUSTOM_TRIP`.
- `inquiry_status` — `NEW`, `CONTACTED`, `CLOSED`.
- `package_category` — `ADVENTURE`, `CULTURAL`, `FAMILY`, `HONEYMOON`, `LEISURE`, `OTHER`.
- `pricing_type` — `PER_PERSON`, `PER_GROUP`.
- `vehicle_category` — `HATCHBACK`, `SEDAN`, `SUV`, `VAN`, `MINIBUS`, `BUS`, `OTHER`.
- `hotel_category` — `HOTEL`, `RESORT`, `HOMESTAY`, `GUEST_HOUSE`, `HOSTEL`, `HOUSEBOAT`, `COTTAGE`, `OTHER`.
- `hotel_meal_plan` — `ROOM_ONLY`, `BREAKFAST`, `HALF_BOARD`, `FULL_BOARD`, `ALL_INCLUSIVE`.
- `car_pricing_type` — `PER_DAY`, `PER_KILOMETRE`, `FIXED_TRIP`, `ON_REQUEST`.
- `car_transmission` — `MANUAL`, `AUTOMATIC`.
- `car_trip_type` — `ONE_WAY`, `ROUND_TRIP`, `LOCAL_SIGHTSEEING`, `MULTI_DAY`.

## Models, fields and indexes

The 26 models below use the common ID and timestamp columns described above. Foreign keys list their delete action. All use ON UPDATE CASCADE. Primary-key indexes are implicit. PostgreSQL stores the hotel meal-plan array with a custom non-null and uniqueness check.

### `AdminAccount` / `admin_accounts`

- Fields — `email VARCHAR(254)`, `display_name VARCHAR(120)`, `password_hash TEXT`, `role admin_role`, `disabled_at TIMESTAMPTZ(3)?`.
- Unique — `(email)`.

### `AdminSession` / `admin_sessions`

- Fields — `admin_id UUID`, `refresh_token_hash BYTEA`, `expires_at TIMESTAMPTZ(3)`, `revoked_at TIMESTAMPTZ(3)?`, `last_used_at TIMESTAMPTZ(3)?`.
- Foreign keys — `(admin_id)` → `admin_accounts(id)` (CASCADE).
- Unique — `(refresh_token_hash)`.
- Indexes — `(admin_id, revoked_at)`, `(expires_at)`.

### `MediaAsset` / `media_assets`

- Fields — `imagekit_file_id VARCHAR(255)`, `url TEXT`, `mime_type VARCHAR(100)`, `width INTEGER?`, `height INTEGER?`, `default_alt_text TEXT?`.
- Unique — `(imagekit_file_id)`.

### `Gallery` / `galleries`

- Fields — `name VARCHAR(150)`.

### `GalleryItem` / `gallery_items`

- Fields — `gallery_id UUID`, `media_asset_id UUID`, `position INTEGER`, `alt_text_override TEXT?`.
- Foreign keys — `(gallery_id)` → `galleries(id)` (CASCADE), `(media_asset_id)` → `media_assets(id)` (RESTRICT).
- Unique — `(gallery_id, position)`, `(gallery_id, media_asset_id)`.
- Indexes — `(media_asset_id)`.

### `AgencySettings` / `agency_settings`

- Fields — `singleton BOOLEAN DEFAULT true`, `name VARCHAR(120)?`, `full_name VARCHAR(200)?`, `tagline VARCHAR(250)?`, `logo_media_id UUID?`, `logo_url TEXT?`, `favicon_url TEXT?`, `primary_color VARCHAR(7)?`, `secondary_color VARCHAR(7)?`, `email VARCHAR(254)?`, `phone VARCHAR(32)?`, `whatsapp VARCHAR(32)?`, `address TEXT?`, `website_url TEXT?`, `facebook_url TEXT?`, `instagram_url TEXT?`, `youtube_url TEXT?`, `default_currency VARCHAR(3) DEFAULT 'INR'`, `default_timezone VARCHAR(64) DEFAULT 'Asia/Kolkata'`, `inquiry_retention_months SMALLINT DEFAULT 12`, `rejected_booking_retention_months SMALLINT DEFAULT 12`, `updated_by_admin_id UUID?`.
- Foreign keys — `(logo_media_id)` → `media_assets(id)` (RESTRICT), `(updated_by_admin_id)` → `admin_accounts(id)` (RESTRICT).
- Unique — `(singleton)`.
- Indexes — `(logo_media_id)`, `(updated_by_admin_id)`.

### `Destination` / `destinations`

- Fields — `slug VARCHAR(160)`, `name VARCHAR(180)`, `country_code VARCHAR(2)`, `region VARCHAR(120)?`, `description TEXT?`, `status publication_status DEFAULT 'DRAFT'`, `published_at TIMESTAMPTZ(3)?`, `gallery_id UUID?`.
- Foreign keys — `(gallery_id)` → `galleries(id)` (RESTRICT).
- Unique — `(slug)`.
- Indexes — `(gallery_id)`, `(status, country_code, name)`.

### `TourPackage` / `tour_packages`

- Fields — `slug VARCHAR(160)`, `name VARCHAR(180)`, `category package_category`, `pricing_type pricing_type`, `summary TEXT?`, `description TEXT?`, `starting_price DECIMAL(14,2)?`, `discounted_price DECIMAL(14,2)?`, `duration_nights SMALLINT`, `min_travellers SMALLINT?`, `max_travellers SMALLINT?`, `accommodation_details TEXT?`, `transportation_details TEXT?`, `meal_details TEXT?`, `important_information TEXT?`, `cancellation_policy TEXT?`, `youtube_url TEXT?`, `seo_title VARCHAR(70)?`, `seo_description VARCHAR(180)?`, `currency_code VARCHAR(3)?`, `status publication_status DEFAULT 'DRAFT'`, `published_at TIMESTAMPTZ(3)?`, `gallery_id UUID?`, `is_featured BOOLEAN DEFAULT false`.
- Foreign keys — `(gallery_id)` → `galleries(id)` (RESTRICT).
- Unique — `(slug)`.
- Indexes — `(gallery_id)`, `(status, is_featured, published_at DESC)`.

### `PackageDestination` / `package_destinations`

- Fields — `package_id UUID`, `destination_id UUID`, `position INTEGER`.
- Foreign keys — `(package_id)` → `tour_packages(id)` (CASCADE), `(destination_id)` → `destinations(id)` (RESTRICT).
- Unique — `(package_id, destination_id)`, `(package_id, position)`.
- Indexes — `(destination_id, package_id)`.

### `PackageItineraryDay` / `package_itinerary_days`

- Fields — `package_id UUID`, `day_number INTEGER`, `title VARCHAR(180)`, `description TEXT`, `destination_id UUID?`.
- Foreign keys — `(package_id)` → `tour_packages(id)` (CASCADE), `(destination_id)` → `destinations(id)` (RESTRICT).
- Unique — `(package_id, day_number)`.
- Indexes — `(destination_id)`.

### `PackageTerm` / `package_terms`

- Fields — `package_id UUID`, `kind package_term_kind`, `position INTEGER`, `description TEXT`.
- Foreign keys — `(package_id)` → `tour_packages(id)` (CASCADE).
- Unique — `(package_id, kind, position)`.

### `Hotel` / `hotels`

- Fields — `destination_id UUID`, `slug VARCHAR(160)`, `name VARCHAR(180)`, `category hotel_category`, `description TEXT?`, `address TEXT?`, `star_rating SMALLINT?`, `check_in_time TIME(0)?`, `check_out_time TIME(0)?`, `google_maps_url TEXT?`, `cancellation_policy TEXT?`, `youtube_url TEXT?`, `seo_title VARCHAR(70)?`, `seo_description VARCHAR(180)?`, `meal_plans hotel_meal_plan[] DEFAULT ARRAY[]::hotel_meal_plan[]`, `status publication_status DEFAULT 'DRAFT'`, `published_at TIMESTAMPTZ(3)?`, `gallery_id UUID?`, `is_featured BOOLEAN DEFAULT false`.
- Foreign keys — `(destination_id)` → `destinations(id)` (RESTRICT), `(gallery_id)` → `galleries(id)` (RESTRICT).
- Unique — `(slug)`.
- Indexes — `(gallery_id)`, `(status, is_featured, published_at DESC)`, `(destination_id, status)`.

### `HotelRoomCategory` / `hotel_room_categories`

- Fields — `hotel_id UUID`, `slug VARCHAR(160)`, `name VARCHAR(180)`, `description TEXT?`, `max_guests SMALLINT`, `nightly_price DECIMAL(14,2)?`, `currency_code VARCHAR(3)?`, `status publication_status DEFAULT 'DRAFT'`, `published_at TIMESTAMPTZ(3)?`, `gallery_id UUID?`.
- Foreign keys — `(hotel_id)` → `hotels(id)` (RESTRICT), `(gallery_id)` → `galleries(id)` (RESTRICT).
- Unique — `(hotel_id, slug)`, `(hotel_id, id)`.
- Indexes — `(gallery_id)`, `(hotel_id, status)`.

### `Amenity` / `amenities`

- Fields — `code VARCHAR(80)`, `name VARCHAR(120)`.
- Unique — `(code)`.

### `HotelAmenity` / `hotel_amenities`

- Fields — `hotel_id UUID`, `amenity_id UUID`.
- Foreign keys — `(hotel_id)` → `hotels(id)` (CASCADE), `(amenity_id)` → `amenities(id)` (RESTRICT).
- Unique — `(hotel_id, amenity_id)`.
- Indexes — `(amenity_id, hotel_id)`.

### `VehicleCategoryRecord` / `vehicle_categories`

- Fields — `code vehicle_category`, `slug VARCHAR(160)`, `name VARCHAR(120)`, `description TEXT?`, `status publication_status DEFAULT 'DRAFT'`, `published_at TIMESTAMPTZ(3)?`.
- Unique — `(code)`, `(slug)`.
- Indexes — `(status, name)`.

### `Car` / `cars`

- Fields — `vehicle_category_id UUID`, `slug VARCHAR(160)`, `name VARCHAR(180)`, `description TEXT?`, `seats SMALLINT`, `manufacturer VARCHAR(120)`, `model VARCHAR(120)`, `luggage_capacity SMALLINT`, `has_ac BOOLEAN`, `transmission car_transmission`, `driver_included BOOLEAN`, `starting_price DECIMAL(14,2)?`, `pricing_type car_pricing_type DEFAULT 'ON_REQUEST'`, `included_charges TEXT?`, `excluded_charges TEXT?`, `terms_and_conditions TEXT?`, `youtube_url TEXT?`, `seo_title VARCHAR(70)?`, `seo_description VARCHAR(180)?`, `currency_code VARCHAR(3)?`, `status publication_status DEFAULT 'DRAFT'`, `published_at TIMESTAMPTZ(3)?`, `gallery_id UUID?`, `is_featured BOOLEAN DEFAULT false`.
- Foreign keys — `(vehicle_category_id)` → `vehicle_categories(id)` (RESTRICT), `(gallery_id)` → `galleries(id)` (RESTRICT).
- Unique — `(slug)`.
- Indexes — `(gallery_id)`, `(status, is_featured, published_at DESC)`, `(vehicle_category_id, status)`.

### `Customer` / `customers`

- Fields — `full_name VARCHAR(180)?`, `email VARCHAR(254)?`, `phone VARCHAR(32)?`, `archived_at TIMESTAMPTZ(3)?`, `anonymized_at TIMESTAMPTZ(3)?`.
- Indexes — `(email)`, `(phone)`.

### `Inquiry` / `inquiries`

- Fields — `kind inquiry_kind`, `status inquiry_status DEFAULT 'NEW'`, `source booking_source`, `customer_id UUID?`, `contact_name VARCHAR(180)?`, `contact_email VARCHAR(254)?`, `contact_phone VARCHAR(32)?`, `anonymized_at TIMESTAMPTZ(3)?`, `subject VARCHAR(200)?`, `message TEXT?`, `internal_admin_notes TEXT?`, `closed_at TIMESTAMPTZ(3)?`.
- Foreign keys — `(customer_id)` → `customers(id)` (SET NULL).
- Indexes — `(status, created_at DESC)`, `(status, closed_at)`, `(customer_id, created_at DESC)`.

### `CustomTripInquiryDetails` / `custom_trip_inquiry_details`

- Fields — `inquiry_id UUID`, `preferred_destination_id UUID?`, `destination_notes TEXT?`, `accommodation_preference TEXT?`, `transportation_preference TEXT?`, `preferred_start_date DATE?`, `preferred_end_date DATE?`, `adult_count SMALLINT?`, `child_count SMALLINT DEFAULT 0`, `budget_min DECIMAL(14,2)?`, `budget_max DECIMAL(14,2)?`, `currency_code VARCHAR(3)?`.
- Foreign keys — `(inquiry_id)` → `inquiries(id)` (CASCADE), `(preferred_destination_id)` → `destinations(id)` (RESTRICT).
- Unique — `(inquiry_id)`.
- Indexes — `(preferred_destination_id)`.

### `Booking` / `bookings`

- Fields — `reference VARCHAR(24)`, `type booking_type`, `status booking_status DEFAULT 'PENDING'`, `source booking_source`, `customer_id UUID?`, `created_by_admin_id UUID?`, `origin_inquiry_id UUID?`, `contact_name VARCHAR(180)?`, `contact_email VARCHAR(254)?`, `contact_phone VARCHAR(32)?`, `anonymized_at TIMESTAMPTZ(3)?`, `request_notes TEXT?`, `internal_admin_notes TEXT?`, `estimated_amount DECIMAL(14,2)?`, `agreed_amount DECIMAL(14,2)?`, `currency_code VARCHAR(3)?`, `confirmed_at TIMESTAMPTZ(3)?`, `confirmed_by_id UUID?`, `confirmed_details JSONB?`.
- Foreign keys — `(customer_id)` → `customers(id)` (SET NULL), `(created_by_admin_id)` → `admin_accounts(id)` (RESTRICT), `(origin_inquiry_id)` → `inquiries(id)` (SET NULL), `(confirmed_by_id)` → `admin_accounts(id)` (RESTRICT).
- Unique — `(reference)`.
- Indexes — `(status, created_at DESC)`, `(type, created_at DESC)`, `(customer_id, created_at DESC)`, `(created_by_admin_id)`, `(confirmed_by_id)`, `(origin_inquiry_id)`.

### `PackageBookingDetails` / `package_booking_details`

- Fields — `booking_id UUID`, `package_id UUID`, `departure_date DATE`, `adult_count SMALLINT`, `child_count SMALLINT DEFAULT 0`, `catalogue_snapshot JSONB`.
- Foreign keys — `(booking_id)` → `bookings(id)` (RESTRICT), `(package_id)` → `tour_packages(id)` (RESTRICT).
- Unique — `(booking_id)`.
- Indexes — `(package_id, departure_date)`.
- Historical row with only the common creation timestamp.

### `HotelBookingDetails` / `hotel_booking_details`

- Fields — `booking_id UUID`, `hotel_id UUID`, `room_category_id UUID?`, `check_in_date DATE`, `check_out_date DATE`, `room_count SMALLINT`, `adult_count SMALLINT`, `child_count SMALLINT DEFAULT 0`, `catalogue_snapshot JSONB`.
- Foreign keys — `(booking_id)` → `bookings(id)` (RESTRICT), `(hotel_id)` → `hotels(id)` (RESTRICT), `(hotel_id, room_category_id)` → `hotel_room_categories(hotel_id, id)` (RESTRICT).
- Unique — `(booking_id)`.
- Indexes — `(hotel_id, check_in_date)`, `(hotel_id, room_category_id)`.
- Historical row with only the common creation timestamp.

### `CarBookingDetails` / `car_booking_details`

- Fields — `booking_id UUID`, `car_id UUID`, `trip_type car_trip_type`, `pickup_at TIMESTAMPTZ(3)`, `return_at TIMESTAMPTZ(3)?`, `travel_timezone VARCHAR(64)`, `pickup_location TEXT?`, `dropoff_location TEXT?`, `passenger_count SMALLINT`, `catalogue_snapshot JSONB`.
- Foreign keys — `(booking_id)` → `bookings(id)` (RESTRICT), `(car_id)` → `cars(id)` (RESTRICT).
- Unique — `(booking_id)`.
- Indexes — `(car_id, pickup_at)`.
- Historical row with only the common creation timestamp.

### `BookingStatusHistory` / `booking_status_history`

- Fields — `booking_id UUID`, `sequence INTEGER`, `from_status booking_status?`, `to_status booking_status`, `changed_by_admin_id UUID?`, `reason VARCHAR(500)?`.
- Foreign keys — `(booking_id)` → `bookings(id)` (RESTRICT), `(changed_by_admin_id)` → `admin_accounts(id)` (RESTRICT).
- Unique — `(booking_id, sequence)`.
- Indexes — `(changed_by_admin_id)`, `(to_status, created_at)`.
- Historical row with only the common creation timestamp.

### `AuditLog` / `audit_logs`

- Fields — `actor_admin_id UUID?`, `action VARCHAR(80)`, `entity_type VARCHAR(80)`, `entity_id UUID`, `request_id UUID?`.
- Foreign keys — `(actor_admin_id)` → `admin_accounts(id)` (RESTRICT).
- Indexes — `(entity_type, entity_id, created_at DESC)`, `(actor_admin_id, created_at DESC)`, `(request_id)`, `(created_at)`.
- Historical row with only the common creation timestamp.

## Customer management

- Require a nonblank customer name at creation. Public website bookings require a mobile number and accept an optional email. For assisted bookings the database requires a phone or an email. Customers can book as guests without registering.
- Normalize mobile numbers to international E.164 representation with a leading plus sign and country calling code. Resolve national-format input using an explicit country selection. Trim and lowercase email addresses, validate their format, and store missing optional email as null.
- Create or reliably match an active customer when creating a booking. Reuse a customer via a trusted existing customer ID or corroborated evidence from verified contact details. If no reliable match exists or several candidates remain, create a separate customer and leave reconciliation for assisted review. Never merge or link customers solely because they share a phone number. Email and phone lookup indexes are nonunique.
- Resolve or create the customer, insert the booking and matching detail, and write applicable audit metadata in the same database transaction. A failed booking must also roll back a newly created customer. Preserve the submitted contact values on the booking independently of the customer's current profile. Nullable customer and contact fields support controlled historical anonymization.

## Catalogue and inquiries

- Set the first publication timestamp when publishing. Preserve it on archive and republication. Once the timestamp exists, the database protects it, the slug, and the room category's parent hotel, and requires archival in place of deletion. A draft can be edited before publication. Public queries filter for published records.
- Package prices are per person or per group. A discounted price requires a starting price and can equal it. Duration in nights is nonnegative. Optional traveller limits must be positive and ordered. Verify contiguous itinerary days and destination membership before publishing.
- Room prices are per night. A hotel can publish multiple distinct meal plans. Houseboats and cottages are hotel categories. Check-in and check-out times are local wall times. SEO titles and descriptions belong to packages, hotels, and cars.
- Car pricing can be per day, per kilometre, fixed trip, or on request. An on-request car has no price or currency, and other pricing types require both at publication. Vehicle capacities, package limits, and linked room capacities are checked at request and confirmation time. Unspecified hotel room categories leave capacity and room assignment to the agent.
- An identifying inquiry requires a name, message, and at least one contact channel. A general inquiry has no extension. A custom trip inquiry has exactly one extension, which can carry accommodation and transportation preferences. The contact, subject, message, internal notes, and free-text preferences are retention-sensitive. Closing an inquiry requires a closure timestamp.

## Approved booking workflow

1. Validate contact and service inputs. Lock the referenced catalogue rows, verify public availability for website submissions, and copy a versioned catalogue snapshot. Create the booking in PENDING with exactly one detail row matching PACKAGE, HOTEL, or CAR. Use a unique opaque reference and retry the transaction on a reference collision. The reference is an identifier and grants no access. The database records the first status event and verifies the detail row at commit.
2. Staff coordinate availability and pricing with the customer. They may record an estimated amount before agreement. Hotel check-out must follow check-in. Room, adult and passenger counts are positive, and child counts can be zero. Cars require nonblank pickup and drop-off locations. ONE_WAY forbids a return timestamp. ROUND_TRIP and MULTI_DAY require one. LOCAL_SIGHTSEEING permits omission. Any return timestamp must follow pickup.
3. Change status by locking the booking and appending the next status event in the same transaction as any negotiated changes. PENDING can move to CONTACTED, CONFIRMED, REJECTED, or CANCELLED. CONTACTED can move to CONFIRMED, REJECTED, or CANCELLED. CONFIRMED can move to COMPLETED or CANCELLED. REJECTED, CANCELLED, and COMPLETED are terminal. The database checks event sequence and prior status and updates the booking from the event. Backend validation must require a trimmed reason of 1–500 characters for rejection and cancellation and reject identifying content before storage. Use operational reasons such as availability or customer withdrawal.
4. To confirm, record the agreed amount and currency and stage a versioned confirmedDetails snapshot in the transaction. Append a CONFIRMED event with the responsible administrator. The database sets confirmedAt and confirmedById from that event and keeps the metadata and agreed amount through completion or later cancellation. It requires the original catalogue identity and verifies the confirmed dates, quantities and applicable capacity. Availability and agreement are manual business steps.

The catalogue snapshot is an immutable record of the offer at request time. Version 1 requires name, slug and cataloguePrice. The price is null for unpriced offers or an object with a decimal-string amount, currencyCode and basis. A package snapshot may include catalogueDiscountedPrice. Include relevant catalogue context such as terms, itinerary, room label or vehicle seats. Populate the snapshot from catalogue data and exclude guest identifiers and personal notes. Restrictive foreign keys preserve the booked catalogue references.

Version 1 confirmedDetails records the service type and catalogue ID. Package confirmation records departureDate, adultCount and childCount. Hotel confirmation records checkInDate, checkOutDate, roomCount, adultCount and childCount. It keeps the requested hotel and records the final roomCategoryId when assigned, with an optional catalogue roomCategoryName. Staff can assign a category when the guest left it unspecified, or select a different category at the same hotel after agreeing with the guest. If the request specified a category, confirmation must include a final category. At confirmation, the database locks the final category and checks that it belongs to the requested hotel and that its per-room capacity multiplied by the confirmed room count covers the confirmed adults and children. The original room preference and catalogue snapshot remain intact. Later catalogue edits do not revalidate the historical assignment. Car confirmation records tripType, pickupAt, optional returnAt, travelTimezone, pickupLocation, dropoffLocation and passengerCount. Validate calendar dates and IANA timezones and supply car instants in UTC.

## Retention and audit

The initial settings give unconverted inquiries 12 months after closure and rejected bookings 12 months after the rejection event. Review holds and applicable retention requirements before erasure. A future controlled operation will mark anonymizedAt and clear identifying contact fields, request and staff notes, inquiry subject and message, and custom-trip free text. Unlink a customer reference when the link would still identify the person. For whole-customer anonymization, clear the customer and relevant linked records while retaining stable IDs needed for historical grouping.

Car pickup and drop-off strings can contain private addresses. In the same transaction that marks a booking anonymized, clear both request locations and replace both car confirmation location values with JSON null. The confirmation shape excludes arbitrary free text. Use catalogue text for roomCategoryName and keep customer names, addresses, contact data, and notes out of the snapshot and status reasons. Dates and service combinations can still aid re-identification and require access controls and retention review.

Review status-history reasons during retention processing. In the anonymization transaction replace each populated reason with the fixed marker [redacted]. The database allows this narrow replacement only for an anonymized booking and checks completion at commit. Event identity, actor, sequence, timestamps, and transition remain intact. Record the anonymization operation in the audit log. Audit logs store operation metadata such as action, target, actor, timestamp, and request ID. They contain neither full before-and-after records nor personal-data payloads.

Admin sessions store refresh-token hashes. Rotate a valid session atomically and revoke sessions on disablement or credential changes. The application should use secure HTTP-only cookies. Keep secrets in server environment configuration and give the application role no DDL or truncate privileges.

## Entity relationships

```mermaid
erDiagram
    ADMIN_ACCOUNTS ||--o{ ADMIN_SESSIONS : owns
    ADMIN_ACCOUNTS o|--o{ BOOKINGS : enters
    ADMIN_ACCOUNTS o|--o{ BOOKINGS : confirms
    ADMIN_ACCOUNTS o|--o{ BOOKING_STATUS_HISTORY : changes
    ADMIN_ACCOUNTS o|--o{ AUDIT_LOGS : performs
    ADMIN_ACCOUNTS o|--o| AGENCY_SETTINGS : updates
    MEDIA_ASSETS o|--o| AGENCY_SETTINGS : supplies_logo
    MEDIA_ASSETS ||--o{ GALLERY_ITEMS : appears_in
    GALLERIES ||--o{ GALLERY_ITEMS : contains
    GALLERIES o|--o{ DESTINATIONS : illustrates
    GALLERIES o|--o{ TOUR_PACKAGES : illustrates
    GALLERIES o|--o{ HOTELS : illustrates
    GALLERIES o|--o{ HOTEL_ROOM_CATEGORIES : illustrates
    GALLERIES o|--o{ CARS : illustrates
    DESTINATIONS ||--o{ PACKAGE_DESTINATIONS : includes
    TOUR_PACKAGES ||--o{ PACKAGE_DESTINATIONS : visits
    TOUR_PACKAGES ||--o{ PACKAGE_ITINERARY_DAYS : schedules
    DESTINATIONS o|--o{ PACKAGE_ITINERARY_DAYS : hosts
    TOUR_PACKAGES ||--o{ PACKAGE_TERMS : specifies
    DESTINATIONS ||--o{ HOTELS : contains
    HOTELS ||--o{ HOTEL_ROOM_CATEGORIES : offers
    HOTELS ||--o{ HOTEL_AMENITIES : lists
    AMENITIES ||--o{ HOTEL_AMENITIES : classifies
    VEHICLE_CATEGORIES ||--o{ CARS : classifies
    CUSTOMERS o|--o{ INQUIRIES : linked_to
    CUSTOMERS o|--o{ BOOKINGS : linked_to
    INQUIRIES ||--o| CUSTOM_TRIP_INQUIRY_DETAILS : extends
    INQUIRIES o|--o{ BOOKINGS : converts_to
    DESTINATIONS o|--o{ CUSTOM_TRIP_INQUIRY_DETAILS : preferred
    BOOKINGS ||--o| PACKAGE_BOOKING_DETAILS : extends
    BOOKINGS ||--o| HOTEL_BOOKING_DETAILS : extends
    BOOKINGS ||--o| CAR_BOOKING_DETAILS : extends
    TOUR_PACKAGES ||--o{ PACKAGE_BOOKING_DETAILS : requested
    HOTELS ||--o{ HOTEL_BOOKING_DETAILS : requested
    HOTEL_ROOM_CATEGORIES o|--o{ HOTEL_BOOKING_DETAILS : preferred
    CARS ||--o{ CAR_BOOKING_DETAILS : requested
    BOOKINGS ||--|{ BOOKING_STATUS_HISTORY : records
```

Each booking subtype edge is optional individually. Exactly one is required across the three edges, according to the parent type.

## Migration verification

The Prisma-generated empty-database DDL matches the migration baseline. The migration then adds PostgreSQL checks and triggers for the business rules above. Run the constraint suite against a newly created, empty loopback PostgreSQL database with a name starting with `tuktuk_test_`. The suite applies the SQL and writes test fixtures.

```powershell
$env:TUKTUK_MIGRATION_TEST_URL = 'postgresql://<user>:<password>@127.0.0.1:5432/tuktuk_test_phase2'
node.exe --test apps/api/tests/migration-constraints.test.mjs
```

With the variable unset and `@electric-sql/pglite` available locally, the same suite uses a disposable in-memory PGlite instance. PGlite verifies SQL behavior separately from the PostgreSQL server and Prisma deployment check.

## Development seed and deployment

The development seed uses `DIRECT_URL` or `DATABASE_URL`. It upserts an agency settings row, base amenities, and draft vehicle categories. Supply `SEED_ADMIN_EMAIL`, `SEED_ADMIN_NAME`, and `SEED_ADMIN_PASSWORD` together to create a development owner. Existing rows and credentials are preserved on reruns. The seed rejects `NODE_ENV=production`.

After migration review and approval, set `DIRECT_URL` to the direct connection string for the intended empty Neon database in `apps/api/.env` or the deployment environment. Use the `public` schema. Keep the pooled runtime URL in `DATABASE_URL` and credentials out of Git. From the repository root on Windows run:

```powershell
$env:DIRECT_URL = '<approved direct Neon connection string>'
npm.cmd ci
npm.cmd exec -w api -- prisma migrate status
npm.cmd exec -w api -- prisma migrate deploy
npm.cmd exec -w api -- prisma migrate status
npm.cmd run db:generate
```

The first status check can report an unapplied migration on a fresh database. If Neon already has application objects, stop and review baselining before deploy. Production administrator provisioning is a separate operation.
