# Vehicle catalogue management

## Approved catalogue fields

The vehicle feature uses the approved `Car` ID, category relationship, name, globally unique slug, description, manufacturer, model, seats, luggage capacity, air-conditioning flag, transmission, driver-included flag, starting rate, currency, pricing basis, included and excluded charges, terms and conditions, YouTube URL, SEO title and description, featured flag, optional gallery, publication status and timestamps. The catalogue describes transport offered by the agency. The approved schema has no fuel type, registration, physical unit, or driver records.

The database-backed category lookup returns UUID, enum code, display name and publication status from the existing `VehicleCategoryRecord` rows. Categories are read-only in the admin API. The development seed creates them as drafts. Draft vehicles can reference existing categories. Publishing a vehicle or changing a published vehicle requires a published category.

## Administrator API and contracts

All endpoints live under `/api/v1/admin/cars` and return `Cache-Control: no-store`.

- `GET /` returns `{ items, page, pageSize, total, totalPages }`. It accepts `search`, `vehicleCategoryId`, `status`, `minSeats`, `sortBy` and `sortDirection`. Search covers name, slug, manufacturer, model and category name. The sort whitelist is `name`, `seats`, `status` and `updatedAt`, with UUID as the tie-breaker. Paging defaults to 20 with a maximum of 100. The list selects cover metadata in its catalogue query and reads count and data from the same database snapshot.
- `GET /categories` lists the supported lookup records in name order.
- `GET /:id` returns the vehicle details and ordered gallery.
- `POST /` creates a draft and returns HTTP 201 and a Location header. It generates a slug from the vehicle name when omitted.
- `PATCH /:id` accepts partial edits and requires the exact ISO `expectedUpdatedAt` revision. Slugs are immutable after first publication. Duplicate slugs, stale versions and relevant publication conflicts return HTTP 409.
- `PATCH /:id/status` accepts `{ status }` and applies the shared catalogue transitions.

Shared types in `libs/shared/src/models/car.ts` define list and detail DTOs, lookup options, create and update bodies, list parameters, pagination and status changes. The router applies authentication, CSRF protection and role checks. OWNER, MANAGER and AGENT have read access. OWNER can mutate vehicles. Controllers validate and translate HTTP requests, services apply catalogue rules, repositories handle Prisma transactions, and DTO mapping keeps raw Prisma data out of responses.

## Pricing and capacity

Passenger seats are integers from 1 to 32,767. Luggage capacity is a separate integer from 0 to 32,767. The catalogue performs no driver-seat deduction or relationship calculation between those fields. Eventual booking traveller counts are separate from this catalogue.

The approved pricing bases are per day, per kilometre, fixed trip and on request. Prices are exact decimal strings with up to 12 integer digits and two fractional digits. Zero is an explicit price. A priced vehicle defaults to INR when no currency is supplied. Draft and archived vehicles can have an unfinished rate, while publication requires an amount and currency for a priced basis. On-request vehicles use null amount and currency, and absent amounts display as “Price on request.” List and detail responses return optional money as `{ amount, currencyCode }` alongside the basis. Starting rates are catalogue estimates. Booking totals are decided separately.

## Galleries, publication and historical integrity

The vehicle form uses the existing image picker, upload flow and gallery editor. The gallery change contract carries the previous gallery revision and ordered images with alt-text overrides. The first image is the cover. Shared galleries use copy-on-write. Detaching removes the vehicle association and can remove a private gallery while retaining the ImageKit asset. CDN previews use the existing image sizing and URL optimization.

Draft vehicles can publish or archive. Published vehicles can unpublish or archive. Archived vehicles can republish. The service preserves the first publication timestamp and slug. It checks identity, category readiness and the approved price constraints. A gallery is optional. Serializable writes with up to two retries protect concurrent edits. Phase 9 exposes read-only category access. Any later category status writer must check for published dependent vehicles in a compatible serializable transaction.

Vehicle writes and their audit entries commit together. Approved `CAR` audit actions are `CREATE`, `UPDATE`, `PUBLISH`, `STATUS_CHANGE` and `ARCHIVE`. Gallery changes use the approved gallery audit events. Audit rows contain metadata without request bodies.

`CarBookingDetails` retains its restrictive vehicle foreign key and immutable original catalogue snapshot. Vehicle edits or archival leave prior rates, passenger information, booking status and vehicle references intact. Permanent vehicle deletion, booking workflows, public vehicle pages and fleet operations are outside this phase.

## Angular admin

The protected layout lazy-loads vehicle list, details, creation and edit routes at `/cars`. The list uses PrimeNG DataTable and paginator, URL-backed filters, debounced search and cancellation of outdated requests. The reactive form uses PrimeNG tabs for basic details, specifications, pricing, gallery, policies and SEO. It supports slug generation and locking, invalid-tab indicators, in-progress and duplicate-submit controls, API error recovery and unsaved-change protection. The details view shows the stored specifications, starting rate, terms and gallery. Edit and lifecycle controls respect the administrator's role.

## Verification

Run the workspace lint, test and production build scripts. To run the vehicle integration suite, build the API and set `CAR_TEST_DATABASE_URL` to a migrated disposable loopback database named `tuktuk_test_*`, then run `npm run test:cars:postgres -w api`. The suite exercises authorization, category and price validation, duplicate and stale writes, filtering, gallery isolation, publication, audit rollback and historical booking integrity. The browser harness is documented in Phase 4 and runs vehicle flows at 360, 768, 1024 and 1440 pixels. Screenshots are under `docs/admin/screenshots/phase-9`.

Workspace lint, TypeScript compilation, production builds, 36 backend tests and 12 frontend tests passed. Disposable PostgreSQL passed 9 vehicle, 10 hotel and 8 package integration tests, plus 74 migration and constraint checks. The admin initial bundle is 418.29 kB against the existing 500 kB warning threshold. Dedicated lazy chunks are 11.87 kB for the list, 17.12 kB for the form, 7.41 kB for details, and 854 bytes for routes. Shared UI dependencies load separately.

The development smoke test verified seeded category selection, vehicle creation and retrieval, exact per-day pricing, passenger and luggage capacities, attachment of a previously uploaded image, edits, search and filters, the draft-category publication guard, archival, audit rows and session revocation. Development had no published vehicle category, so successful publication was tested on disposable PostgreSQL. The smoke test left the seeded categories as found and uploaded no images.

- Vehicle `f958653b-f819-4519-8321-a4d8d52e8620`, slug `phase-9-dev-vehicle-68c5e47d`, is ARCHIVED.
- Its gallery `b2cb786f-231f-46a5-929d-2dd0ac568bfe` uses existing development media `343a23d1-341e-456b-a456-4d39a4d5f44e`.
- Its existing category `80ecc36e-68be-4902-9840-6dd4c057f42b` is DRAFT.
