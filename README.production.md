# Manual production deployment — MMR Tours and Travels

Use this guide for the first client deployment and repeat it for future agencies with their own accounts, databases, credentials and domains. All clients share the TukTuk source repository. This is a manual runbook for an Ubuntu Linux VPS with Nginx, two Node.js processes and a static Angular admin app. Run the steps in order after the client authorizes the production release.

## 1. Purchase and provision client resources

| Resource | Owner | Action |
| --- | --- | --- |
| Domain | MMR | Register the client's chosen domain and enable renewal. |
| Hosting | MMR | Provision a Hostinger VPS with Ubuntu, SSH and administrative access for the deployment. |
| Neon | MMR | Create a dedicated production project and PostgreSQL database. |
| ImageKit | MMR | Create a dedicated media account and copy its server API credentials and URL endpoint. |
| Source code | Your development team | Grant deployment access to the single shared private repository using a narrowly scoped deploy key or equivalent authorization. |

Enable MFA where available, record ownership and renewal dates, and keep recovery credentials in the client's password manager. The client can grant you delegated access for maintenance.

If the client is considering Hostinger Unlimited, its managed Node.js web-app hosting is available. The current repository's deployment template requires two independent Node processes, private API routing, a static admin frontend, reverse-proxy configuration and rate limits. Confirm that the managed plan can support those requirements and complete a staging deployment before relying on it. The VPS procedure below matches the existing configuration. A managed-hosting adaptation has not been validated for this project. [Hostinger Node.js hosting options](https://www.hostinger.com/support/node-js-hosting-options-at-hostinger/) · [Hostinger managed deployment](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/)

## 2. Decide the production URLs

Replace every example in this guide with the client's actual domain. The following are reserved example addresses.

| Service | Example |
| --- | --- |
| Public website | `https://mmr.example.test` |
| Admin portal | `https://admin.mmr.example.test` |
| Public API | `https://mmr.example.test/api/v1/public` |
| Admin API | `https://admin.mmr.example.test/api/v1` |
| Internal API | `http://127.0.0.1:3000` |
| Internal SSR server | `http://127.0.0.1:4200` |

In the domain's DNS console, create or update A records for `@` and `admin` to the VPS public IPv4 address. Configure AAAA records only if IPv6 is working. Add `www` only if the corresponding HTTPS certificate and canonical redirect are configured. Preserve existing mail-related DNS records such as MX and TXT. Verify both intended hostnames resolve to the VPS before issuing certificates.

## 3. Prepare a release locally

From the repository root on your development computer, select and record the exact reviewed Git revision. Install Node.js 24 LTS and npm 10 or newer.

```powershell
git rev-parse HEAD
npm ci
npm run lint
npm test
npm run build
npm audit --omit=dev
```

Run the PostgreSQL suite against an isolated local PostgreSQL service, and the browser suite. The PostgreSQL connection must point at a disposable local test server. These checks belong in development or CI.

```powershell
$env:TEST_POSTGRES_ADMIN_URL = 'postgresql://local_test_user:LOCAL_TEST_PASSWORD@127.0.0.1:5432/postgres'
npm run test:postgres
npx playwright-core install chromium
npm run test:browser
```

Check the release contains all approved migrations, including external media links and agency reviews. Build from the checked-in lockfile. Commit reviewed source changes to the shared repository before deployment. Do not package `.env` files, development media credentials, `node_modules`, local test databases or customer exports.

## 4. Prepare the VPS

In Hostinger hPanel, open the VPS console or connect from your terminal using the client's provisioned SSH account. Use a dedicated unprivileged deployment user with sudo access and an SSH key. Confirm SSH access before changing firewall rules. [Hostinger VPS SSH guide](https://www.hostinger.com/support/5723772-how-to-connect-to-your-vps-via-ssh-at-hostinger/)

Run the following Linux commands as the deployment user. In the service examples below, replace `deploy` with that user's actual Linux username.

```bash
sudo apt update
sudo apt upgrade
sudo apt install git nginx certbot python3-certbot-nginx curl
sudo mkdir -p /srv/tuktuk /etc/tuktuk
sudo chown "$(id -un):$(id -gn)" /srv/tuktuk
```

Install Node.js 24 LTS using the Linux instructions from [nodejs.org](https://nodejs.org/en/download). Ensure the API service user can execute the installed Node binary.

```bash
node --version
npm --version
command -v node
```

Allow the configured SSH port and TCP ports 80 and 443 through the VPS firewall. Keep 3000 and 4200 private. Configure automated operating-system security updates and verify backup access. If Nginx is already serving another site, adapt the configuration without replacing unrelated site definitions.

Clone the private repository into the empty release directory using your authorized repository access. Replace the example repository URL and release revision.

```bash
git clone git@github.com:YOUR_ORG/YOUR_PRIVATE_REPOSITORY.git /srv/tuktuk
cd /srv/tuktuk
git checkout REVIEWED_RELEASE_REVISION
npm ci --include=dev
npm run build
```

Expected outputs are `apps/api/dist/server.js`, `apps/website/dist/website/server/server.mjs` and `apps/admin/dist/admin/browser/index.html`. Build-time dependencies are needed for Prisma CLI and initial bootstrap. The production processes run compiled code.

## 5. Create the production Neon database

In the client's Neon account, create a dedicated project for MMR production, select a suitable region and create a database with a restricted project role. Set an appropriate backup and recovery retention plan. Keep production separate from development.

Open the Neon connection dialog and copy the pooled connection string for `DATABASE_URL` and the direct connection string for `DIRECT_URL`. Both must use TLS, with `sslmode=require` or stronger. Verify the project name, branch, database name and endpoint before any migration. [Neon secure connections](https://neon.com/docs/connect/connect-securely)

## 6. Configure ImageKit

In the client's ImageKit dashboard, record the private API key and URL endpoint, for example `https://ik.imagekit.io/CLIENT_IMAGEKIT_ID`. The server needs permission to upload and delete managed media. The private key stays with the API. [ImageKit API keys](https://imagekit.io/docs/api-keys)

Set the production folder to `/mmr/production`. Upload licensed, client-approved imagery using the admin Media Library once the application is running. The application also supports external HTTPS images, including suitable image links where publication rights allow their use.

## 7. Create production environment files

From `/srv/tuktuk`, create restricted files outside the repository. Replace `deploy` with the user's actual name. Use the group returned by `id -gn` if it differs from the username.

```bash
sudo install -m 640 -o root -g "$(id -gn)" deploy/api.env.example /etc/tuktuk/mmr-api.env
sudo install -m 640 -o root -g "$(id -gn)" deploy/website.env.example /etc/tuktuk/mmr-website.env
sudoedit /etc/tuktuk/mmr-api.env
sudoedit /etc/tuktuk/mmr-website.env
```

Generate two distinct JWT secrets, storing them securely and pasting one into each corresponding field.

```bash
openssl rand -hex 48
openssl rand -hex 48
```

API file `/etc/tuktuk/mmr-api.env` (replace placeholder values). Leave `DIRECT_URL` and `BOOTSTRAP_*` out of the persistent runtime file. They will be provided temporarily in the next step.

```dotenv
NODE_ENV=production
PORT=3000
HOST=127.0.0.1
TRUSTED_PROXIES=loopback
DATABASE_URL='PASTE_CLIENT_POOLED_TLS_CONNECTION'
WEBSITE_URL=https://mmr.example.test
ADMIN_URL=https://admin.mmr.example.test
AUTH_ALLOWED_ORIGINS=https://admin.mmr.example.test
AUTH_COOKIE_SECURE=true
AUTH_COOKIE_SAME_SITE=lax
JWT_ACCESS_SECRET=PASTE_FIRST_GENERATED_SECRET
JWT_REFRESH_SECRET=PASTE_SECOND_GENERATED_SECRET
JWT_ISSUER=tuktuk-agency-api
JWT_AUDIENCE=tuktuk-agency-admin
IMAGEKIT_PRIVATE_KEY=PASTE_CLIENT_PRIVATE_KEY
IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/CLIENT_IMAGEKIT_ID
IMAGEKIT_FOLDER=/mmr/production
```

Website file `/etc/tuktuk/mmr-website.env`:

```dotenv
NODE_ENV=production
HOST=127.0.0.1
PORT=4200
PUBLIC_SITE_ORIGIN=https://mmr.example.test
PUBLIC_SERVER_API_BASE=http://127.0.0.1:3000/api/v1/public
PUBLIC_BROWSER_API_BASE=/api/v1/public
NG_ALLOWED_HOSTS=mmr.example.test,127.0.0.1,localhost
PUBLIC_INDEXING=false
```

Use single quotes around secret values containing shell metacharacters, such as `&` in connection strings, and ensure passwords don't contain unescaped quotes in shell-sourced files. Keep the files readable only by the administrator and deployment group. The samples use separate files because the API and SSR server require different ports and settings. The admin application uses same-origin `/api/v1` through Nginx and needs no database or media secrets.

## 8. Apply migrations and initialize the first Owner

Create a separate temporary release environment file with restricted permissions. Use the actual direct connection string, real approved owner email and a unique password of at least 16 characters.

```bash
sudo install -m 640 -o root -g "$(id -gn)" /dev/null /etc/tuktuk/mmr-bootstrap.env
sudoedit /etc/tuktuk/mmr-bootstrap.env
```

```dotenv
DIRECT_URL='PASTE_CLIENT_DIRECT_TLS_CONNECTION'
BOOTSTRAP_AGENCY_NAME='MMR Tours'
BOOTSTRAP_AGENCY_FULL_NAME='MMR Tours and Travels'
BOOTSTRAP_OWNER_EMAIL='OWNER_EMAIL_FROM_CLIENT'
BOOTSTRAP_OWNER_NAME='OWNER_NAME_FROM_CLIENT'
BOOTSTRAP_OWNER_PASSWORD='STRONG_UNIQUE_OWNER_PASSWORD'
```

Confirm the production database target and client authorization again. Run these commands in a subshell so temporary environment variables are discarded when it exits. Stop if migration status or deployment fails.

```bash
cd /srv/tuktuk
(
  set -e
  set -a
  . /etc/tuktuk/mmr-api.env
  . /etc/tuktuk/mmr-bootstrap.env
  set +a
  npm run db:deploy -w api
  npm exec -w api -- prisma migrate status
  npm run db:bootstrap:production -w api
)
```

The bootstrap creates the agency settings, homepage settings, reference data and first OWNER. It creates no sample catalogue items, bookings, customers or reviews. An existing owner password is preserved on a compatible rerun. Use the reviewed migrations via `migrate deploy`. Development commands such as `migrate dev`, `db push`, the development seed and resets are prohibited for production.

After successful bootstrap, securely remove the temporary bootstrap file and unset any manually exported bootstrap credentials. Retain direct database credentials only in the client password manager for future releases. Store the initial admin login securely and share it with the authorized client owner.

## 9. Start the API and SSR website as services

Use systemd so the applications restart automatically after a reboot. Replace `deploy` and `/usr/bin/node` with the actual deployment user and absolute path from `command -v node`. Verify the user can read the environment files and execute Node.

Create `/etc/systemd/system/mmr-api.service` using `sudoedit`:

```ini
[Unit]
Description=MMR travel API
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=deploy
WorkingDirectory=/srv/tuktuk/apps/api
EnvironmentFile=/etc/tuktuk/mmr-api.env
ExecStart=/usr/bin/node /srv/tuktuk/apps/api/dist/server.js
Restart=on-failure
RestartSec=5
TimeoutStopSec=40

[Install]
WantedBy=multi-user.target
```

Create `/etc/systemd/system/mmr-website.service`:

```ini
[Unit]
Description=MMR travel public website
After=network-online.target mmr-api.service
Wants=network-online.target mmr-api.service

[Service]
Type=simple
User=deploy
WorkingDirectory=/srv/tuktuk/apps/website
EnvironmentFile=/etc/tuktuk/mmr-website.env
ExecStart=/usr/bin/node /srv/tuktuk/apps/website/dist/website/server/server.mjs
Restart=on-failure
RestartSec=5
TimeoutStopSec=40

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now mmr-api mmr-website
sudo systemctl status mmr-api mmr-website --no-pager
curl -fsS http://127.0.0.1:3000/api/v1/health
curl -fsS http://127.0.0.1:3000/api/v1/ready
curl -fsS http://127.0.0.1:4200/healthz
```

All three checks must succeed. API readiness also verifies database connectivity and initialized settings and owner records. Inspect failures with `sudo journalctl -u mmr-api -u mmr-website -n 100 --no-pager`. Restrict log access and avoid sharing logs containing secrets.

## 10. Configure HTTPS and Nginx

Create a temporary HTTP-only Nginx site using actual DNS hostnames. This permits certificate issuance before the production HTTPS configuration references certificate files. Example `/etc/nginx/sites-available/mmr.conf`:

```nginx
server {
    listen 80;
    server_name mmr.example.test admin.mmr.example.test;
    location / { return 404; }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/mmr.conf /etc/nginx/sites-enabled/mmr.conf
sudo nginx -t
sudo systemctl reload nginx
```

Issue a certificate using the actual hostnames and a client-controlled contact email when prompted. Both domains must publicly resolve to this host.

```bash
sudo certbot certonly --nginx --cert-name mmr-travel -d mmr.example.test -d admin.mmr.example.test
sudo certbot certificates
```

Open the repository's `deploy/nginx/agency.conf.example`. Copy its contents into the existing `/etc/nginx/sites-available/mmr.conf` through `sudoedit`. Replace:

- `travel.example.test` with the actual website hostname.
- `admin.example.test` with the actual admin hostname.
- Both certificate paths with the `fullchain.pem` and `privkey.pem` paths reported by Certbot (typically under `/etc/letsencrypt/live/mmr-travel/`).
- Admin document root and upstream ports if the release location or process configuration differs.
- Log paths and rate-limit zone names if hosting other agency deployments on the same VPS.

The template sends browser booking, inquiry and review submissions directly to the API, provides ingress throttling and request-size limits, serves SSR publicly, and delivers the admin SPA with deep-link fallback. Ensure the Nginx worker can traverse the release directory and read the compiled admin files. The API remains on loopback.

```bash
sudo nginx -t
sudo systemctl reload nginx
sudo certbot renew --dry-run
```

Verify automatic certificate renewal and the expected HTTP-to-HTTPS redirects. Check both public hostnames from another network. Confirm ports 3000 and 4200 are inaccessible externally. The production template intentionally exposes only public API routes through the website hostname, and routes admin API requests through the admin hostname.

## 11. Configure MMR content in the admin portal

Sign in at the real admin HTTPS URL using the bootstrapped OWNER credentials. Complete the following with information and files approved by the client.

- Agency Settings — real name, logo, tagline, description, About, phone, WhatsApp, email, office address, business hours and social links.
- Website content — privacy policy, terms and conditions, footer and contact-section copy, banners, videos, gallery, benefits, FAQs and homepage section settings.
- Catalogue — Kashmir destinations, packages with itineraries, prices, inclusions and exclusions, hotels with rooms and rates, supported vehicle categories and rental vehicles. Publish only complete, verified offerings.
- Media — approved ImageKit images or authorized external image URLs.
- Guest reviews — moderate submitted reviews. Only genuine approved feedback appears on the homepage and reviews page.

The development database and its images are excluded from production provisioning. If approved catalogue information exists in development, migrate only client-approved content through a separately reviewed catalogue import or the admin UI. Preserve the client's actual commercial terms and remove demonstrative content before public launch.

## 12. Manual launch acceptance checklist

Keep public indexing disabled while checking the live installation.

- [ ] Visit the public and admin HTTPS URLs, including refreshes on deep routes.
- [ ] Confirm correct branding, logo, footer and every enabled contact action.
- [ ] Verify homepage, destination, package, hotel and rental pages show approved content.
- [ ] Verify responsive layouts at phone, tablet and desktop widths.
- [ ] Verify a clearly identified synthetic inquiry and booking, booking tracking, and admin processing with permission from the client. Record retained test records and keep synthetic contact information distinguishable.
- [ ] Submit a clearly identified test review, check that it stays pending, approve it temporarily to verify homepage rendering, then hide it before launch. Retain the record privately if needed for the test report.
- [ ] Check media upload, media selection, external image links and published images with a designated test asset.
- [ ] Test login, logout, role enforcement and secure cookies; revoke test sessions.
- [ ] Check direct API access through the intended hostname, and internal liveness/readiness endpoints on the server.
- [ ] Verify TLS, DNS, external firewall rules, internal process restart, certificate renewal and rate limits.
- [ ] Obtain client approval for business content, public policies and commercial rates.
- [ ] Verify backups and restore to an isolated environment, set uptime/readiness alerts and assign maintenance contacts.

Do not initiate real calls or send unsolicited messages during test flows. Check the generated destinations of Call and WhatsApp actions instead.

After acceptance, edit `/etc/tuktuk/mmr-website.env`, set `PUBLIC_INDEXING=true` and run `sudo systemctl restart mmr-website`. Check `/robots.txt`, `/sitemap.xml`, canonical links and the approved website domain. A search engine may need time to discover the site.

## 13. Deploy future updates manually

Run local release checks first. Record the currently deployed revision and prepare a Neon recovery point with a verified recovery procedure. Confirm database migrations, if any, are approved and backward-compatible. Schedule a maintenance window as appropriate.

For a single-host deployment, prefer preparing a separate release directory and validating its build before switching service paths and the Nginx document root. Record the previous paths and retain that release. The following abbreviated commands assume you have a maintenance window and are updating an existing clean checkout in place.

```bash
cd /srv/tuktuk
git status --short
git rev-parse HEAD
git fetch --tags origin
git checkout NEW_REVIEWED_REVISION
npm ci --include=dev
npm run build
```

If the release has pending database migrations, temporarily load the production direct URL from a restricted release file together with the API environment, as in step 8, and run `npm run db:deploy -w api`. Verify migration status and remove temporary release secrets. Initial OWNER bootstrap is only necessary for a fresh agency.

```bash
sudo systemctl restart mmr-api mmr-website
sudo nginx -t
sudo systemctl reload nginx
curl -fsS http://127.0.0.1:3000/api/v1/ready
curl -fsS http://127.0.0.1:4200/healthz
```

Repeat the affected acceptance checks and record the new deployed revision. If application health fails, switch back to the previous compatible release and investigate. Database migration rollback requires a separately reviewed recovery plan. Restoring a prior backup over production can lose newer booking and customer records, so obtain explicit approval before doing so.

## 14. Handover and ongoing maintenance

Record the deployed revision, website/admin URLs, hosting account owner, Neon project/branch, ImageKit account, DNS owner, backup retention, maintenance contacts and renewal dates. Record the location of secrets in the client's password manager without copying secret values into the handover document.

Monitor uptime, readiness, API errors/latency, database capacity, ImageKit usage, certificate expiration and hosting renewals. Apply reviewed updates periodically and test recovery. Each additional client receives a separate production project and secrets from the same reviewed release of the shared codebase.

## Reference files

- [Detailed production readiness guide](docs/production-readiness.md)
- [API environment template](deploy/api.env.example)
- [Website environment template](deploy/website.env.example)
- [Nginx configuration template](deploy/nginx/agency.conf.example)
- [Review system documentation](docs/website/reviews.md)

The repository's local release checks have passed previously. The eventual Hostinger environment, actual domain, certificates, production account credentials and client acceptance remain to be verified. This runbook is prepared for manual execution and does not itself deploy or change production resources.
