# Public customer website

## Architecture and routes

The existing Angular website renders public HTML through Angular SSR and hydrates on the client. Routes are `/`, `/destinations`, `/packages`, `/hotels`, `/cars`, each catalogue's `/:slug` detail route, `/about`, `/contact`, `/privacy-policy`, and `/terms-and-conditions`. The website uses the shared catalogue contracts and Express JSON API. It has no database or media-provider credentials.

The shell provides mobile and desktop navigation, a skip link, and a footer. Catalogue views use reusable breadcrumbs, image cards, keyboard-operated galleries and a settings-aware contact action. Tailwind and shared CSS variables define the teal and gold theme. The homepage hero uses a local generated landscape image as decorative artwork. Listings and galleries use published catalogue images and show a neutral placeholder when images are absent.

## Public API

The unauthenticated GET endpoints are under `/api/v1/public`.

- `/home` returns up to four entries per catalogue. Packages, hotels and vehicles prioritize featured rows. Destinations use descending publication date. Slugs break ordering ties.
- `/settings` returns the approved presentation and contact fields, safe logo and social URLs, currency, and timezone. The API uses centralized brand defaults when no agency settings are supplied.
- `/destinations`, `/packages`, `/hotels`, and `/cars` return bounded, paginated catalogue cards.
- `/{catalogue}/:slug` returns an explicit detail DTO, or HTTP 404 when the record is unavailable.
- `/sitemap?kind={catalogue}&after={slug}` returns at most 1,000 eligible canonical paths and an optional continuation slug.

Lists accept `search`, `page`, `pageSize` and `sort`. The default page size is 12 and the maximum is 24. Sort values are `featured`, `name`, and `newest`. Packages and hotels add a published destination slug and category filter. Packages add `maxNights`. Vehicles add category code and `minSeats`. Search escapes PostgreSQL pattern metacharacters. Destination filter options include up to 100 published destinations in name order and retain an eligible selected destination outside those options. The URL stores filter values, editing search is debounced, navigation cancels superseded resolver requests, and changing a filter resets paging.

The public repository selects intended display fields and maps them to DTOs in `libs/shared/src/models/public-catalogue.ts`. Public images expose URL, dimensions and alternative text. Administrative IDs, media provider IDs, audit fields, session data, retention settings and credentials stay inside the backend. Read transactions provide a repeatable snapshot, a three-second statement timeout, a two-second transaction acquisition limit and a five-second transaction limit.

## Publication and prices

A record is public only if it is published and meets its relationship rules. Packages require at least one published destination and all assigned and itinerary destinations must be published. Hotels require a published destination. Only published rooms belonging to the selected published hotel appear. Vehicles require a published category. Home, detail, list, related content and sitemap use the same eligibility predicates. A hotel with no published room rates remains visible.

Money crosses the API as exact decimal strings. The website applies the stored package or vehicle rate basis and shows a stored package discount price when available. Hotel starting rates are the minimum eligible nightly rate within each currency. The website shows currencies independently and uses “Price on request” for absent rates. Gallery association order supplies the cover and alt-text overrides take precedence. Recognized ImageKit CDN URLs use width and quality transformations and responsive candidates. YouTube URLs become validated video identifiers and a click loads an embed from YouTube's privacy-enhanced domain. Map URLs are limited to recognized Google Maps HTTPS forms.

## SSR, SEO, and deployment

- `PUBLIC_SERVER_API_BASE` sets the server-side catalogue base URL, including `/api/v1/public`. It defaults to `http://127.0.0.1:3000/api/v1/public`.
- `PUBLIC_BROWSER_API_BASE` defaults to the same-origin `/api/v1/public` proxy. An explicit external browser API base must use HTTPS and allow the website origin in Express CORS. The proxy supports public GETs and forwards no client cookies or authorization headers.
- `PUBLIC_SITE_ORIGIN` is the canonical HTTPS origin. Set `NG_ALLOWED_HOSTS` for the deployed Angular SSR host where required by Angular host validation. Canonicals never derive from request Host headers.
- Indexing requires production mode, the explicit canonical origin, and `PUBLIC_INDEXING=true`. Preview defaults to a restrictive robots file and a noindex response header. Production `robots.txt` references the dynamically generated `sitemap.xml`. Legal placeholders stay noindex and outside the sitemap.
- SSR resolves page data before rendering, transfers the response to the client for hydration and applies document title, description, canonical, Open Graph and Twitter card metadata. Missing entries return 404. Backend failures render an unavailable state with 503. Website reads have a 5.5-second timeout and sitemap generation has a 12-second overall timeout.
- Catalogue JSON, SSR HTML and sitemaps use `Cache-Control: no-store`. Publication changes take effect on the next fresh request. The API has a per-process fixed window guard of 600 requests per immediate client and 6,000 total requests per minute. Deploy ingress limits by real visitor at the public website and API, enforce request-size and connection limits, and account for shared proxy addresses in capacity planning. Browser asset caching does not cache catalogue data.

## Business and Phase 11 requirements

Configure the real agency addresses, contact channels, logo, social links and production canonical origin before launch. The approved settings model has no about-description, business-hours, or legal-copy fields. About uses the configured agency name and tagline. The privacy and terms pages carry marked development placeholders pending agency-approved text.

The existing contact action component is the place to add a Phase 11 booking entry point for a selected catalogue kind and slug. Booking submission must perform its own availability, traveller count, price and publication validation. Phase 10 only displays catalogue prices and available configured contact channels.

## Verification and retained development records

Run the workspace lint, test and build scripts. With a built API and a migrated disposable loopback database named `tuktuk_test_*`, set `PUBLIC_TEST_DATABASE_URL` and run `npm run test:public:postgres -w api`. The integration suite checks public access, allowlists, nested publication, supported filters, exact prices, sitemap eligibility and immediate withdrawal.

Workspace lint, TypeScript compilation and production builds passed. The workspace suite passed 36 backend and 12 admin frontend tests. Disposable PostgreSQL passed 7 public API, 9 vehicle, 10 hotel and 8 package integration tests, plus 74 migration and constraint checks.

The SSR and browser fixture can be run with `node apps/website/tests/website.browser.mjs` from the workspace root after building the website. Set `WEBSITE_PLAYWRIGHT` to a local Playwright Core entry point and `WEBSITE_BROWSER` to a Chromium executable if they are not installed in the standard locations. The test serves deterministic JSON over loopback, checks the initial HTML independently of JavaScript, and then checks hydration, filters, navigation, keyboard gallery controls, focus, contrast and overflow in Edge. It passed at 360, 768, 1024 and 1440 px. Screenshots are in `docs/website/screenshots/phase-10`.

The production website starts at 336.33 kB raw and 94.46 kB estimated transfer size. Dedicated lazy chunks are 35.18 kB for listings, 12.52 kB for catalogue detail, 5.15 kB for the shell, 4.04 kB for the homepage and 3.78 kB for agency information. The admin initial bundle is 418.29 kB against its 500 kB warning budget.

The Neon development smoke test authenticated as the configured owner and verified the existing ImageKit development image over its CDN. The seeded category policy initializes categories as drafts. For development readiness, the smoke operation selected only `VAN`, verified it was a draft and had no published dependent vehicles, then set `status` and the first `publishedAt` and inserted a `VEHICLE_CATEGORY/PUBLISH` audit row in one serializable transaction. The approved schema enforced its normal constraints. That development category `42bb10ee-ceb3-4b36-b2a6-84b074cc03b8` remains PUBLISHED. A permanent category lifecycle workflow is outside Phase 10. A later category writer needs compatible protection against concurrent publication of dependent vehicles.

The smoke test used existing admin operations to publish all marked catalogue and room records, then verified anonymous API access, SSR details, exact rates, historical fixture exclusion and 404 responses after withdrawal. The test session was revoked. All five temporary records remain archived.

- Destination `a80b6a4e-312c-4f70-920b-3935a633c1cf` with slug `phase-10-dev-destination-38f34c27`.
- Tour package `ff7e8934-975e-4d46-b742-06dca1ed7b34` with slug `phase-10-dev-tour-38f34c27` and gallery `df027cb8-d62e-4861-bcec-81f4ab2c3a04`.
- Hotel `f9f4d38f-88a4-45d2-8725-5a923209a4a4` with slug `phase-10-dev-hotel-38f34c27` and gallery `9054a0d2-2870-40c5-abd2-4cdc0e2c9192`.
- Room `71e4980f-7687-4f99-9017-546132de4ab6` with slug `phase-10-dev-room-38f34c27` and gallery `5a66e0cb-0846-4db6-b0e6-8a25ea92bf22`.
- Vehicle `afb28804-d099-45c7-9a14-6c460abe2ba1` with slug `phase-10-dev-vehicle-38f34c27` and gallery `71f093f3-e28a-4040-992a-3fc9d5a41485`.

The catalogue records reuse development media `343a23d1-341e-456b-a456-4d39a4d5f44e`.
