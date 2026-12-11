import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { verifyDestinations } from './destinations.browser.mjs';
import { verifyMedia } from './media.browser.mjs';
import { verifyPackages } from './packages.browser.mjs';
import { verifyHotels } from './hotels.browser.mjs';
import { verifyCars } from './cars.browser.mjs';

const { chromium } = await import(
  process.env.ADMIN_PLAYWRIGHT
    ? pathToFileURL(resolve(process.env.ADMIN_PLAYWRIGHT)).href
    : 'playwright-core'
);
const dist = resolve('apps/admin/dist/admin/browser');
const fixture = resolve('apps/admin/dist/ui-fixture/browser');
const screenshots = resolve('docs/admin/screenshots');
const account = {
  id: 'preview',
  displayName: 'Anika Sharma',
  email: 'preview@example.test',
  role: 'OWNER',
};
const mediaTypes = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};
let activeSession = false;
let logoutRequests = 0;
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (path.startsWith('/api/v1/auth/')) {
    const cookies = request.headers.cookie ?? '';
    const authorized = activeSession && cookies.includes('preview_session=active');
    response.setHeader('Content-Type', 'application/json');
    if (path.endsWith('/login') && request.headers['x-tuktuk-csrf'] === '1') {
      activeSession = true;
      response.setHeader('Set-Cookie', 'preview_session=active; HttpOnly; SameSite=Lax; Path=/');
      response.end(JSON.stringify(account));
    } else if (path.endsWith('/me') && authorized) {
      response.end(JSON.stringify(account));
    } else if (path.endsWith('/logout') && authorized && request.headers['x-tuktuk-csrf'] === '1') {
      logoutRequests++;
      activeSession = false;
      response.setHeader(
        'Set-Cookie',
        'preview_session=; Max-Age=0; HttpOnly; SameSite=Lax; Path=/',
      );
      response.writeHead(204).end();
    } else {
      response.writeHead(401).end('{}');
    }
    return;
  }
  try {
    const fixturePath = path.startsWith('/ui-fixture/');
    const folder = fixturePath ? fixture : dist;
    const asset = fixturePath ? path.slice('/ui-fixture'.length) : path;
    const extension = extname(asset);
    const file = extension ? resolve(folder, '.' + asset) : resolve(folder, 'index.html');
    if (!file.startsWith(folder + '\\') && !file.startsWith(folder + '/')) {
      response.writeHead(404).end();
      return;
    }
    response.setHeader('Content-Type', mediaTypes[extension] ?? 'text/html');
    response.end(await readFile(file));
  } catch {
    response.writeHead(404).end();
  }
});

await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
const base = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch(
    process.env.ADMIN_BROWSER ? { executablePath: process.env.ADMIN_BROWSER } : {},
  );
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(10_000);
  const browserErrors = [];
  page.on('pageerror', (error) => {
    browserErrors.push(error.message);
    console.error(error);
  });
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
      browserErrors.push(message.text());
      console.error(message.text());
    }
  });
  const heading = (name) => page.getByRole('heading', { name, exact: true });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const hasNoHorizontalScroll = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  const contrastRatios = () =>
    page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d');
      const luminance = (color) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        return Array.from(context.getImageData(0, 0, 1, 1).data)
          .slice(0, 3)
          .map((value) => value / 255)
          .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
          .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
      };
      return [
        ['.admin-page-heading h1', 'body'],
        ['.dashboard-card p', '.dashboard-card'],
        ['.sidebar-link.is-active', '.sidebar-link.is-active'],
      ].map(([text, surface]) => {
        const a = luminance(getComputedStyle(document.querySelector(text)).color);
        const b = luminance(getComputedStyle(document.querySelector(surface)).backgroundColor);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
    });
  await mkdir(screenshots, { recursive: true });
  const screenshot = (name, fullPage = true) =>
    page.screenshot({ path: resolve(screenshots, name + '.png'), fullPage });

  for (const path of ['/dashboard', '/destinations', '/packages', '/cars', '/unknown']) {
    await page.goto(base + path);
    await page.waitForURL('**/login');
    await heading('Administrator sign-in').waitFor();
    assert.equal(await page.locator('.admin-shell').count(), 0);
  }
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill('local browser fixture');
  await button('Sign in').click();
  await heading('Dashboard').waitFor();
  await heading('Welcome, Anika Sharma').waitFor();
  assert.match(await page.locator('.admin-profile').innerText(), /Anika Sharma\s+owner/i);
  assert.equal(await page.getByText('Totals unavailable').count(), 4);
  assert.equal(await button('Add a package').isEnabled(), false);
  await page.reload();
  await heading('Dashboard').waitFor();

  await verifyDestinations(page, base);
  await verifyMedia(page, base);
  await verifyPackages(page, base);
  await verifyHotels(page, base);
  await verifyCars(page, base);

  for (const [path, label] of Object.entries({
    bookings: 'Bookings',
    inquiries: 'Inquiries',
    customers: 'Customers',
    settings: 'Settings',
  })) {
    const link = page
      .getByRole('navigation', { name: 'Admin navigation' })
      .getByRole('link', { name: label, exact: true });
    await link.click();
    await page.waitForURL('**/' + path);
    await heading(label).waitFor();
    await heading('Coming in a future release').waitFor();
    assert.equal(await link.getAttribute('aria-current'), 'page');
  }
  await page.goto(base + '/unknown');
  await heading('Page not found').waitFor();
  await page.getByRole('link', { name: 'Back to dashboard' }).click();
  await heading('Dashboard').waitFor();
  await button('Collapse sidebar').click();
  assert.equal(await button('Expand sidebar').getAttribute('aria-expanded'), 'false');
  await page.keyboard.press('Shift+Tab');
  await page.getByRole('link', { name: 'Packages', exact: true }).focus();
  assert.equal(
    await page
      .getByRole('link', { name: 'Packages', exact: true })
      .evaluate((link) => getComputedStyle(link).outlineStyle),
    'solid',
  );
  await page.getByRole('tooltip', { name: 'Packages' }).waitFor();
  await page.reload();
  await button('Expand sidebar').click();
  assert.equal(await button('Collapse sidebar').getAttribute('aria-expanded'), 'true');
  assert.equal(await hasNoHorizontalScroll(), true);
  assert.ok((await contrastRatios()).every((ratio) => ratio >= 4.5));
  await screenshot('desktop-1440');

  await page.setViewportSize({ width: 1024, height: 900 });
  assert.equal(await hasNoHorizontalScroll(), true);
  await button('Collapse sidebar').waitFor();
  await screenshot('laptop-1024');
  await page.setViewportSize({ width: 768, height: 1024 });
  await button('Open navigation').waitFor();
  assert.equal(await hasNoHorizontalScroll(), true);
  await screenshot('tablet-768');
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await hasNoHorizontalScroll(), true);
  await screenshot('mobile-360');
  await button('Open navigation').focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Admin navigation' });
  await dialog.waitFor();
  await screenshot('mobile-navigation-360', false);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(
    await button('Open navigation').evaluate((node) => node === document.activeElement),
    true,
  );
  await button('Open navigation').click();
  await dialog.waitFor();
  await page.mouse.click(355, 200);
  await dialog.waitFor({ state: 'hidden' });
  await button('Open navigation').click();
  await dialog.getByRole('link', { name: 'Hotels' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await heading('Hotels').waitFor();
  assert.equal(await hasNoHorizontalScroll(), true);

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole('navigation', { name: 'Admin navigation' })
    .getByRole('link', { name: 'Dashboard' })
    .click();
  await heading('Dashboard').waitFor();
  await button('Switch to dark mode').click();
  await page.reload();
  await button('Switch to light mode').waitFor();
  assert.equal(await page.locator('html.admin-dark').count(), 1);
  assert.ok((await contrastRatios()).every((ratio) => ratio >= 4.5));
  await screenshot('dark-1440');

  await button('Account for Anika Sharma, OWNER').click();
  await page.getByRole('menuitem', { name: 'Logout' }).click();
  await page.waitForURL('**/login');
  await heading('Administrator sign-in').waitFor();
  assert.equal(logoutRequests, 1);
  assert.equal(activeSession, false);
  assert.equal(
    (await page.context().cookies()).some(({ name }) => name === 'preview_session'),
    false,
  );
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).sort()), [
    'admin-ui-sidebar',
    'admin-ui-theme',
  ]);

  await page.goto(base + '/ui-fixture/');
  await heading('UI fixture').waitFor();
  await button('Header action').waitFor();
  await heading('No results').waitFor();
  await button('Clear filters').waitFor();
  assert.deepEqual(
    await page
      .getByRole('status')
      .allTextContents()
      .then((items) => items.map((item) => item.trim())),
    ['Loading page', 'Loading inline', 'Loading rows'],
  );
  assert.equal(await page.locator('p-skeleton').count(), 4);
  assert.equal(await page.getByRole('alert').innerText(), 'Could not load results.');
  await button('Try again').click();
  await page.getByText('Retried', { exact: true }).waitFor();
  assert.deepEqual(await page.locator('.admin-badge').allTextContents(), [
    'Published',
    'Pending',
    'New',
  ]);
  await button('Archive').click();
  await button('Cancel').click();
  assert.equal(await page.getByText('Record archived').count(), 0);
  await button('Archive').click();
  await button('Archive record').click();
  await page.getByText('Record archived', { exact: true }).waitFor();
  assert.deepEqual(browserErrors, []);
  console.log('Admin browser checks passed at 360, 768, 1024 and 1440px.');
} finally {
  await browser?.close();
  await new Promise((done) => server.close(done));
}
