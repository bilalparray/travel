# TukTuk

A travel agency monorepo with an Angular SSR website, a standalone Angular admin SPA, an Express API and a shared TypeScript package.

## Local setup

Use Node.js 24 LTS and npm 10 or newer. From the repository root:

```powershell
npm ci
if (-not (Test-Path apps/api/.env)) { Copy-Item apps/api/.env.example apps/api/.env }
# Configure DATABASE_URL and the two JWT secrets in apps/api/.env before starting.
npm run dev
```

On Windows, you can also double-click `run-all.cmd` or run `.\run-all.cmd` to start all three apps in one terminal.

The website runs at http://localhost:4200, admin at http://localhost:4201, and API at http://localhost:3000. Check http://localhost:3000/api/v1/health for process liveness or open http://localhost:3000/api/v1/docs for API documentation. Sign in with the seeded administrator at http://localhost:4201/login.

After building, run `npm run serve:ssr:website -w website` to check the compiled website on port 4200. For future hosting, set Angular's `NG_ALLOWED_HOSTS` environment variable to the comma-separated hostnames that should serve SSR.

| Script                                              | Purpose                                                                               |
| --------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `npm run dev`                                       | Build and watch the shared package and run all three apps.                            |
| `npm run dev:website`, `dev:admin`, `dev:api`       | Run one application.                                                                  |
| `npm run build`                                     | Build the shared library and all three apps.                                          |
| `npm run build:website`, `build:admin`, `build:api` | Build one application and its shared dependency.                                      |
| `npm run lint`                                      | Run ESLint across the monorepo.                                                       |
| `npm run format`                                    | Apply Prettier formatting.                                                            |
| `npm run test`                                      | Run the API and Angular administrator authentication tests.                           |
| `npm run db:generate`                               | Generate the Prisma client locally without a database connection.                     |
| `npm run db:migrate`                                | Create and apply migrations to the configured development database once models exist. |
| `npm run db:studio`                                 | Open Prisma Studio for the configured database.                                       |

## Architecture

- `apps/website` contains request-time SSR, the public layout, lazy-loaded features and SEO metadata.
- `apps/admin` contains a client-rendered standalone Angular app with PrimeNG and lazy-loaded features.
- `apps/api` is a modular monolith. Controllers handle HTTP, services hold business rules, repositories own persistence, and Zod validates module inputs.
- `libs/shared` exports fallback branding and provides space for shared contracts and utilities.
- `docs`, `scripts`, and `.github/workflows` reserve space for project documentation, tooling, and CI.

Angular features place route entry points in `<feature>.routes.ts` and group implementation under `pages`, `components`, `services`, and `models`. API modules use domain-prefixed `.routes.ts`, `.controller.ts`, `.service.ts`, `.repository.ts`, `.validation.ts`, and `.types.ts` files as functionality is added.

Edit `libs/shared/src/config/brand.config.ts` for fallback branding. Both Angular apps consume it through an injection token so a later settings feature can supply database-backed branding before initial rendering.

## Database and integrations

For local PostgreSQL, set `DATABASE_URL` and optionally `DIRECT_URL` in `apps/api/.env`. For future Neon use, configure the pooled runtime URL as `DATABASE_URL` and the direct Prisma CLI URL as `DIRECT_URL`. Generate the client before first using the Prisma adapter. Point `db:migrate` at a development database you intend to modify.

## Administrator authentication

Set distinct, randomly generated JWT access and refresh secrets of at least 32 characters in the API environment. Access JWTs expire after 15 minutes and refresh sessions have an absolute seven-day lifetime by default. See `apps/api/.env.example` for the issuer, audience, lifetime, origin, and cookie settings.

The admin SPA defaults to same-origin `/api/v1`. The Angular development server proxies it to port 3000. In production, route the same path to Express or set a `tuktuk-admin-api` meta tag in the admin HTML with the full HTTPS API base URL, including `/api/v1`. Set `AUTH_ALLOWED_ORIGINS` to the exact HTTPS admin origin. Same-site HTTPS subdomains work with the default `Lax` policy.

The login rate limiter runs per API process using the socket peer IP. Production deployments behind a reverse proxy or across multiple API instances should enforce a shared client-aware limit at the ingress. Keep real environment files out of Git.

## Production deployments

For step-by-step client provisioning and manual production deployment, see [README.production.md](README.production.md).

Each agency uses an isolated deployment from this shared source. Follow [the production readiness and deployment guide](docs/production-readiness.md) and the example configuration in [deploy](deploy/). Run `npm run test:postgres` with an isolated local PostgreSQL server and `npm run test:browser` for release checks. The production bootstrap and migration commands are separate from development seeding.

ImageKit credentials belong in the API environment. Store YouTube video IDs for embeds when the media feature is implemented. Hostinger Unlimited and Neon are the intended hosting targets.
