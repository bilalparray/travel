# Admin UI conventions

Protected features live under AdminLayout and load on demand. Add labels, paths and PrimeIcons to the typed navigation configuration. Optional role lists control link visibility. Enforce access independently on every backend endpoint. Use route data for shell breadcrumbs, and use PageHeader for the page heading and projected actions.

## List pages

Place the Add action in the page header. Keep labelled search and filters above the table, and expose sorting and server-side pagination as query parameters. Reset the page when search, filters or sorting change. Keep the controls visible during loading and direct errors to a retry action. Distinguish an empty result from an empty catalogue. Use row action menus with accessible names, StatusBadge for the shared domain statuses, and AdminConfirmation for archive and delete actions. After a confirmed mutation, refresh the current list and show feedback through AdminNotifications.

## Create and edit pages

Use typed Reactive Forms and match the page spacing through the admin theme variables. Pair each control with a label and associate validation messages with the control. Use a single column on narrow screens and group related fields at wider sizes. Provide Save and Cancel actions, mark invalid fields on submission, and use a route deactivation guard for unsaved edits. Disable duplicate submissions while saving, retain field values on errors, and clear dirty state after a successful save. Use the server’s field errors where available and present other recoverable errors with a retry path.

## Production deployment requirements

- Enforce shared or ingress-level login rate limiting across replicas.
- Configure Express reverse-proxy trust for the finalized ingress and verify that client IPs are attributed correctly and forwarded headers cannot be spoofed.
- Verify production HTTPS cookie attributes, delivery, rotation and clearing in a browser.
- Browser-smoke-test sign-in, restoration, refresh, logout and protected-route redirects against the deployed HTTPS origins.
- Verify Hostinger compatibility for the Node API and Angular SSR process, admin static hosting and SPA rewrites, TLS and proxy headers, same-origin API routing, environment secrets and Neon connectivity.

Finalize the deployment topology before implementing proxy-specific infrastructure. Preserve the existing authentication and CSRF controls.

## Local browser verification

From the workspace root, run `npm run build:admin`, then build the isolated component fixture.

```sh
npm exec -w admin -- ng build --configuration development --browser tests/ui.fixture.ts --ts-config tsconfig.browser-tests.json --output-path dist/ui-fixture --base-href /ui-fixture/
```

Run `node apps/admin/tests/layout.browser.mjs` with Playwright Core and Chromium available. Set `ADMIN_PLAYWRIGHT` to an absolute or workspace-relative path to Playwright Core's `index.mjs` if it is installed outside the workspace dependencies. Set `ADMIN_BROWSER` to a local Chromium or Edge executable if using an existing browser installation. The script uses a loopback-only fixture with an HTTP-only preview cookie and writes screenshots to `docs/admin/screenshots`.
