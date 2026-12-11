import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

const api = '/api/v1/admin/cars';
const now = '2026-12-10T10:00:00.000Z';
const category = {
  id: '9274cdae-8bf2-4595-9489-a8ea1bdb811c',
  name: 'Van',
  code: 'VAN',
  status: 'PUBLISHED',
};
const image = {
  id: 'car-image',
  url: 'https://ik.imagekit.io/test/car.png',
  mimeType: 'image/png',
  width: 48,
  height: 32,
  defaultAltText: 'Vehicle exterior',
  used: false,
  createdAt: now,
  updatedAt: now,
};
const template = {
  vehicleCategory: category,
  slug: 'sample-vehicle',
  manufacturer: 'Sample Motors',
  model: 'Tourer',
  seats: 5,
  luggageCapacity: 2,
  hasAc: true,
  transmission: 'MANUAL',
  driverIncluded: true,
  pricingType: 'ON_REQUEST',
  price: null,
  status: 'DRAFT',
  isFeatured: false,
  gallery: null,
  cover: { asset: image, altTextOverride: null },
  createdAt: now,
  updatedAt: now,
  publishedAt: null,
  description: null,
  includedCharges: null,
  excludedCharges: null,
  termsAndConditions: null,
  youtubeUrl: null,
  seoTitle: null,
  seoDescription: null,
};

export async function verifyCars(page, base) {
  const original = page.viewportSize();
  const rows = Array.from({ length: 21 }, (_, index) => ({
    ...template,
    id: 'sample-car-' + index,
    name: 'Sample vehicle ' + String(index + 1).padStart(2, '0'),
  }));
  const queries = [];
  let failCreate = true;
  let failList = false;
  const png = await sharp({ create: { width: 48, height: 32, channels: 3, background: '#558578' } })
    .png()
    .toBuffer();
  await page.route('https://ik.imagekit.io/test/car.png**', (route) =>
    route.fulfill({ contentType: 'image/png', body: png }),
  );
  await page.route('**/api/v1/admin/media?**', (route) =>
    route.fulfill({ json: { items: [image], page: 1, pageSize: 20, total: 1, totalPages: 1 } }),
  );
  await page.route('**/api/v1/admin/cars**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const [id, action] = url.pathname.slice(api.length + 1).split('/');
    if (id === 'categories') return route.fulfill({ json: [category] });
    if (!id && method === 'GET') {
      const params = url.searchParams;
      queries.push(params);
      if (failList)
        return route.fulfill({ status: 500, json: { error: { message: 'Unavailable.' } } });
      const search = params.get('search')?.toLowerCase() ?? '';
      const matching = rows.filter(
        (row) =>
          row.name.toLowerCase().includes(search) &&
          row.seats >= Number(params.get('minSeats')) &&
          (!params.get('status') || row.status === params.get('status')) &&
          (!params.get('vehicleCategoryId') ||
            row.vehicleCategory.id === params.get('vehicleCategoryId')),
      );
      if (params.get('sortDirection') === 'desc') matching.reverse();
      const page = Number(params.get('page') ?? 1);
      const pageSize = Number(params.get('pageSize') ?? 20);
      return route.fulfill({
        json: {
          items: matching.slice((page - 1) * pageSize, page * pageSize),
          page,
          pageSize,
          total: matching.length,
          totalPages: Math.ceil(matching.length / pageSize),
        },
      });
    }
    const row = id
      ? rows.find((car) => car.id === id)
      : { ...template, id: 'new-car', cover: null };
    if (!row)
      return route.fulfill({ status: 404, json: { error: { message: 'Vehicle not found.' } } });
    if (method === 'GET') return route.fulfill({ json: row });
    if (action === 'status') {
      row.status = request.postDataJSON().status;
      if (row.status === 'PUBLISHED') row.publishedAt ??= now;
      return route.fulfill({ json: row });
    }
    if (method === 'POST' && failCreate) {
      failCreate = false;
      return route.fulfill({
        status: 409,
        json: { error: { message: 'This vehicle slug is already in use.' } },
      });
    }
    const { gallery, startingPrice, currencyCode, expectedUpdatedAt, ...fields } =
      request.postDataJSON();
    if (method === 'PATCH') assert.equal(expectedUpdatedAt, now);
    Object.assign(row, fields, {
      price: startingPrice ? { amount: startingPrice, currencyCode } : null,
    });
    if (gallery) {
      row.gallery = {
        id: 'car-gallery',
        name: row.name,
        updatedAt: now,
        items: gallery.items.map((item, position) => ({
          ...item,
          id: 'gallery-' + position,
          position,
          asset: image,
        })),
      };
      row.cover = row.gallery.items[0] ?? null;
    }
    if (method === 'POST') rows.push(row);
    return route.fulfill({ status: method === 'POST' ? 201 : 200, json: row });
  });

  const shots = resolve('docs/admin/screenshots/phase-9');
  await mkdir(shots, { recursive: true });
  const shot = (name) =>
    page.screenshot({ path: resolve(shots, name + '.png'), animations: 'disabled' });
  const heading = (name) => page.getByRole('heading', { name, exact: true });
  const link = (name) => page.getByRole('link', { name, exact: true });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const tab = (name) => page.getByRole('tab', { name });
  const fit = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

  await page.goto(base + '/cars');
  await page.getByRole('table').waitFor();
  await button('Next Page').click();
  await page.waitForURL(/page=2/);
  await link('Sample vehicle 21').waitFor();
  await button('Vehicle').click();
  await page.waitForURL(/sortDirection=desc/);
  const search = page.getByRole('searchbox', { name: 'Search vehicles' });
  await search.fill('unknown');
  await heading('No vehicles found').waitFor();
  await search.fill('Sample vehicle 01');
  await link('Sample vehicle 01').waitFor();
  await page.getByLabel('Publication status').selectOption('DRAFT');
  await page.getByLabel('Vehicle category').selectOption(category.id);
  const seats = page.getByLabel('Minimum passenger seats');
  await seats.fill('4');
  await seats.press('Tab');
  await page.waitForURL(/minSeats=4/);
  await page.getByRole('table').waitFor();
  assert.ok(
    queries.some(
      (query) =>
        query.get('minSeats') === '4' &&
        query.get('status') === 'DRAFT' &&
        query.get('vehicleCategoryId') === category.id,
    ),
  );
  failList = true;
  await page.reload();
  await page.getByText('Could not load vehicles.', { exact: true }).waitFor();
  failList = false;
  await button('Try again').click();
  await page.getByRole('table').waitFor();

  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 920 });
    assert.ok(await fit(), 'Vehicle list overflows at ' + width);
    await shot('list-' + width);
    if (width === 360) {
      await page.getByRole('region', { name: 'Vehicles table' }).focus();
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(
        () => document.querySelector('[aria-label="Vehicles table"]')?.scrollLeft > 0,
      );
    }
    await link('Add vehicle').click();
    await heading('Add vehicle').waitFor();
    await page.getByLabel('Vehicle name (required)').focus();
    await page.keyboard.press('Tab');
    assert.ok(
      await page.getByLabel('Slug (required)').evaluate((node) => node === document.activeElement),
    );
    assert.ok(await fit(), 'Vehicle form overflows at ' + width);
    if (width === 360) await shot('form-360');
    if (width !== 1440) {
      await link('Cancel').click();
      await page.getByRole('table').waitFor();
    }
  }
  await button('Save vehicle draft').click();
  await page.getByText('Enter a vehicle name.', { exact: true }).waitFor();
  await page.getByLabel('Vehicle name (required)').fill('Mountain Shuttle');
  assert.equal(await page.getByLabel('Slug (required)').inputValue(), 'mountain-shuttle');
  page.once('dialog', (dialog) => dialog.dismiss());
  await link('Cancel').click();
  await heading('Add vehicle').waitFor();
  await page.getByLabel('Vehicle category (required)').selectOption(category.id);
  await tab('Basic details').focus();
  await page.keyboard.press('ArrowRight');
  assert.ok(await tab('Specifications').evaluate((node) => node === document.activeElement));
  await tab('Specifications').click();
  await page.getByLabel('Manufacturer (required)').fill('Sample Motors');
  await page.getByLabel('Model (required)').fill('Tourer');
  await page.getByLabel('Passenger seats (required)').fill('0');
  await page.getByLabel('Luggage capacity (required)').fill('2');
  await button('Save vehicle draft').click();
  await page.getByText('Enter a whole number from 1 to 32,767.', { exact: true }).waitFor();
  await page.getByLabel('Passenger seats (required)').fill('5');
  await tab('Pricing').click();
  await page.getByLabel('Pricing basis').selectOption('PER_DAY');
  await page.getByLabel('Starting price').fill('20.123');
  await button('Save vehicle draft').click();
  await page
    .getByText('Enter a non-negative price with up to two decimal places.', { exact: true })
    .waitFor();
  await page.getByLabel('Starting price').fill('4500.05');
  await button('Switch to dark mode').click();
  await shot('pricing-dark-1440');
  await tab('Gallery').click();
  await button('Choose existing images').click();
  const picker = page.getByRole('dialog', { name: 'Choose existing images' });
  await picker.getByRole('button', { name: 'Select image', exact: true }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await picker.waitFor({ state: 'hidden' });
  await button('Save vehicle draft').click();
  await page.getByText('This vehicle slug is already in use.', { exact: true }).waitFor();
  await button('Save vehicle draft').click();
  await heading('Mountain Shuttle').waitFor();
  await page.getByText('From INR 4500.05 per day', { exact: true }).waitFor();
  await page.getByRole('region', { name: 'Gallery' }).waitFor();
  await link('Edit vehicle').click();
  await heading('Edit vehicle').waitFor();
  await tab('Specifications').click();
  await page.getByLabel('Passenger seats (required)').fill('6');
  await button('Save vehicle').click();
  await heading('Mountain Shuttle').waitFor();
  for (const label of ['Publish', 'Archive']) {
    await button(label).click();
    const dialog = page.getByRole('alertdialog', { name: label + ' vehicle' });
    await dialog.waitFor();
    if (label === 'Archive') await shot('archive-dark-1440');
    await dialog.getByRole('button', { name: label, exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page
      .locator('.admin-badge')
      .getByText(label + (label === 'Publish' ? 'ed' : 'd'), { exact: true })
      .waitFor();
  }
  await shot('details-dark-1440');
  await button('Switch to light mode').click();
  await page.unrouteAll({ behavior: 'wait' });
  await page.setViewportSize(original);
  console.log('Vehicle browser flows passed at 360, 768, 1024 and 1440px.');
}
