# TukTuk production readiness

## Deployment model

MMR Tours and Travels is the first agency. Each agency uses the same versioned codebase with its own deployment, domain, Neon database, ImageKit configuration, signing secrets and administrator accounts. Keep one API process per agency for the first release. The public Angular SSR server and static admin SPA can share a private API behind an HTTPS reverse proxy.

The files in `deploy/` provide an example for a single Linux host with Nginx. Adapt the template to the chosen host and actual domain. The API and SSR server bind to loopback in production unless explicitly configured otherwise. Never expose the actual database connection strings, signing secrets, media credentials or bootstrap password in the repository, static Angular assets or deployment logs.

## Release preparation

- Use Node.js 24 LTS and a matching npm version. Build the same Git revision for each client.
- Run `npm ci`, `npm run lint`, `npm test`, `npm run build`, and `npm audit --omit=dev`.
- Run the local PostgreSQL release suite with `TEST_POSTGRES_ADMIN_URL` pointing to the `postgres` maintenance database of an isolated local PostgreSQL 17 server. The runner creates uniquely named disposable databases, applies all committed migrations with Prisma and runs the catalogue, booking, homepage, bootstrap and constraint tests. It removes only its own databases.
- For browser verification, install Chromium with `npx playwright-core install chromium` (include `--with-deps` on a compatible Linux CI runner), then run `npm run test:browser`. A local browser executable can be supplied through `WEBSITE_BROWSER`.
- The GitHub Actions release-check workflow runs these checks in isolation. It has read-only repository permissions and contains no deployment or production credentials.

## Initial client provisioning

Perform these steps on the chosen release host with the client-specific environment loaded by its secret manager or service configuration. The examples use placeholder domains only.

1. Create a dedicated Neon production database and separate ImageKit account or client-owned configuration. Configure a secure pooled `DATABASE_URL` and direct `DIRECT_URL`, HTTPS `WEBSITE_URL` and `ADMIN_URL`, unique JWT secrets, secure cookies, and the production ImageKit folder. Check the exact database target independently before running any mutation.
2. With the release dependencies installed, run `npm run db:deploy -w api`. This applies the existing reviewed migrations. Dev migration and reset commands are inappropriate for the production database.
3. Set the `BOOTSTRAP_*` values from `deploy/api.env.example` and execute `npm run db:bootstrap:production -w api`. This command requires production mode and a direct TLS database URL. It initializes the agency name, standard amenities, draft vehicle categories and the first OWNER. It refuses to add or replace an owner on an existing installation or to initialize a database already named for another client. It creates no sample trips, customers, or bookings. Re-running with the same agency and active owner preserves the existing password.
4. Remove bootstrap credentials from the runtime environment after successful provisioning. The API runtime needs only the pooled database credentials, while migrations and initial bootstrap use the direct connection.
5. Start the compiled API with `npm run start -w api` and compiled website with `npm run serve:ssr:website -w website`. Serve the built admin `apps/admin/dist/admin/browser` directory with SPA fallback. Load the two environment templates independently and keep secrets on the server.
6. Configure HTTPS and the reverse proxy using the example in `deploy/nginx/agency.conf.example`. Replace all domains, certificate paths, log paths, upstream ports and document roots. Check the config on the deployment host with `nginx -t` before enabling it. Enable automatic TLS renewal.
7. Verify the API on `/api/v1/health` for liveness and `/api/v1/ready` for database connectivity, a settings singleton, a homepage singleton and an active owner. The SSR process provides `/healthz` for internal liveness checks. Treat a readiness response of 503 as a failed release.
8. Confirm admin sign-in over HTTPS, the public website's canonical domain and published content, the public booking/inquiry flows with synthetic contact details, the owner-only management views, and sign-out. Confirm that public indexing stays disabled until the client accepts the site. Enable it using `PUBLIC_INDEXING=true` only for the approved domain.

The development seed stays disabled in production. Import approved catalogue items and photographs through the agency's administrator workflow after bootstrap. Development customer records, test bookings, unpublished fixtures, agency sessions, and development ImageKit asset IDs are excluded from the client release.

## Security and reliability

The production API validates HTTPS origins, PostgreSQL TLS connection configuration, cookie settings and ImageKit configuration. Its documentation endpoints are available in development. Runtime responses use no-store caching, and liveness and readiness return generic status information. The API and SSR servers implement graceful connection draining on termination. Public SSR pages retain no-store caching, while fingerprinted build assets can be cached immutably. Non-fingerprinted assets are revalidated.

The Nginx example uses same-origin API requests, replaces client-supplied forwarding headers, rate-limits login and public submissions, bounds request bodies and omits query strings from access logs. Express trusts forwarding addresses only when explicitly configured. The loopback configuration assumes Nginx is the only external ingress and both application ports are private. For a different ingress, validate the actual proxy addresses and configure equivalent limits.

Booking and inquiry idempotency and the API's application throttles remain process-local. Do not scale a client's API to multiple replicas until the idempotency and throttling strategy is reviewed. Ingress and application limits must both be verified on the actual deployment. Authentication session revocation persists in PostgreSQL.

Do not publish raw request bodies or query strings to monitoring systems. Restrict access to production logs, database credentials and provider accounts. Preserve the approved customer and booking history. Media deletion is OWNER-confirmed and uses a durable pending state with transactional association removal. If storage deletion fails, review and retry the pending asset through the media details page.

## Client release gates

| Gate | Required evidence |
| --- | --- |
| Agency identity | Client confirms name, website domain, logo and contact details. |
| Published commercial content | Client confirms packages, rates, room and vehicle availability, imagery rights, travel conditions, cancellation and refund terms. No demonstration or test content is publicly visible. |
| Privacy and terms | Agency reviews and approves the editable policy content, provides the appropriate privacy/grievance contact details, and defines applicable record retention and manual request handling. Automated erasure is a separate approved capability. |
| Isolated resources | Separate Neon and ImageKit credentials, production folder and unique JWT secrets verified for this agency. |
| Backups and recovery | Neon recovery retention enabled at an agreed plan, a tested restore to an isolated database and an independent media inventory/recovery process. |
| Deployment | TLS, private upstreams, reverse-proxy routing, trusted forwarding, cache policy and health probes tested on the chosen hosting platform. |
| Monitoring | Uptime and readiness alerts, API error and latency monitoring, database utilization, media storage usage, log retention and assigned incident contacts. |
| Acceptance | Representative desktop/mobile navigation, booking requests, tracking, inquiry management, media uploads and admin workflows verified using synthetic inputs. Test sessions revoked. |

Client-specific production credentials, domain, host and release approval are required before deployment. No production resources are created or changed by the readiness implementation. A separate staging run on the chosen infrastructure is required to validate proxy behavior, performance and recovery.

## Local verification results

- Workspace unit and contract tests, ESLint and all production builds passed.
- All eight disposable PostgreSQL suites passed using the repeatable local runner, including the initial migration constraints, five committed migrations applied by Prisma, first-owner bootstrap, catalogue and booking regressions, homepage publication and media deletion.
- The production-mode SSR browser suite and administrator content-management browser checks passed. Responsive checks included 360, 768, 1024 and 1440 pixel widths.
- The running development API reported HTTP 200 for health and database readiness. The development website liveness endpoint and admin sign-in page also returned HTTP 200.
- The production dependency audit reported zero known advisories after patching semver 7. The full dependency audit still reported 17 moderate and one high build-tool findings. A non-forced audit fix was attempted and refused by npm because the proposed resolution had an Angular ESLint peer dependency conflict. Several fixes require a major Angular tooling upgrade. Clean-install dry-run verification and the installed-toolchain checks passed. Review the outstanding build-tool findings before accepting the release and build in an isolated, trusted CI environment. Do not expose development servers or build tools as public production services.
- GitHub-hosted CI and the Nginx example have not been executed on the eventual hosting platform. The release configuration is prepared for adaptation and staging verification.

References for the configuration and migration strategy are [Express reverse proxies](https://expressjs.com/guide/behind-proxies/), [Prisma production migrations](https://www.prisma.io/docs/cli/v7/migrate/deploy) and [Angular SSR allowed hosts](https://v21.angular.dev/api/ssr/node/AngularNodeAppEngine).
