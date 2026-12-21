# Guest reviews

Guests can submit a display name, a one-to-five-star rating and written feedback on `/reviews`. The footer links to this page. Reviews are agency-wide and guest-submitted, without verified-booking claims. The form explains that approved feedback and display names become public.

The homepage includes a What our guests say section displaying up to three most recent approved reviews, a View all reviews link and a Write a review link directly to the form. When there are no approved reviews, the invitation to submit feedback remains visible. Reviews are included in the existing SSR homepage response, and the database tests verify that pending and hidden reviews are excluded. Browser checks cover the review cards and navigation at 360, 768, 1024 and 1440 px using temporary browser fixtures.

Owners manage reviews at `/reviews` in the administrator application, under Guest reviews. They can search, filter and paginate reviews, approve pending or hidden feedback, and hide feedback. Only approved records appear publicly. No sample reviews are seeded.

## API

- `GET /api/v1/public/reviews` returns a paginated approved-review list.
- `POST /api/v1/public/reviews` accepts the display name, rating and comment with a UUID `Idempotency-Key` header. It returns only a receipt.
- `GET /api/v1/admin/reviews` requires an active OWNER session.
- `PATCH /api/v1/admin/reviews/:id` requires OWNER access, CSRF protection and the current `updatedAt` value. Moderation and its metadata-only audit entry commit together.

The approved additive migration `20261221000000_agency_reviews` creates the review table and status enum and permits review moderation audit entries. The existing migrations are preserved. The migration was applied successfully to the verified Neon development endpoint only. Public submission is rate-limited, bounded and idempotent. Public output excludes moderation status and the submission key.

## Verification

- All 54 workspace tests passed.
- All disposable PostgreSQL suites passed, including the new review test for invalid ratings, concurrent retries, conflicting keys, moderation, public field protection, OWNER access, CSRF, stale updates and audit recording.
- Workspace lint passed. API, website and administrator production builds passed.
- Website initial bundle 351.97 kB. Administrator initial bundle 426.33 kB.
- Live development API returned an empty approved-review list and the review submission page rendered through SSR. No synthetic review has been published or inserted into live development.
- Headless Edge verified inline validation, rating selection, submission acknowledgement with an intercepted response, and no horizontal overflow at 360, 768, 1024 and 1440 px. Live administrator UI interaction was not exercised; protected moderation APIs passed the disposable database tests.

Production deployment requires the approved migration as part of the normal release process. Review moderation should confirm that public text is appropriate and does not contain private information. Client-specific privacy policy wording should cover public reviews.
