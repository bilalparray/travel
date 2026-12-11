# Phase 11 booking requests

The website accepts guest requests from published package, hotel and vehicle detail pages. The agency reviews each request, contacts the guest, checks availability manually and agrees the final price before confirming. A successful submission displays the request reference and leaves the booking **Pending**. The reference grants no access to booking information.

## Guest and administrator workflows

- Guests use `/book/package/:slug`, `/book/hotel/:slug` and `/book/car/:slug`. The page shows the published service, cover image where available, pricing basis, privacy link and relevant form fields. The agency contact action is available after submission when configured.
- Owners manage requests in `/bookings`, add assisted requests at `/bookings/new` and review requests at `/bookings/:id`. They can search, filter, page, view original and confirmed details, contact guests using phone, WhatsApp or email links, edit staff notes and use the lifecycle actions.
- The list keeps service, status, creation-date range, sort and page in the admin URL. Free-text search stays in form state because it may contain a guest name, phone or email. The API query and infrastructure logs must be handled as private data. Creation-date filters are inclusive UTC calendar days.

## API

The shared contracts are in `libs/shared/src/models/booking.ts` and use the existing service, status, source and trip-type enums. Both creation requests are discriminated by `details.type`. Public payloads use the service slug and, for hotel requests, an optional hotel-scoped `roomSlug`. Assisted requests use catalogue UUIDs, source and optionally a trusted existing customer UUID.

- `POST /api/v1/public/bookings` accepts JSON containing `contact`, `details` and optional `requestNotes`, plus a UUID `Idempotency-Key` header. HTTP 201 returns `reference`, `type`, `status` and `message`.
- Guests can open `/track-booking` from the main navigation, the mobile menu, their receipt or the website footer. `POST /api/v1/public/bookings/track` requires both the booking reference and the original mobile number. It returns only the current status. Unknown references, incorrect mobiles and redacted bookings use the same no-match response. Tracking shares the public booking limit and uses no-store responses.
- `GET /api/v1/admin/bookings` searches reference, stored contact name, normalized email and mobile. Filters include `type`, `status`, `from` and `to`. Paging defaults to 20 rows and is bounded to 100. Sort fields are `createdAt`, `reference` and `status`, with booking UUID as the deterministic tie-breaker. Count and page use the same database snapshot, and the list excludes histories.
- `POST /api/v1/admin/bookings` creates an assisted request from PHONE, WHATSAPP, WALK_IN or ADMIN. It returns HTTP 201 and owner-visible detail.
- `GET /api/v1/admin/bookings/:id` returns typed detail including original request, original catalogue, contact, amounts, notes, confirmation and ordered status history.
- `PATCH /api/v1/admin/bookings/:id` edits `internalAdminNotes` on active bookings. `PATCH /api/v1/admin/bookings/:id/status` takes a permitted `toStatus` and operational reason where required. `POST /api/v1/admin/bookings/:id/confirm` takes `agreed` money and versioned final service details. Each write takes the last-seen `updatedAt` and returns HTTP 409 for a stale version or invalid lifecycle transition.
- `GET /api/v1/admin/bookings/:id/history` returns the ordered events with actor display names, status, reason where applicable and timestamps.

## Data model and identity

`Booking` stores an opaque TT reference, type, status, source, customer, optional creating administrator, original contact columns, request and staff notes, estimated and agreed decimal amounts, currency, confirmation fields and timestamps. `PackageBookingDetails`, `HotelBookingDetails` and `CarBookingDetails` carry the service foreign key, requested dates and quantities, and a versioned immutable catalogue snapshot. Exactly one detail row is required per booking. The hotel detail also holds the original optional room category. The car detail holds the trip type, agency timezone and original pickup and drop-off locations. Restrictive historical references remain in force.

Website contact requires a nonblank name and international mobile with a country calling code. Formatting characters are stripped, and email is trimmed, lowercased and optional. Assisted entry accepts at least one contact channel. Public submissions have no verified identity channel, so they create separate Customer rows even when contact details coincide. An owner can reuse a trusted active customer UUID on an assisted request. The existing profile is left intact and the supplied contact remains on the booking. Customer resolution, the booking, detail, initial history and creation audit commit together.

## Service validation and pricing

- Package requests require a published package with ready destinations, a departure date and valid adult/child counts within the configured traveller limits. A group-priced offer can supply an estimate from its current group rate. Per-person rates remain visible in the snapshot without assuming a child fare.
- Hotel requests require a published hotel and destination, positive room and adult counts, and checkout after check-in. A selected room must be published at the same hotel. Eligible occupancy equals the room category capacity multiplied by the room count. A selected priced room can produce a nightly rate multiplied by rooms and nights when the result fits the approved decimal field. A guest may leave the category unspecified.
- Vehicle requests require a published vehicle with a published category and a passenger count within available seats. The approved migration requires both a pickup and drop-off location for every trip type. ONE_WAY forbids a return time, ROUND_TRIP and MULTI_DAY require it, and LOCAL_SIGHTSEEING permits omission. Any return must follow pickup. Rental starting rates are recorded with their basis, with no automatic trip total.
- Package departure and hotel stay dates use `YYYY-MM-DD`. New requests accept today or later for calendar dates. Pickup and return inputs use the agency's IANA timezone, defaulting to Asia/Kolkata. Vehicles require a future pickup instant, and the public form converts agency wall-clock inputs to UTC. The database transaction uses UTC for timestamp reads and writes.
- Snapshot prices come from the locked catalogue, with decimal strings for monetary values over JSON. The final agreed amount uses the booking currency, original catalogue currency or agency currency in that order. Estimated and agreed values remain separate. Subsequent catalogue changes leave historical snapshots and amounts intact.

## Lifecycle and confirmation

| Current status | Allowed next statuses |
| --- | --- |
| PENDING | CONTACTED, CONFIRMED, REJECTED, CANCELLED |
| CONTACTED | CONFIRMED, REJECTED, CANCELLED |
| CONFIRMED | COMPLETED, CANCELLED |
| REJECTED | Terminal |
| CANCELLED | Terminal |
| COMPLETED | Terminal |

Confirmation always uses the explicit confirmation endpoint. Staff confirm only after reviewing availability and agreeing the service and price with the guest. The API validates the final service identity, dates, counts, capacity, currency and exact agreed amount. A final eligible room category may be assigned or changed within the booked hotel. If the request included a room category, a final category is required. The original room and original snapshot remain intact. Confirmation records the acting owner and time through the database status-history trigger. Confirmed metadata is retained through cancellation and completion.

The API locks the booking row before reading and validating the supplied version. Concurrent edits and transitions serialize on that row. An allowed transition inserts an event with the next sequence. The database applies the status and confirmation metadata from that event, and the audit write commits with it. Catalogue and readiness dependencies are share-locked before accepting a booking. Package catalogue updates take the package row lock before replacing linked destinations or itinerary. Catalogue writers and booking writers therefore observe a consistent order. The write transaction has bounded retries for recognized write conflicts and unique reference collisions.

Rejection and cancellation require an operational reason from the supplied list. This keeps identifying free text out of status history. Audit actions use approved CREATE, UPDATE and STATUS_CHANGE values for BOOKING, with target, actor and timestamp. A website audit uses a null administrator. Audits contain no request payload or contact details.

## Privacy, duplicate handling and production requirements

Only an authenticated active OWNER can read or mutate booking records. Administrator mutations use the existing origin and CSRF checks. Booking APIs use private, no-store responses. Public booking SSR routes are no-store and noindex, transfer only catalogue information and keep the form and receipt in browser memory. No guest details are put in public URLs or persisted in browser storage. Contact links open the owner's chosen client for manual contact.

Strict validation rejects unknown properties and type mismatches. JSON is limited to 8 KiB on the public endpoint and SSR forwarder. The API checks the browser Origin when present, counts at most eight attempts per client IP and 120 accepted-to-processing attempts per minute in each process, and bounds concurrent distinct submissions to 12. The same-origin SSR forwarder relays the origin and idempotency key. Without a trusted ingress client identity, forwarded calls share a peer-IP bucket.

An active submission disables the form. Reusing a token with the same normalized payload within the same process joins the in-flight request or reuses its receipt for ten minutes. Any different payload with that token conflicts. Distinct tokens remain distinct requests. On an ambiguous failure the page retains input and advises contacting the agency or manually retrying the same details. There is no automatic replay. Idempotency is process-local and limited to its retention period. A restart, another replica or expiry can lead to another booking. Durable idempotency requires an approved persisted idempotency store or schema extension.

Before production, configure ingress-level rate limits using trusted forwarding and a shared limiter across replicas. Keep booking traffic and search queries out of URL/request-body logging or redact them at the ingress and observability layers. Publish the agency-approved privacy text and configure contact channels. The approved database retention design defaults rejected bookings to review 12 months after rejection, subject to holds and policy. A future controlled redaction operation must erase identifying contact fields, notes, linkage where appropriate, both original and confirmed car addresses, and populated history reasons using `[redacted]`, while preserving references and lifecycle history.

## Verification and development records

- Workspace checks use `npm run lint`, `npm test` and `npm run build`. The production workspace build compiles shared/API TypeScript and Angular browser and SSR bundles.
- Workspace lint and production builds passed. The normal workspace suite passed 36 API and 12 admin tests. Disposable PostgreSQL passed 14 booking tests, including tracking, plus 34 catalogue regression tests and 74 migration and constraint tests. The approved Prisma schema and migrations match the checked-in versions.
- The booking PostgreSQL suite runs with `npm run test:bookings:postgres -w api` after the API build. Set `BOOKING_TEST_DATABASE_URL` to a migrated, disposable loopback database named `tuktuk_test_*`. The suite exercises all service submissions, validation, identity, precision, duplicate requests, publication races, owner authorization, CSRF, status and confirmation concurrency, assignment, snapshots, audit and rollback.
- Browser verification uses `node apps/website/tests/website.browser.mjs` and `node apps/admin/tests/bookings.browser.mjs` after building both apps. The deterministic fixtures exercise booking and admin workflows at 360, 768, 1024 and 1440 px. Set `WEBSITE_PLAYWRIGHT` and `ADMIN_PLAYWRIGHT` to the local Playwright Core entry point and `WEBSITE_BROWSER` and `ADMIN_BROWSER` to Chromium or Edge when using local installations. Screenshots are in [screenshots](screenshots).
- Browser verification covered all three public forms, validation and error recovery, request locking, same-origin forwarding, receipt, SSR no-store/noindex, hydration, and the owner list, manual entry, details, confirmation, status history, keyboard navigation and dark-mode layout. Website initial size was 338.52 kB raw with a 15.28 kB booking page chunk and 44.07 kB shared lazy forms chunk. Admin initial size was 420.91 kB raw. The admin booking detail, list and creation chunks were 14.90 kB, 9.04 kB and 6.37 kB, respectively, plus a 744-byte route chunk.
- The live Neon development smoke test submitted all three service types, verified unique pending references, stored contact and original snapshots, owner list visibility, CONTACTED, confirmation, exact agreed amount, hotel assignment, history and audit. It completed the package and hotel and cancelled the car. It used reserved synthetic contact data, sent no communications and revoked the owner test session.

The retained development bookings and customers are:

| Service | Reference | Final status | Booking UUID | Customer UUID |
| --- | --- | --- | --- | --- |
| Package | TT-F5182CB9F92D5CDE88F7 | COMPLETED | 9c52b2f1-c915-45c8-bb21-a9a85b7bec31 | 212f90cf-5662-4bf1-a09f-83d9bc3af599 |
| Hotel | TT-1DB0D48C14076CAE8753 | COMPLETED | dfd36fb1-c7c6-432b-a722-0194c218a5f3 | 155a3349-901d-43ea-8d91-df4b03b79425 |
| Car | TT-7A28ACFE3E71B98A478C | CANCELLED | 0d4d6637-5c02-44d6-8555-f7a9a3dd8194 | 026b784e-4073-4a32-944f-c4b4f44fb522 |

The five catalogue fixtures are archived in development:

- `phase-11-dev-destination-9fd5fdf6` · `43691256-ae67-42ca-a375-e435a98376f4`
- `phase-11-dev-package-9fd5fdf6` · `80da2c65-21bc-4a73-a7d2-abc7eba8d4a0`
- `phase-11-dev-hotel-9fd5fdf6` · `9126eb59-3c4d-436f-a1e6-18116be88a86`
- `phase-11-dev-room-9fd5fdf6` · `f915e395-32e9-41dd-b0ac-4a2a9fe52135`
- `phase-11-dev-vehicle-9fd5fdf6` · `80a5a24c-ec54-4cf7-8184-9494747b1f75`

Phase 12 can reuse the contact normalization, trusted identity policy and transaction boundary. The approved `originInquiryId` supports future inquiry conversion. This phase leaves it unset.

## File inventory

- Shared contracts and date handling in `libs/shared/src/models/booking.ts`, `booking-time.ts`, `domain.ts` and `libs/shared/src/index.ts`.
- API validation, catalogue rules, store operations and routing in `apps/api/src/modules/bookings/booking.validation.ts`, `booking.catalogue.ts`, `booking.service.ts` and `booking.routes.ts`. Integration changes in `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/modules/public-catalogue/public.repository.ts` and `apps/api/package.json`. The disposable database suite is `apps/api/tests/booking.postgres.test.mjs`.
- Website form, template and styling in `apps/website/src/app/features/bookings/booking-page.ts`, `booking-page.html` and `booking-page.css`. Integration changes in `apps/website/src/app/app.routes.ts`, `app.routes.server.ts`, `core/catalogue.ts`, `features/catalogue/catalogue-detail.ts`, `features/catalogue/catalogue-detail.html` and `apps/website/src/server.ts`. Browser coverage is in `apps/website/tests/bookings.browser.mjs` and `website.browser.mjs`.
- Admin files in `apps/admin/src/app/features/bookings` include the API client, lazy routes, list, manual-entry form, shared service fields and detail/confirmation components. Integration changes in `apps/admin/src/app/app.routes.ts` and `apps/admin/src/styles/main.css`. Browser coverage is in `apps/admin/tests/bookings.browser.mjs`.
- Phase documentation and fixture screenshots are in `docs/bookings`.
