import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.ADMIN_PLAYWRIGHT
  ? pathToFileURL(resolve(process.env.ADMIN_PLAYWRIGHT)).href : 'playwright-core');
const dist = resolve('apps/admin/dist/admin/browser');
const screenshots = resolve('docs/bookings/screenshots');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const hotelId = '00000000-0000-4000-8000-000000000001';
const roomId = '00000000-0000-4000-8000-000000000002';
const createdAt = '2026-12-10T09:00:00.000Z';
const owner = { id: 'owner', role: 'OWNER', email: 'owner@example.test', displayName: 'Fixture Owner' };
const booking = {
  id: 'fixture-booking', type: 'HOTEL', status: 'PENDING', source: 'WEBSITE', reference: 'TT-FIXTURE-BOOKING',
  createdAt, updatedAt: createdAt, customerName: 'Synthetic Booking Guest', serviceName: 'Riverside Lodge',
  contact: { name: 'Synthetic Booking Guest', email: 'guest@example.test', phone: '+12025550108' },
  travelStart: '2099-03-05', travelEnd: '2099-03-07', currencyCode: null, estimatedAmount: null, agreedAmount: null,
  original: { type: 'HOTEL', hotelId, checkInDate: '2099-03-05', checkOutDate: '2099-03-07', roomCount: 1, adultCount: 2, childCount: 0 },
  catalogue: { version: 1, name: 'Riverside Lodge', slug: 'riverside-lodge', cataloguePrice: null },
  requestNotes: 'Near the elevator if possible.', internalAdminNotes: null, anonymizedAt: null,
  confirmedAt: null, confirmedDetails: null, confirmedBy: null,
  history: [{ sequence: 1, fromStatus: null, toStatus: 'PENDING', actor: null, reason: null, createdAt }],
};
let admin = null;
let lastSearch;
let manualInput;
const customer = {
  id: 'fixture-customer', fullName: 'Synthetic Booking Guest', email: 'guest@example.test',
  phone: '+12025550108', archivedAt: null, anonymizedAt: null, createdAt, updatedAt: createdAt,
};
const inquiry = {
  id: 'fixture-inquiry', kind: 'GENERAL', status: 'NEW', source: 'WEBSITE', createdAt, updatedAt: createdAt,
  subject: 'Synthetic Travel Inquiry', customerId: customer.id, contactName: customer.fullName,
  contactPhone: customer.phone, contactEmail: customer.email, message: 'Could you share available departure dates?',
  internalAdminNotes: null, anonymizedAt: null, closedAt: null,
};
const settings = {
  id: 'fixture-settings', name: 'Riverside Travel', fullName: 'Riverside Travel Agency', tagline: 'Explore at your own pace',
  logoMediaId: null, logoMedia: null, logoUrl: null, phone: '+12025550106', whatsapp: '+12025550107',
  email: 'agency@example.test', address: null, websiteUrl: null, facebookUrl: null, instagramUrl: null,
  youtubeUrl: null, defaultCurrency: 'INR', defaultTimezone: 'Asia/Kolkata', updatedAt: createdAt,
};
async function readBody(req) {
  const parts = [];
  for await (const part of req) parts.push(part);
  return JSON.parse(Buffer.concat(parts));
}
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const json = (data, status = 200) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
  const path = url.pathname;
  if (path === '/api/v1/auth/login') {
    admin = owner;
    return json(admin);
  }
  if (path === '/api/v1/auth/me') return json(admin ?? {}, admin ? 200 : 401);
  if (path.startsWith('/api/v1/auth/')) return json({}, 401);
  if (path.endsWith('/public/settings')) return json({ name: settings.name, timezone: 'Asia/Kolkata', currency: 'INR' });
  const page = items => ({ page: 1, pageSize: 20, total: items.length, items });
  if (path === '/api/v1/admin/settings') {
    if (req.method === 'PATCH') {
      assert.equal(req.headers['x-tuktuk-csrf'], '1');
      Object.assign(settings, await readBody(req));
    }
    return json(settings);
  }
  if (path === '/api/v1/admin/inquiries') return json(page([inquiry]));
  if (path === '/api/v1/admin/inquiries/' + inquiry.id) {
    if (req.method === 'PATCH') Object.assign(inquiry, await readBody(req));
    return json(inquiry);
  }
  if (path === '/api/v1/admin/customers') return json(page([customer]));
  if (path === '/api/v1/admin/customers/' + customer.id + '/bookings') return json(page([booking]));
  if (path === '/api/v1/admin/customers/' + customer.id + '/inquiries') return json(page([inquiry]));
  if (path === '/api/v1/admin/customers/' + customer.id) {
    if (req.method === 'PATCH') {
      const { name, ...fields } = await readBody(req);
      Object.assign(customer, fields, { fullName: name });
    }
    return json(customer);
  }
  if (path === '/api/v1/admin/packages') return json({ items: [{ id: hotelId, name: 'Fixture Walking Tour' }] });
  if (path.endsWith('/rooms')) return json({ items: [{ id: roomId, name: 'Family Suite', maxGuests: 4, status: 'PUBLISHED' }], totalPages: 1 });
  if (path === '/api/v1/admin/bookings') {
    if (req.method === 'POST') {
      manualInput = await readBody(req);
      return json({ id: 'fixture-manual' }, 201);
    }
    lastSearch = url.searchParams.get('search');
    const match = !lastSearch || booking.customerName.toLowerCase().includes(lastSearch.toLowerCase());
    return json({ items: match ? [booking] : [], page: 1, pageSize: 20, total: match ? 1 : 0 });
  }
  if (path === '/api/v1/admin/bookings/fixture-manual') return json({
    ...booking, id: 'fixture-manual', reference: 'TT-MANUAL-FIXTURE', type: 'PACKAGE', status: 'PENDING',
    source: manualInput.source, original: manualInput.details, contact: manualInput.contact,
    confirmedDetails: null, confirmedAt: null, confirmedBy: null,
  });
  if (path === '/api/v1/admin/bookings/' + booking.id) return json(booking);
  if (path.endsWith('/status') || path.endsWith('/confirm')) {
    const input = await readBody(req);
    assert.equal(input.updatedAt, booking.updatedAt);
    assert.equal(req.headers['x-tuktuk-csrf'], '1');
    const status = input.toStatus || 'CONFIRMED';
    if (status === 'CONFIRMED') {
      assert.equal(input.details.roomCategoryId, roomId);
      assert.equal(input.agreed.amount, '456.78');
      Object.assign(booking, { agreedAmount: input.agreed.amount, currencyCode: input.agreed.currencyCode,
        confirmedDetails: { ...input.details, roomCategoryName: 'Family Suite' }, confirmedBy: owner.displayName,
        confirmedAt: '2026-12-10T09:02:00.000Z' });
    }
    booking.updatedAt = '2026-12-10T09:0' + booking.history.length + ':00.000Z';
    booking.history.push({ sequence: booking.history.length + 1, fromStatus: booking.status, toStatus: status,
      actor: owner.displayName, reason: input.reason || null, createdAt: booking.updatedAt });
    booking.status = status;
    return json(booking);
  }
  try {
    const extension = extname(path);
    const file = extension ? resolve(dist, '.' + path) : resolve(dist, 'index.html');
    if (!file.startsWith(dist + sep)) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': types[extension] || 'text/html' }).end(await readFile(file));
  } catch { res.end(); }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const base = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  await mkdir(screenshots, { recursive: true });
  browser = await chromium.launch(process.env.ADMIN_BROWSER ? { executablePath: process.env.ADMIN_BROWSER } : {});
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const shot = (name) => process.env.BOOKING_BROWSER_SKIP_BOOKING_SCREENSHOTS ? Promise.resolve() :
    page.screenshot({ path: resolve(screenshots, name + '.png'), fullPage: true, animations: 'disabled' });
  const noOverflow = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.goto(base + '/bookings');
  await page.waitForURL('**/login**');
  await page.getByLabel(/Email/).fill(owner.email);
  await page.getByLabel(/Password/).fill('fixture-password');
  await page.getByRole('button', { name: /Sign in/ }).click();
  await page.waitForURL((url) => url.pathname !== '/login');
  if (!page.url().endsWith('/bookings')) await page.goto(base + '/bookings');
  await page.getByRole('heading', { name: 'Bookings', exact: true }).waitFor();
  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 980 });
    await page.goto(base + '/bookings');
    const link = page.getByRole('link', { name: booking.reference });
    await link.waitFor();
    await noOverflow();
    if ([360, 1440].includes(width)) await shot('admin-list-' + width);
    await link.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Status history' }).waitFor();
    await noOverflow();
    await page.getByRole('button', { name: 'Confirm booking' }).click();
    const dialog = page.getByRole('dialog', { name: 'Confirm booking' });
    await dialog.getByRole('option', { name: /Family Suite/ }).waitFor({ state: 'attached' });
    await noOverflow();
    if ([360, 1440].includes(width)) await shot('admin-confirm-' + width);
    await page.evaluate(() => document.documentElement.classList.add('admin-dark'));
    await noOverflow();
    await page.evaluate(() => document.documentElement.classList.remove('admin-dark'));
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
  }
  await page.goto(base + '/bookings');
  await page.getByLabel('Status', { exact: true }).selectOption('PENDING');
  await page.waitForURL('**/bookings?status=PENDING');
  const search = page.getByRole('searchbox', { name: 'Search' });
  await search.fill('missing');
  await page.getByRole('heading', { name: 'No bookings found' }).waitFor();
  assert.equal(lastSearch, 'missing');
  await search.fill('Synthetic');
  await page.getByRole('link', { name: booking.reference }).click();
  await page.getByRole('button', { name: 'Mark as contacted' }).click();
  await page.getByText('Contacted', { exact: true }).first().waitFor();
  assert.equal(await page.getByRole('button', { name: 'Mark as contacted' }).count(), 0);
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  const dialog = page.getByRole('dialog', { name: 'Confirm booking' });
  await dialog.getByRole('button', { name: 'Confirm booking' }).click();
  await dialog.getByRole('alert').waitFor();
  await dialog.getByLabel('Room category').selectOption(roomId);
  await dialog.getByLabel(/Agreed amount/).fill('456.78');
  await dialog.getByRole('button', { name: 'Confirm booking' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.getByRole('heading', { name: 'Confirmed arrangements' }).waitFor();
  await page.getByText('Assigned room category · Family Suite').waitFor();
  await page.getByText('Room category unspecified').waitFor();
  await page.getByRole('button', { name: 'Complete booking' }).waitFor();
  await page.evaluate(() => document.documentElement.classList.add('admin-dark'));
  await noOverflow();
  await shot('admin-details-dark-1440');
  await page.goto(base + '/bookings/new');
  await page.getByRole('option', { name: 'Fixture Walking Tour' }).waitFor({ state: 'attached' });
  await page.locator('select[formcontrolname="service"]').selectOption(hotelId);
  await page.getByLabel('Customer name').fill('Synthetic Assisted Guest');
  await page.getByLabel('Email').fill('assisted@example.test');
  await page.getByLabel('Departure date').fill('2099-04-07');
  await page.getByRole('button', { name: 'Create booking request' }).click();
  await page.getByRole('heading', { name: 'TT-MANUAL-FIXTURE' }).waitFor();
  assert.equal(manualInput.source, 'PHONE');
  assert.equal(manualInput.details.departureDate, '2099-04-07');
  const phase12 = resolve('docs/agency/screenshots');
  await mkdir(phase12, { recursive: true });
  const capture = name => page.screenshot({ path: resolve(phase12, name + '.png'), fullPage: true, animations: 'disabled' });
  const agencyPages = [
    ['inquiries', 'Inquiries'], ['inquiries/' + inquiry.id, 'Inquiry details'],
    ['customers', 'Customers'], ['customers/' + customer.id, customer.fullName], ['settings', 'Agency settings'],
  ];
  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    for (const [path, title] of agencyPages) {
      await page.goto(base + '/' + path);
      await page.getByRole('heading', { name: title, exact: true }).waitFor();
      await noOverflow();
      await page.getByRole('button', { name: 'Switch to dark mode' }).click();
      await noOverflow();
      if (width === 1440 && ['settings', 'customers/' + customer.id].includes(path)) {
        await capture(path.startsWith('customers') ? 'customer-profile-dark-1440' : 'settings-dark-1440');
      }
      await page.getByRole('button', { name: 'Switch to light mode' }).click();
      if (width === 360 && ['settings', 'inquiries'].includes(path)) await capture(path + '-360');
    }
  }
  await page.getByLabel('Agency name', { exact: true }).fill('Riverside Travel Updated');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await page.getByRole('link', { name: 'Riverside Travel Updated dashboard' }).waitFor();
  await page.goto(base + '/inquiries/' + inquiry.id);
  await page.getByRole('combobox', { name: /^Status/ }).selectOption('CONTACTED');
  await page.getByRole('button', { name: 'Save inquiry' }).click();
  await page.getByText('Contacted', { exact: true }).first().waitFor();
  await page.goto(base + '/customers/' + customer.id);
  await page.getByRole('link', { name: booking.reference }).waitFor();
  await page.getByRole('button', { name: 'Inquiries', exact: true }).click();
  await page.getByRole('link', { name: inquiry.subject }).waitFor();
  await page.getByLabel('Email', { exact: true }).fill('updated@example.test');
  await page.getByRole('button', { name: 'Save contact' }).click();
  await page.getByRole('link', { name: 'Email', exact: true }).and(page.locator('[href*="updated"]')).waitFor();
  assert.match(await page.getByRole('link', { name: 'Email', exact: true }).getAttribute('href'), /updated/);
  admin = { ...owner, role: 'MANAGER' };
  await page.goto(base + '/inquiries');
  await page.waitForURL('**/dashboard');
  await page.goto(base + '/bookings');
  await page.waitForURL('**/dashboard');
  assert.deepEqual(errors, []);
  console.log('Booking admin browser checks passed at 360, 768, 1024 and 1440 pixels.');
} finally {
  await browser?.close();
  await new Promise((done) => server.close(done));
}
