# Destination management

## Administrator API

All endpoints use `/api/v1/admin/destinations`. OWNER, MANAGER and AGENT can read through an active administrator session. Writes are restricted to OWNER until a catalogue permissions policy is approved. Mutations require the existing allowed-origin check and `X-TukTuk-CSRF: 1`. Responses use `Cache-Control: no-store`.

- `GET /` returns `{ items, page, pageSize, total, totalPages }`. Items contain `id`, `name`, `slug`, `countryCode`, `region`, `status` and `updatedAt`.
- `GET /:id` returns the list fields plus `description`, `galleryId`, `publishedAt` and `createdAt`. Identifiers are UUIDs and timestamps are UTC ISO 8601 strings. Region, description, gallery ID and first publication can be null.
- `POST /` accepts `name`, `countryCode` and optional `slug`, `region` and `description`. It returns details with HTTP 201 and a `Location` header. The record starts in DRAFT.
- `PATCH /:id` accepts a nonempty subset of the create fields and returns details. Omitted fields retain their values. Send null or a blank string to clear the region or description.
- `PATCH /:id/status` accepts `{ status }` and returns details. Supported status values are DRAFT, PUBLISHED and ARCHIVED.

The list defaults to page 1 and 20 items per page. Pages are positive integers up to 10,000,000 and page size ranges from 1 to 100. The optional status filter matches exactly. Search is a case-insensitive literal substring over name, slug, country code and region with a 180-character limit. The `sortBy` values are `name`, `countryCode`, `status` and `updatedAt`. `sortDirection` accepts `asc` or `desc`. The default is ascending name, and ties use ascending UUID. The total counts filtered records before pagination. Empty results have zero total pages.

Names require nonblank text up to 180 characters. Country codes contain two ASCII letters and are stored uppercase. Regions are limited to 120 characters. Descriptions accept up to 8,000 characters in this API. Inputs are trimmed. Explicit slugs are trimmed and lowercased and must contain ASCII letters or numbers separated by single hyphens. Slugs generated from names remove combining accents, collapse separators and fit the 160-character database limit. When a name cannot generate a slug, supply one explicitly. The destination slug index reserves each slug across the three statuses. Conflicting writes return 409, including concurrent creates.

Error responses follow `{ error: { code, message } }` with 400 for validation, 401 for invalid sessions, 403 for denied roles or CSRF, 404 for missing destinations, 409 for uniqueness or lifecycle conflicts, and 500 for unexpected failures.

## Lifecycle and audit

- Draft destinations can be published or archived.
- Published destinations can be unpublished to draft or archived.
- Archived destinations can be republished.
- Publishing requires a nonblank name and valid country code. A gallery and description are optional under the approved design.
- First publication sets `publishedAt`. The timestamp and slug are fixed from that point forward, including during unpublication and republication. Changing a name preserves the slug at every status.
- Unpublishing or archiving is blocked while a published hotel or tour package references the destination, including through a package itinerary. Draft, archived and historical inquiry relationships can remain attached. Repeated status requests and archived-to-draft requests return 409.

The destination service enforces lifecycle rules and maps known database conflicts. The repository applies the mutation and inserts one audit row in a short serializable transaction. A failed audit rolls back the mutation. Audit rows use entity type `DESTINATION`, the destination UUID, the acting administrator UUID and action `CREATE`, `UPDATE`, `PUBLISH`, `STATUS_CHANGE` for unpublication, or `ARCHIVE`. The database supplies the audit timestamp. Request IDs are nullable and the current HTTP stack does not assign one.

## Angular feature

The protected AdminLayout lazy-loads the list, details and shared create/edit form at `/destinations`, `/destinations/:id`, `/destinations/new` and `/destinations/:id/edit`. The typed service uses the existing admin API configuration and auth interceptor. The list persists filters, pagination and sorting in the URL and cancels superseded HTTP reads. The form retains edits on failed saves, guards navigation with unsaved changes and locks the slug once a publication timestamp exists. Both list and detail pages use the same status action component, shared confirmation dialog and toast service.

## Phase 6 media integration

Destination details expose the nullable `galleryId` for existing relationships. Phase 6 can attach an approved gallery through that foreign key. Store uploaded assets in `MediaAsset` and use ordered `GalleryItem` rows for gallery contents. Use the media management feature to authorize gallery attachment and handle asset visibility and alt text.

## Verification

Use `npm test` for the workspace unit and HTTP tests. Destination HTTP tests use a Prisma mock with transaction rollback and a real Express server. They exercise the existing authentication and CSRF middleware. Run the Phase 4 browser harness after building the admin and its UI fixture. The harness exercises the actual Angular destination routes against a browser-side HTTP fixture and saves Phase 5 screenshots under `docs/admin/screenshots/phase-5`.

One live smoke record was created on Neon `development`. UUID `e313b596-6ca7-479c-a363-a642956bd1b0`, slug `phase-5-dev-smoke-ca440def`, final status ARCHIVED. The API smoke test verified retrieval, update, filtered list, publication, archive and all four audit entries. The test session was revoked.
