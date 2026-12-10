# Tour package management

## Approved data model

The module uses `TourPackage`, with UUID, slug, name, category, pricing basis, summary, description, starting and discounted prices, currency, nights, minimum and maximum travellers, accommodation, transportation and meal details, important information, cancellation policy, YouTube URL, SEO title and description, featured flag, publication status, first-publication timestamp, creation and update timestamps, and the nullable gallery relationship.

`PackageDestination` supplies unique destinations and positions. `PackageItineraryDay` supplies stable UUIDs, positive unique day numbers, titles, descriptions, and optional destination references. `PackageTerm` supplies ordered inclusions and exclusions. Gallery membership uses the existing Gallery, GalleryItem and MediaAsset models. The first gallery item supplies the cover. Existing booking references and snapshots remain intact when catalogue content or publication changes.

## Administrator API

All endpoints use `/api/v1/admin/packages`. OWNER, MANAGER and AGENT can read with a valid active administrator session. Mutations require OWNER, an allowed origin and the existing CSRF header. Responses use `Cache-Control: no-store`.

- `GET /` returns `{ items, page, pageSize, total, totalPages }`. Items include the identity, category, duration, pricing, featured flag, status, update time, and optional cover metadata. Defaults are page 1 and 20 items, with a maximum of 100 items per page. Search is a literal case-insensitive substring of name, slug or summary. Filters are `status` and `destinationId`. Sort fields are `name`, `durationNights`, `startingPrice`, `status` and `updatedAt`, with `sortDirection=asc|desc`. The UUID is the secondary sort. Null starting prices sort last.
- `GET /:id` returns list fields plus optional content and policies, traveller limits, SEO and link fields, timestamps, ordered destinations and itinerary, ordered inclusion and exclusion arrays, and full gallery details.
- `POST /` creates a DRAFT and returns details with HTTP 201 and a Location header. Name, category, pricing basis and duration are required. The API generates a slug when omitted. Ordered `destinationIds`, `itinerary`, `inclusions`, `exclusions`, and the Phase 6 `gallery` change payload are optional.
- `PATCH /:id` accepts a nonempty subset of the create fields and requires the current UTC ISO `expectedUpdatedAt`. Stale edits return 409. Optional collections supplied in the request represent their intended complete order. Omitted collections retain existing values.
- `PATCH /:id/status` accepts `{ status }` and returns package details.

An itinerary input item contains optional `id`, required `title` and `description`, and nullable `destinationId`. An existing ID must belong to the package. Array order determines contiguous day numbers beginning at one. Existing itinerary and destination-link IDs are preserved through reordering. The API accepts up to 100 entries per submitted destination, itinerary, inclusion and exclusion collection. Inclusions and exclusions are nonblank strings of up to 500 characters. Status and creation metadata are server-controlled.

## Pricing and readiness

Prices are decimal strings with up to 12 integer digits and two fractional digits. They are persisted as PostgreSQL decimal values and returned with two fractional digits. The pricing basis is per person or per group. INR is the default for a starting price without a currency. A package may have no starting price, in which case the currency is null. A discount requires a starting price and must be less than or equal to it. Starting and discounted prices are indicative catalogue values. Optional traveller limits must be positive and ordered. The approved duration allows zero nights for a day trip.

Draft and archived packages can be incomplete. Existing destinations may be selected while in draft or archived status, but all selected destinations must be published when publishing a package. Every itinerary destination must be a package destination, so removing an association requires changing the relevant days first. As a package content convention, complete itineraries have one day per night plus the final day. A day trip has one day. A gallery, starting price and SEO fields are optional for publication.

Drafts can be published or archived. Published packages can be returned to draft or archived. Archived packages can be republished. First publication fixes the slug and first-publication timestamp. Published edits must preserve readiness. Package publication and published edits read destination statuses and write package changes inside the same serializable transaction. The service retries serialization conflicts up to twice. Destination archival checks published packages in its own serializable transaction. Direct catalogue writers must use the same readiness protocol to preserve the invariant.

## Galleries and auditing

Package create and edit use the Phase 6 gallery payload with an expected gallery revision and ordered media items. Shared gallery edits create a package-specific copy. Detaching a solely attached gallery removes its membership and gallery record. Media assets and ImageKit files remain in the library. Provider operations are outside package transactions.

Package changes write audit records using the approved `TOUR_PACKAGE` entity and `CREATE`, `UPDATE`, `PUBLISH`, `STATUS_CHANGE` for unpublication, and `ARCHIVE` actions. Itinerary and term changes are covered by the package mutation audit. Gallery operations also write their own approved audit entries. The audit, package, associations, itinerary, terms and gallery updates commit together.

## Angular feature

The protected AdminLayout lazy-loads the list, details, and shared create/edit routes. The list uses a PrimeNG DataTable, query-string filters, server paging, cover thumbnails, status badges and lifecycle confirmations. The form uses PrimeNG tabs and Reactive Forms, with searchable destination selection, an ordered itinerary editor, the Phase 6 gallery editor, draft saves and unsaved-change protection.

## Verification

Run `npm test` for workspace tests. Build the API, then set `PACKAGE_TEST_DATABASE_URL` to an already migrated disposable local database named `tuktuk_test_*` and run `npm run test:packages:postgres -w api` for package HTTP integration and concurrency tests. Run the existing migration test suite on a separate fresh disposable database. The admin browser harness covers packages, destinations, media and the admin shell. Phase 7 captures are under `docs/admin/screenshots/phase-7`.

The workspace suite passed 32 backend and 12 frontend tests. Disposable PostgreSQL passed eight integration tests and 74 migration and constraint checks. Package development uncovered an existing destination unpublication audit mismatch. Both catalogue modules use the approved `STATUS_CHANGE` audit action for unpublication.

The admin initial bundle is 417.37 kB, compared with 414.53 kB in Phase 6 and a 500 kB warning budget. Package list, form and details remain lazy. The build reported dedicated feature chunks near 11 kB, 45 kB and 10 kB respectively, plus shared PrimeNG and media chunks loaded on demand.

The live smoke test reused the existing development media UUID `343a23d1-341e-456b-a456-4d39a4d5f44e`. It verified exact pricing, ordered itinerary persistence and update, gallery attachment, search and filtering, publication, rejection of destination archival while referenced, archival of both marked records, and audit entries. The test session was revoked.

- Package `8bbaffa3-6d39-497f-a6ae-a126528f74c4`, slug `phase-7-dev-package-287cf41c`, is ARCHIVED.
- Destination `f2a3b4a7-9b14-4fbc-ad59-adda8fabc6e3`, slug `phase-7-dev-destination-287cf41c`, is ARCHIVED.
- Gallery `56c8a8b4-028b-4792-8543-462b67225ce4` remains attached to the archived test package. It references the existing ImageKit asset. There is no new provider file.

Permanent media deletion remains deferred. The Phase 6 deployment requirements continue to apply.
