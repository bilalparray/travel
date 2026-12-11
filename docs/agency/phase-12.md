# TukTuk Phase 12

## Inquiry management

The Contact page renders a reactive inquiry form with inline validation, a privacy-policy link, pending and receipt states, and a manual retry. It accepts a name, message, optional subject, and at least one of an international phone number or email. The form sends general inquiries. The approved general inquiry model has no service-interest field. Existing custom-trip records remain intact.

The API accepts strict JSON of up to 8 KiB. Browser requests with an Origin must match the website origin. Each API process allows eight attempts per peer IP and 120 attempts overall per minute, with at most 12 distinct active submissions. The website forwards the idempotency token through the same-origin SSR endpoint. Requests with the same token and normalized payload share a result for ten minutes within one process. Changing the payload with the same token returns a conflict. Restarting the process, retrying after expiry, or reaching another replica can create a separate inquiry. Forwarded traffic shares a peer bucket unless deployment provides a trusted client identity. A successful public response contains only `{ "received": true }`.

Owners can search inquiries, filter by status and inclusive UTC dates, sort and paginate. Inquiry details show the original contact and message. Assisted entries can link a trusted active customer selected from that customer's profile. Owners can add notes and move NEW to CONTACTED or CLOSED, or CONTACTED to CLOSED. CLOSED is terminal and records a closure timestamp. Contact links open the owner's phone, email, or WhatsApp application for manual use.

## Customer management

Owners can search customers by name, phone, or email, sort and paginate the directory, edit an active profile, and browse paginated booking and inquiry history on the profile. History links open the associated records directly.

Contact normalization reuses Phase 11's international phone and lowercase email rules. Anonymous submissions create distinct profiles, including when they provide the same phone. An assisted inquiry reuses a record only when the owner supplies its active UUID. Contact updates change only the selected profile. The original contact snapshots, booking amounts, confirmed details, booking references and relationship IDs stay intact. Archived and anonymized profiles are read-only. Retention, anonymization and erasure remain deferred.

## Agency settings and branding

Settings edit the seeded singleton. The admin interface provides General, Branding, Contact information, Website and social media, and Preferences sections. Select or upload a logo using the existing ImageKit library, preview it, then save the association. Removing the association clears the legacy logo URL and retains the media asset. The API validates HTTPS URLs without embedded credentials, international phone and WhatsApp numbers, and email formats.

The business website URL remains an admin-only field under the existing public settings policy.

Currency and timezone are displayed read-only. The seeded defaults are INR and Asia/Kolkata. The approved schema has no dedicated agency description, about copy, business hours, or arbitrary social-link collection. The About page uses the agency name, full name and tagline.

The website's existing settings API powers the header, footer, About and Contact pages, and the existing SEO resolvers. The footer and Contact page show configured contact and social links. The admin sidebar uses the same public branding payload and refreshes after a settings save. Brand defaults cover unavailable settings. Website clients load current settings on a new page request. The public contract already provides normalized phone and WhatsApp fields for Phase 13.

## Database fields

| Model | Fields used |
| --- | --- |
| `Inquiry` | `id`, `kind`, `status`, `source`, `customerId`, `contactName`, `contactEmail`, `contactPhone`, `subject`, `message`, `internalAdminNotes`, `anonymizedAt`, `closedAt`, `createdAt`, `updatedAt`; the existing `customTrip` relation is read on details |
| `Customer` | `id`, `fullName`, `phone`, `email`, `archivedAt`, `anonymizedAt`, `createdAt`, `updatedAt`; associated inquiries and bookings use their existing customer IDs |
| `Booking` | `id`, `reference`, `type`, `status`, `customerId`, `createdAt` for read-only history |
| `AgencySettings` | `id`, `singleton`, `name`, `fullName`, `tagline`, `logoMediaId`, `logoUrl`, `email`, `phone`, `whatsapp`, `address`, `websiteUrl`, `facebookUrl`, `instagramUrl`, `youtubeUrl`, `defaultCurrency`, `defaultTimezone`, `updatedByAdminId`, `updatedAt`; the existing public projection also reads `faviconUrl` |
| `MediaAsset` | `id`, `url`, `mimeType` for settings, plus the safe image projection used by the public catalogue |
| `VehicleCategoryRecord` | `id`, `status`, `publishedAt`, with `Car.vehicleCategoryId` and `Car.status` determining publication dependencies |
| `AuditLog` | `entityType`, `entityId`, `action`, `actorAdminId`, generated ID and timestamp |

## API

Paths are relative to `/api/v1`.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/public/inquiries` | Submit a general inquiry with an `Idempotency-Key` UUID |
| GET | `/public/settings` | Public branding and business contact projection |
| GET, POST | `/admin/inquiries` | Search, list, and create assisted inquiries |
| GET, PATCH | `/admin/inquiries/:id` | Show details and save status or notes |
| GET | `/admin/customers` | Search and list customers |
| GET, PATCH | `/admin/customers/:id` | View and edit a customer profile |
| GET | `/admin/customers/:id/bookings` | Paginated booking history |
| GET | `/admin/customers/:id/inquiries` | Paginated inquiry history |
| GET, PATCH | `/admin/settings` | Read or update the seeded singleton |
| GET | `/admin/cars/categories` | Existing category list and statuses |
| PATCH | `/admin/vehicle-categories/:id/status` | Publish or withdraw a seeded category |

Listing endpoints use `page`, `pageSize`, `search`, `sort`, and `direction` as applicable. Inquiry lists also support `status`, `from`, and `to`. History endpoints use `page` and `pageSize`. Record updates include the returned `updatedAt`; concurrent writes return `409 STALE_UPDATE`.

### Vehicle category publication

1. With an owner session, read `GET /api/v1/admin/cars/categories` and select the seeded category ID. Category management is an API workflow.
2. Send `PATCH /api/v1/admin/vehicle-categories/:id/status` using the active owner session, allowed admin Origin, `Content-Type: application/json`, and `X-TukTuk-CSRF: 1`. Use `{"status":"PUBLISHED"}` to publish or `{"status":"DRAFT"}` to withdraw.
3. A category referenced by a published car rejects withdrawal. Withdraw or move those cars through the normal car workflow first, then retry. The category operation preserves its original publication timestamp and serializes with car writes. Archived categories cannot be changed by this endpoint.

## Authorization and privacy

Inquiry and customer APIs and admin navigation are OWNER-only. Settings administration also requires OWNER. Private responses use no-store, writes require the existing session and CSRF middleware, and profile and inquiry requests validate fields strictly. Business mutations and applicable metadata-only audit entries commit together. Audit rows contain record IDs and operation metadata. Public settings use an explicit projection, and public inquiry receipts contain no identifiers or contact fields.

## Files

- API implementation in `apps/api/src/modules/agency/agency.{routes,service,validation}.ts`, API application and server wiring, and shared booking contact validators.
- Shared contracts in `libs/shared/src/models/agency.ts` and the shared barrel.
- Admin pages in `apps/admin/src/app/features/agency/`, route and role navigation wiring, sidebar branding and the public branding service, and shared API feedback.
- Website integration in `apps/website/src/app/features/information/`, `core/public-api.ts`, the header and footer, and the SSR public POST forwarder.
- Tests in `apps/api/tests/agency.postgres-cases.mjs` via the disposable booking suite, `apps/admin/tests/admin-ui.test.ts`, `apps/admin/tests/bookings.browser.mjs`, and `apps/website/tests/website.browser.mjs`.

## Verification

| Check | Result |
| --- | --- |
| Workspace ESLint | Passed |
| TypeScript | Shared and API compiled, and admin and website passed their Angular builds and standalone TypeScript checks |
| Production builds | API, Angular admin, and Angular SSR website passed |
| Workspace suites | 48 passed, including 36 API and 12 admin tests |
| Disposable PostgreSQL | 129 passed, including 7 new Phase 12 cases, 14 booking and tracking regressions, 34 public and admin catalogue cases, and 74 migration constraints |
| Headless Edge | Website SSR, hydration, booking, tracking and inquiry submission passed. Admin booking and Phase 12 workflows passed. Layout checks covered 360, 768, 1024 and 1440 px, with both admin themes |
| Schema check | The Prisma schema and migrations match HEAD |

The disposable booking suite includes Phase 12 and runs with `npm run test:bookings:postgres -w api` after the API build. Set `BOOKING_TEST_DATABASE_URL` to a migrated disposable loopback database named `tuktuk_test_*`. The new cases verify validation, duplicate requests, identity handling, inquiry list and state changes, customer history and original snapshot preservation, singleton and public settings protection, concurrent edits, role and CSRF enforcement, audit rollback, and vehicle category dependencies.

| Initial browser bundle | Raw | Estimated transfer | Warning budget |
| --- | --- | --- | --- |
| Website | 339.43 kB | 95.48 kB | 500 kB |
| Admin | 423.36 kB | 118.57 kB | 500 kB |

### Browser screenshots

- Contact form at [360 px](screenshots/contact-360.png) and [1440 px](screenshots/contact-1440.png).
- Inquiry list at [360 px](screenshots/inquiries-360.png).
- Customer profile at [1440 px in dark mode](screenshots/customer-profile-dark-1440.png).
- Agency settings at [360 px](screenshots/settings-360.png) and [1440 px in dark mode](screenshots/settings-dark-1440.png).

The booking browser regressions also refreshed existing captures under `docs/bookings/screenshots`.

## Live Neon development

The live smoke test submitted the same anonymous inquiry token twice, verified a single record and a minimal receipt, and updated the inquiry from NEW through CONTACTED to CLOSED. It checked the inquiry's customer history, reused an existing synthetic booking customer, temporarily edited the customer contact, and compared the persisted booking with its pre-edit snapshot. It changed the agency name, phone, WhatsApp and email, checked the public API, and verified owner audit records. Original customer and settings values were restored and the test session was revoked. Update timestamps and metadata-only audit entries reflect the test and restoration.

| Retained synthetic record | ID |
| --- | --- |
| Closed inquiry | `c0421f82-938b-4538-b925-5875bdb63cf7` |
| Inquiry customer | `a74d5e6d-4f08-42a2-b989-919feb007f10` |

No production operation or outbound contact was performed.

## Remaining scope

The inquiry form links to the existing privacy-policy route. That route still contains the development placeholder pending agency-approved policy copy. Inquiry idempotency remains process-local. Currency and timezone remain read-only, and agency description and business hours await approved fields if needed. Phase 13 work has not started.

