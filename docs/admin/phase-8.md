# Hotel and room category management

## Approved catalogue data

`Hotel` uses its UUID, destination, name, slug, classification, description, address, star rating, local check-in and check-out times, Google Maps and YouTube URLs, cancellation policy, SEO title and description, meal plans, feature flag, publication status and timestamps, and optional gallery. The approved model has no coordinates or hotel contact fields.

`HotelRoomCategory` uses its UUID, immutable parent hotel, name, hotel-scoped slug, description, total maximum guests, optional nightly price and currency, publication status and timestamps, and optional gallery. A category describes an accommodation option. Separate adult and child limits, bed configuration, physical room numbers, display order, inventory, and room amenity relationships are outside the approved model.

Amenities come from the existing seeded `Amenity` lookup and the unique `HotelAmenity` association. The API accepts amenity UUIDs and validates duplicates and missing records. Amenity definitions and seed data remain as approved.

## Administrator API

The protected routes use `/api/v1/admin/hotels`. OWNER, MANAGER, and AGENT can read with an active session. Writes require OWNER, an allowed origin, and the existing CSRF header. Responses use `Cache-Control: no-store`.

- `GET /` returns `{ items, page, pageSize, total, totalPages }`. Defaults are page 1 and 20 results, with at most 100 per page. Optional filters are `search`, `status`, `destinationId`, and `category`. Search matches name, slug, address, or destination name. Whitelisted `sortBy` fields are `name`, `category`, `starRating`, `status`, and `updatedAt`. `sortDirection` accepts `asc` or `desc`. Ties use the hotel UUID, and null star ratings sort last. List items include room category count, cover metadata, and indicative starting nightly rates.
- `GET /amenities?search=` returns up to 100 sorted `{ id, code, name }` options matching name or code.
- `GET /:hotelId` returns hotel details, selected amenities, and gallery membership.
- `POST /` accepts name, destination UUID, classification and optional hotel fields. It creates a DRAFT and returns details with HTTP 201 and Location.
- `PATCH /:hotelId` accepts partial hotel fields and requires the current UTC ISO `expectedUpdatedAt`. `PATCH /:hotelId/status` accepts `{ status }`.
- `GET /:hotelId/rooms` returns a name-sorted paginated list with the same paging bounds. `GET /:hotelId/rooms/:roomId` returns room details and gallery.
- `POST /:hotelId/rooms` accepts name, total maximum guests, and optional room fields. It creates a DRAFT with HTTP 201 and Location. `PATCH /:hotelId/rooms/:roomId` requires `expectedUpdatedAt`. `PATCH /:hotelId/rooms/:roomId/status` accepts `{ status }`.

Hotel and room slugs are URL-safe. The hotel slug is globally unique within hotels, and each room slug is unique within its hotel. Explicit slugs are optional on creation. The server generates a slug from the name when omitted. After first publication, the slug and first-publication timestamp are fixed. Nested operations use the composite hotel and room key, so a room cannot be retrieved or edited under a different hotel ID. Updates return 409 for stale revisions and uniqueness or relationship conflicts.

## Prices, capacity and wall times

A room category accepts an integer `maxGuests` of 1–32,767, covering adults and children together per room. Prices use exact decimal strings with up to 12 integer digits and two fractional digits, stored as the approved PostgreSQL decimal type. Read responses return money as `{ amount, currencyCode }` or null. Zero is a valid explicit price. INR is the default currency when a new rate supplies none. A room with no price has null currency and displays “Price on request.” These are catalogue rates per room per night. Hotel starting rates are the minimum published room rate in each currency for a published hotel. The API batches this calculation across a page and never compares rates in different currencies.

Local hotel times accept `HH:mm` or `HH:mm:ss` and return `HH:mm:ss`. The Prisma Date wrapper is used only to carry the SQL TIME value. The hour, minute, and second remain the same on round trip. Star ratings, when supplied, are integers from one to five. Meal plan selections are distinct and use the approved shared enum.

## Publication and historical references

Draft hotels and room categories can publish or archive. Published records can unpublish to draft or archive. Archived records can republish. A hotel can publish with no room categories, pricing, amenities, or gallery. It must have a nonblank name and a published destination. Published hotel updates also validate destination readiness.

A room can publish when its parent hotel and destination are published. Unpublish or archive the published room categories before withdrawing the hotel. This keeps catalogue availability explicit without silently changing child records. Hotel and room status changes read the relevant dependencies and write in a serializable transaction, with at most two retries. Destination archival uses the same strategy and blocks while a published hotel references it. Direct catalogue writers must follow the same transaction protocol.

Hotel booking details keep restrictive hotel and composite hotel/room foreign keys. The requested room may be absent. The approved future confirmation rule can choose a same-hotel room category subject to final capacity, while preserving the original snapshot. This phase preserves booking rows, status, historical references and snapshots throughout catalogue edits or archival. Permanent hotel and room removal is deferred in favor of lifecycle operations.

## Galleries and audit

Hotels and room categories accept the Phase 6 gallery change contract with an expected gallery revision and ordered media items. The first position is the cover. Shared galleries are copied before an edit would affect another owner. Detaching removes only the association or its privately owned gallery membership. ImageKit assets remain available.

Hotel and room writes use approved `HOTEL` and `ROOM_CATEGORY` audit entities and `CREATE`, `UPDATE`, `PUBLISH`, `STATUS_CHANGE` for unpublication, or `ARCHIVE`. Amenity changes are covered by the hotel write audit. Gallery operations have separate approved audit events. All rows and relevant audit entries commit together. Uploads and CDN delivery stay in the media layer.

## Angular feature

The protected layout lazy-loads `/hotels`, `/hotels/new`, `/hotels/:id`, and `/hotels/:id/edit`, plus nested room create, details and edit routes. The hotel list uses a PrimeNG DataTable, URL-backed filters, debounced search and server paging. The tabbed hotel form uses the catalogue destination picker, seeded amenity search, and gallery editor. Save the hotel draft before adding room categories. The hotel details view lists room categories and refreshes its counts and rates after status changes. Room editing is a separate Reactive Form with explicit capacity and nightly price inputs.

## Verification and retained development data

The workspace suite passed 34 backend and 12 frontend tests. Disposable PostgreSQL passed 10 hotel integration tests, eight package integration tests and 74 migration and constraint checks. The hotel suite used coordinated concurrent transactions to verify destination and parent hotel archive guards. It also verified historical booking references and the original catalogue snapshot after archival. Run the existing admin browser harness for responsive hotel and room flows. Screenshots are under `docs/admin/screenshots/phase-8`.

The admin initial bundle is 418.01 kB, compared with 417.37 kB in Phase 7. The hotel list, hotel form, hotel details, room form, and room details have dedicated lazy chunks of 12.01, 21.33, 13.58, 10.46, and 6.09 kB respectively. Shared PrimeNG, gallery, and application chunks are loaded as needed.

For the hotel integration suite, build the API and set `HOTEL_TEST_DATABASE_URL` to an already migrated disposable loopback `tuktuk_test_*` database, then run `npm run test:hotels:postgres -w api`.

The live smoke test selected a seeded amenity, verified exact wall time and pricing, attached the existing Phase 6 image to both galleries, published the hotel and room, verified archive protections, archived all three marked records, checked audit entries, and revoked the test session.

- Destination `ba4c07fd-e948-4b74-98aa-237ae4840cd0`, slug `phase-8-dev-destination-0e7e80a1`, is ARCHIVED.
- Hotel `7ff9921b-8531-4864-9b07-c2463bbaaeea`, slug `phase-8-dev-hotel-0e7e80a1`, is ARCHIVED, with gallery `195c90e8-0965-4d89-bbb1-39caf518beaa`.
- Room category `62bd096f-aa92-42e9-9d39-af7c6860922d`, slug `phase-8-dev-room-0e7e80a1`, is ARCHIVED, with gallery `2742478c-0c71-44ee-b13f-b8320252f739`.

Both galleries reuse media UUID `343a23d1-341e-456b-a456-4d39a4d5f44e`. The smoke test created no ImageKit file. Permanent media deletion and the existing deployment requirements remain as documented in Phase 6.
