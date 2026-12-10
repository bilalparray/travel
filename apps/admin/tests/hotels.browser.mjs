import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

const api = '/api/v1/admin/hotels';
const when = '2026-12-10T10:00:00.000Z';
const destination = {
  id: '9274cdae-8bf2-4595-9489-a8ea1bdb811c',
  name: 'Pahalgam',
  status: 'PUBLISHED',
  countryCode: 'IN',
};
const amenity = { id: 'fixture-wifi', code: 'wifi', name: 'Wi-Fi' };
const image = {
  id: 'hotel-image',
  url: 'https://ik.imagekit.io/test/hotel.png',
  mimeType: 'image/png',
  width: 48,
  height: 32,
  defaultAltText: 'Hotel exterior',
  used: false,
  createdAt: when,
  updatedAt: when,
};
const template = {
  name: '',
  slug: 'hotel',
  category: 'HOTEL',
  destination,
  starRating: null,
  status: 'DRAFT',
  isFeatured: false,
  roomCount: 0,
  startingNightlyPrices: [],
  cover: { asset: image, altTextOverride: null },
  createdAt: when,
  updatedAt: when,
  publishedAt: null,
  amenities: [],
  mealPlans: [],
  gallery: null,
  description: null,
  address: null,
  checkInTime: null,
  checkOutTime: null,
  googleMapsUrl: null,
  cancellationPolicy: null,
  youtubeUrl: null,
  seoTitle: null,
  seoDescription: null,
};

export async function verifyHotels(page, base) {
  const original = page.viewportSize();
  const png = await sharp({ create: { width: 48, height: 32, channels: 3, background: '#558578' } })
    .png()
    .toBuffer();
  const catalogue = Array.from({ length: 21 }, (_, i) => ({
    ...template,
    id: 'sample-' + i,
    name: 'Sample hotel ' + String(i + 1).padStart(2, '0'),
  }));
  const rooms = [];
  const listQueries = [];
  let listFailure = false;
  let conflict = true;
  let releaseList;
  const listReady = new Promise((resolveList) => {
    releaseList = resolveList;
  });
  const buildGallery = (name, input) =>
    input?.items.length
      ? {
          id: name + '-gallery',
          name,
          updatedAt: when,
          items: input.items.map((item, index) => ({
            ...item,
            id: name + '-' + index,
            asset: image,
            position: index,
          })),
        }
      : null;
  await page.route('https://ik.imagekit.io/test/hotel.png**', (route) =>
    route.fulfill({ contentType: 'image/png', body: png }),
  );
  await page.route('**/api/v1/admin/destinations?**', (route) =>
    route.fulfill({
      json: { items: [destination], page: 1, pageSize: 5, total: 1, totalPages: 1 },
    }),
  );
  await page.route('**/api/v1/admin/media?**', (route) =>
    route.fulfill({ json: { items: [image], page: 1, pageSize: 20, total: 1, totalPages: 1 } }),
  );
  await page.route('**/api/v1/admin/hotels**', async (route) => {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    const [id, action, roomId, roomAction] = url.pathname.slice(api.length + 1).split('/');
    if (id === 'amenities') return route.fulfill({ json: [amenity] });
    if (!id && method === 'GET') {
      await listReady;
      listQueries.push(url.searchParams);
      if (listFailure)
        return route.fulfill({ status: 500, json: { error: { message: 'Unexpected error.' } } });
      const page = Number(url.searchParams.get('page') ?? 1);
      const pageSize = Number(url.searchParams.get('pageSize') ?? 20);
      const search = url.searchParams.get('search')?.toLowerCase() ?? '';
      const category = url.searchParams.get('category');
      const status = url.searchParams.get('status');
      const id = url.searchParams.get('destinationId');
      const direction = url.searchParams.get('sortDirection') === 'desc' ? -1 : 1;
      const rows = catalogue
        .filter(
          (item) =>
            item.name.toLowerCase().includes(search) &&
            (!category || item.category === category) &&
            (!status || item.status === status) &&
            (!id || item.destination.id === id),
        )
        .sort((a, b) => direction * a.name.localeCompare(b.name));
      return route.fulfill({
        json: {
          items: rows.slice((page - 1) * pageSize, page * pageSize),
          page,
          pageSize,
          total: rows.length,
          totalPages: Math.ceil(rows.length / pageSize),
        },
      });
    }
    const existing = catalogue.find((item) => item.id === id);
    if (method === 'GET') {
      if (action !== 'rooms') {
        const ownRooms = rooms.filter(({ hotelId }) => hotelId === id);
        const prices = ownRooms
          .filter(({ status, nightlyPrice }) => status === 'PUBLISHED' && nightlyPrice)
          .map(({ nightlyPrice }) => nightlyPrice);
        return route.fulfill({
          json: { ...existing, roomCount: ownRooms.length, startingNightlyPrices: prices },
        });
      }
      if (roomId) return route.fulfill({ json: rooms.find((room) => room.id === roomId) });
      return route.fulfill({
        json: {
          items: rooms.filter(({ hotelId }) => hotelId === id),
          page: 1,
          pageSize: 20,
          total: rooms.length,
          totalPages: 1,
        },
      });
    }
    assert.equal(request.headers()['x-tuktuk-csrf'], '1');
    const body = request.postDataJSON();
    if (action === 'status' || roomAction === 'status') {
      const item = roomId ? rooms.find((row) => row.id === roomId) : existing;
      item.status = body.status;
      if (body.status === 'PUBLISHED') item.publishedAt = when;
      return route.fulfill({ json: item });
    }
    if (action === 'rooms') {
      const current = rooms.find((row) => row.id === roomId);
      const item = current ?? {
        hotelId: id,
        id: 'created-room',
        status: 'DRAFT',
        createdAt: when,
        updatedAt: when,
        publishedAt: null,
        gallery: null,
      };
      const { nightlyPrice, currencyCode, gallery, ...fields } = body;
      Object.assign(item, fields, {
        nightlyPrice: nightlyPrice ? { amount: nightlyPrice, currencyCode } : null,
      });
      if (gallery) item.gallery = buildGallery(item.name, gallery);
      if (!current) rooms.push(item);
      return route.fulfill({ status: current ? 200 : 201, json: item });
    }
    if (!id && conflict) {
      conflict = false;
      return route.fulfill({
        status: 409,
        json: {
          error: { code: 'CATALOGUE_DUPLICATE', message: 'This hotel slug is already in use.' },
        },
      });
    }
    const item = existing ?? { ...template, id: 'created-hotel' };
    const { destinationId, amenityIds, gallery, ...fields } = body;
    assert.equal(destinationId, destination.id);
    Object.assign(item, fields, { amenities: amenityIds.includes(amenity.id) ? [amenity] : [] });
    if (gallery) item.gallery = buildGallery(item.name, gallery);
    if (!existing) catalogue.push(item);
    return route.fulfill({ status: existing ? 200 : 201, json: item });
  });

  const shots = resolve('docs/admin/screenshots/phase-8');
  await mkdir(shots, { recursive: true });
  const shot = (name) => page.screenshot({ path: resolve(shots, name + '.png') });
  const heading = (name) => page.getByRole('heading', { name, exact: true });
  const link = (name) => page.getByRole('link', { name, exact: true });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const tab = (name) => page.getByRole('tab', { name });
  const fit = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

  await page.goto(base + '/hotels');
  await page.getByText('Loading hotels', { exact: true }).waitFor();
  releaseList();
  await page.getByRole('table').waitFor();
  await button('Next Page').click();
  await page.waitForURL(/page=2/);
  await page.getByText('Sample hotel 21', { exact: true }).waitFor();
  await button('Hotel').click();
  await page.waitForURL(/sortDirection=desc/);
  const search = page.getByRole('searchbox', { name: 'Search hotels' });
  await search.fill('unknown hotel');
  await heading('No hotels found').waitFor();
  await search.fill('Sample hotel 01');
  await page.getByText('Sample hotel 01', { exact: true }).waitFor();
  await page.getByLabel('Publication status').selectOption('DRAFT');
  await page.getByLabel('Classification').selectOption('HOTEL');
  await page.getByText('Filter by destination', { exact: true }).click();
  await button('Pahalgam (IN)').click();
  await page.waitForURL(/destinationId=/);
  await page.getByRole('table').waitFor();
  assert.ok(
    listQueries.some(
      (query) =>
        query.get('destinationId') === destination.id &&
        query.get('category') === 'HOTEL' &&
        query.get('status') === 'DRAFT',
    ),
  );
  listFailure = true;
  await page.reload();
  await page.getByText('Could not load hotels.').waitFor();
  listFailure = false;
  await button('Try again').click();
  await page.getByRole('table').waitFor();

  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 920 });
    assert.equal(await fit(), true, `hotel list overflows at ${width}`);
    await shot(`list-${width}`);
    if (width === 360) {
      await page.getByRole('region', { name: 'Hotels table' }).focus();
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(
        () => document.querySelector('[aria-label="Hotels table"]')?.scrollLeft > 0,
      );
    }
    await link('Add hotel').click();
    await heading('Add hotel').waitFor();
    assert.equal(await fit(), true, `hotel form overflows at ${width}`);
    await page.getByLabel('Hotel name (required)', { exact: true }).focus();
    await page.keyboard.press('Tab');
    assert.equal(
      await page
        .getByLabel('Slug (required)', { exact: true })
        .evaluate((node) => node === document.activeElement),
      true,
    );
    if (width === 360) await shot('form-360');
    if (width !== 1440) {
      await link('Cancel').click();
      await page.getByRole('table').waitFor();
    }
  }

  await button('Save draft').click();
  await page.getByText('Enter a hotel name.').waitFor();
  await page.getByLabel('Hotel name (required)', { exact: false }).fill('River Garden Hotel');
  assert.equal(await page.getByLabel('Slug (required)').inputValue(), 'river-garden-hotel');
  page.once('dialog', (dialog) => dialog.dismiss());
  await link('Cancel').click();
  await heading('Add hotel').waitFor();
  assert.equal(await page.getByLabel('Hotel name (required)').inputValue(), 'River Garden Hotel');

  await tab('Basic details').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await tab('Location').evaluate((node) => node === document.activeElement), true);
  await page.keyboard.press('Enter');
  await button('Pahalgam (IN)').click();
  await page.getByLabel('Address', { exact: true }).fill('River Road');
  await page.getByLabel('Check-in time (local)').fill('15:30:00');
  await tab('Amenities').click();
  await page.getByRole('searchbox', { name: 'Search amenities' }).fill('Wi-Fi');
  await page.getByRole('checkbox', { name: 'Wi-Fi' }).check();
  await tab('Rooms').click();
  await page.getByText('Save the hotel draft before adding room categories.').waitFor();
  await tab('Gallery').click();
  const chooseImage = async () => {
    await button('Choose existing images').click();
    const picker = page.getByRole('dialog', { name: 'Choose existing images' });
    await picker.getByRole('button', { name: 'Select image', exact: true }).click();
    await picker.getByRole('button', { name: 'Done' }).click();
    await picker.waitFor({ state: 'hidden' });
  };
  await chooseImage();
  await button('Save draft').click();
  await page.getByText('This hotel slug is already in use.').waitFor();
  await button('Save draft').click();
  await heading('River Garden Hotel').waitFor();
  await page.getByText('Wi-Fi', { exact: true }).waitFor();
  await page.getByText('Cover image', { exact: true }).waitFor();
  await link('Edit hotel').click();
  await heading('Edit hotel').waitFor();
  await page.getByLabel('Hotel name (required)').fill('River Garden Hotel updated');
  await button('Save draft').click();
  await heading('River Garden Hotel updated').waitFor();

  await link('Add room category').click();
  await heading('Add room category').waitFor();
  await button('Switch to dark mode').click();
  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 920 });
    assert.equal(await fit(), true, `room form overflows at ${width}`);
    if (width === 360) await shot('room-form-dark-360');
  }
  await page.getByLabel('Room category name (required)').fill('Garden suite');
  await page.getByLabel('Maximum guests per room (required)').fill('0');
  await page.getByLabel('Nightly price per room').fill('10.123');
  await button('Save room draft').click();
  await page.getByText('Enter a whole number between 1 and 32,767.').waitFor();
  await page.getByText('Enter a non-negative price with up to two decimal places.').waitFor();
  await page.getByLabel('Maximum guests per room (required)').fill('4');
  await page.getByLabel('Nightly price per room').fill('4500.05');
  await chooseImage();
  await shot('room-gallery-dark-1440');
  await button('Save room draft').click();
  await heading('Garden suite').waitFor();
  await page.getByText('INR 4500.05 per room per night', { exact: true }).waitFor();
  await page.getByText('Up to 4 guests per room', { exact: true }).waitFor();
  await link('Edit room').click();
  await heading('Edit room category').waitFor();
  await page.getByLabel('Maximum guests per room (required)').fill('3');
  await button('Save room category').click();
  await page.getByText('Up to 3 guests per room', { exact: true }).waitFor();

  const header = page.locator('.admin-page-heading');
  await header.getByRole('button', { name: 'Publish', exact: true }).click();
  await page
    .getByRole('alertdialog', { name: 'Publish hotel' })
    .getByRole('button', { name: 'Publish', exact: true })
    .click();
  await page
    .getByRole('region', { name: 'Room categories' })
    .getByRole('button', { name: 'Publish', exact: true })
    .click();
  await page
    .getByRole('alertdialog', { name: 'Publish room category' })
    .getByRole('button', { name: 'Publish', exact: true })
    .click();
  await page.getByText('From INR 4500.05 per room per night', { exact: true }).waitFor();
  await shot('hotel-rooms-dark-1440');
  await link('View room').click();
  await header.getByRole('heading', { name: 'Garden suite', exact: true }).waitFor();
  await header.getByRole('button', { name: 'Archive', exact: true }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Archive room category' });
  await dialog.waitFor();
  await shot('archive-room-dark-1440');
  await dialog.getByRole('button', { name: 'Archive', exact: true }).click();
  await page.locator('.admin-badge').getByText('Archived', { exact: true }).waitFor();
  await link('Back to hotel').click();
  await header.getByRole('button', { name: 'Archive', exact: true }).click();
  await page
    .getByRole('alertdialog', { name: 'Archive hotel' })
    .getByRole('button', { name: 'Archive', exact: true })
    .click();
  await page.locator('.admin-badge').getByText('Archived', { exact: true }).first().waitFor();

  await button('Switch to light mode').click();
  await page.unrouteAll({ behavior: 'wait' });
  await page.setViewportSize(original);
  console.log('Hotel and room browser flows passed at 360, 768, 1024 and 1440px.');
}
