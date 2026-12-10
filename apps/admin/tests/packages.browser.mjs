import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

const api = '/api/v1/admin/packages';
const destinationId = '9274cdae-8bf2-4595-9489-a8ea1bdb811c';
const when = '2026-12-10T10:00:00.000Z';
const destination = {
  id: destinationId,
  slug: 'pahalgam',
  name: 'Pahalgam',
  countryCode: 'IN',
  status: 'PUBLISHED',
};
const asset = {
  id: 'package-media',
  url: 'https://ik.imagekit.io/test/package.png',
  mimeType: 'image/png',
  width: 48,
  height: 32,
  defaultAltText: 'Valley photograph',
  used: false,
  createdAt: when,
  updatedAt: when,
};

export async function verifyPackages(page, base) {
  const viewport = page.viewportSize();
  const image = await sharp({
    create: { width: 48, height: 32, channels: 3, background: '#31566a' },
  })
    .png()
    .toBuffer();
  const template = {
    slug: 'package',
    category: 'LEISURE',
    status: 'DRAFT',
    startingPrice: '2700.00',
    discountedPrice: null,
    currencyCode: 'INR',
    pricingType: 'PER_PERSON',
    durationNights: 1,
    createdAt: when,
    updatedAt: when,
    publishedAt: null,
    isFeatured: false,
    summary: null,
    description: null,
    maxTravellers: null,
    minTravellers: null,
    accommodationDetails: null,
    transportationDetails: null,
    mealDetails: null,
    importantInformation: null,
    cancellationPolicy: null,
    youtubeUrl: null,
    seoTitle: null,
    seoDescription: null,
    destinations: [],
    itinerary: [],
    inclusions: [],
    exclusions: [],
    cover: { asset, altTextOverride: null },
    gallery: null,
  };
  const packages = Array.from({ length: 21 }, (_, i) => ({
    ...template,
    id: 'p-' + i,
    name: 'Sample package ' + String(i + 1).padStart(2, '0'),
  }));
  packages[0].destinations = [
    { id: 'link', destinationId, name: destination.name, position: 0, status: destination.status },
  ];
  const requests = [];
  let failure = false;
  let conflict = true;
  let releaseList;
  const listReady = new Promise((resolveList) => {
    releaseList = resolveList;
  });
  await page.route('https://ik.imagekit.io/test/package.png**', (route) =>
    route.fulfill({ contentType: 'image/png', body: image }),
  );
  await page.route('**/api/v1/admin/destinations?**', (route) =>
    route.fulfill({
      json: { items: [destination], page: 1, pageSize: 5, total: 1, totalPages: 1 },
    }),
  );
  await page.route('**/api/v1/admin/media?**', (route) =>
    route.fulfill({ json: { items: [asset], page: 1, pageSize: 20, total: 1, totalPages: 1 } }),
  );
  await page.route('**/api/v1/admin/packages**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    requests.push([method, url]);
    const [id, action] = url.pathname.slice(api.length + 1).split('/');
    if (method === 'GET' && !id) {
      await listReady;
      if (failure)
        return route.fulfill({ status: 500, json: { error: { message: 'Unexpected' } } });
      const search = url.searchParams.get('search')?.toLowerCase() ?? '';
      const status = url.searchParams.get('status');
      const dest = url.searchParams.get('destinationId');
      const page = Number(url.searchParams.get('page') ?? 1);
      const pageSize = Number(url.searchParams.get('pageSize') ?? 20);
      const sort = url.searchParams.get('sortDirection') === 'desc' ? -1 : 1;
      const rows = packages
        .filter(
          (row) =>
            row.name.toLowerCase().includes(search) &&
            (!status || row.status === status) &&
            (!dest || row.destinations.some((link) => link.destinationId === dest)),
        )
        .sort((a, b) => sort * a.name.localeCompare(b.name));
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
    const existing = packages.find((row) => row.id === id);
    if (method === 'GET') return route.fulfill({ json: existing });
    assert.equal(request.headers()['x-tuktuk-csrf'], '1');
    const body = request.postDataJSON();
    if (method === 'POST' && conflict) {
      conflict = false;
      return route.fulfill({
        status: 409,
        json: {
          error: { code: 'PACKAGE_CONFLICT', message: 'The package slug is already in use.' },
        },
      });
    }
    if (action === 'status') {
      existing.status = body.status;
      if (body.status === 'PUBLISHED') existing.publishedAt ??= when;
      return route.fulfill({ json: existing });
    }
    const row = existing ?? { ...template, id: 'created-package' };
    const { itinerary, destinationIds, gallery, ...fields } = body;
    Object.assign(row, fields);
    if (itinerary)
      row.itinerary = itinerary.map((day, i) => ({
        ...day,
        id: day.id ?? 'fixture-day-' + i,
        dayNumber: i + 1,
      }));
    if (destinationIds)
      row.destinations = destinationIds.map((id, position) => ({
        id,
        destinationId: id,
        position,
        name: destination.name,
        status: destination.status,
      }));
    if (gallery) {
      row.gallery = {
        id: 'gallery',
        name: row.name,
        updatedAt: when,
        items: gallery.items.map((item, position) => ({
          ...item,
          id: 'item-' + position,
          asset,
          position,
        })),
      };
    }
    if (!existing) packages.push(row);
    return route.fulfill({ status: existing ? 200 : 201, json: row });
  });

  const shots = resolve('docs/admin/screenshots/phase-7');
  await mkdir(shots, { recursive: true });
  const shot = (name) => page.screenshot({ path: resolve(shots, name + '.png') });
  const heading = (name) => page.getByRole('heading', { name, exact: true });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const link = (name) => page.getByRole('link', { name, exact: true });
  const tab = (name) => page.getByRole('tab', { name });
  const fit = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

  await page.goto(base + '/packages');
  await page.getByText('Loading packages', { exact: true }).waitFor();
  releaseList();
  await page.getByRole('table').waitFor();
  await button('Next Page').click();
  await page.waitForURL(/page=2/);
  await page.getByText('Sample package 21', { exact: true }).waitFor();
  await button('Package').click();
  await page.waitForURL(/sortDirection=desc/);
  const search = page.getByRole('searchbox', { name: 'Search packages' });
  await search.fill('unmatched');
  await heading('No packages found').waitFor();
  await search.fill('Sample package 01');
  await page.getByText('Sample package 01', { exact: true }).waitFor();
  await page.getByLabel('Publication status').selectOption('PUBLISHED');
  await heading('No packages found').waitFor();
  await page.getByLabel('Publication status').selectOption('DRAFT');
  await page.getByText('Sample package 01', { exact: true }).waitFor();
  await page.getByText('Filter by destination', { exact: true }).click();
  await button('Pahalgam (IN)').click();
  await page.waitForURL(/destinationId=/);
  assert.ok(requests.some(([, url]) => url.searchParams.get('destinationId') === destinationId));
  failure = true;
  await page.reload();
  await page.getByText('Could not load packages.').waitFor();
  failure = false;
  await button('Try again').click();
  await page.getByRole('table').waitFor();

  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 920 });
    assert.equal(await fit(), true, `Package list overflows at ${width}`);
    await shot(`list-${width}`);
    if (width === 360) {
      const table = page.getByRole('region', { name: 'Packages table' });
      await table.focus();
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(
        () => document.querySelector('[aria-label="Packages table"]')?.scrollLeft > 0,
      );
    }
    await link('Add package').click();
    await heading('Add package').waitFor();
    assert.equal(await fit(), true, `Package editor overflows at ${width}`);
    await page.getByLabel('Name (required)').focus();
    await page.keyboard.press('Tab');
    assert.ok(
      await page
        .getByLabel('Slug (required)')
        .evaluate((element) => document.activeElement === element),
    );
    if (width === 360 || width === 768) await shot(`form-${width}`);
    if (width !== 1440) {
      await link('Cancel').click();
      await page.getByRole('table').waitFor();
    }
  }

  await button('Save draft').click();
  await page.getByText('Enter a package name.').waitFor();
  const name = page.getByLabel('Name (required)');
  await name.fill('Alpine discovery');
  assert.equal(await page.getByLabel('Slug (required)').inputValue(), 'alpine-discovery');
  page.once('dialog', (dialog) => dialog.dismiss());
  await link('Cancel').click();
  await heading('Add package').waitFor();
  assert.equal(await name.inputValue(), 'Alpine discovery');
  await page.getByLabel('Duration in nights (required)').fill('1');
  await page.getByText('Choose destinations', { exact: true }).click();
  await button('Pahalgam (IN)').click();
  await tab('Basic details').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await tab('Itinerary').evaluate((node) => document.activeElement === node), true);
  await page.keyboard.press('Enter');
  await button('Add day').waitFor();
  await button('Add day').click();
  await page.getByLabel('Day 1 title (required)', { exact: true }).fill('First walk');
  await page
    .getByLabel('Day 1 description (required)', { exact: true })
    .fill('Walk the lower trail.');
  await page.getByLabel('Day 1 destination').selectOption(destinationId);
  await button('Add day').click();
  await page.getByLabel('Day 2 title (required)', { exact: true }).fill('Second walk');
  await page
    .getByLabel('Day 2 description (required)', { exact: true })
    .fill('Walk the upper trail.');
  await button('Move day up').last().click();
  await page.waitForFunction(() =>
    document.querySelector('app-package-itinerary-editor input[formcontrolname="title"]')?.value === 'Second walk',
  );
  assert.equal(
    await page.getByLabel('Day 1 title (required)', { exact: true }).inputValue(),
    'Second walk',
  );
  assert.equal(
    await page.getByLabel('Day 2 title (required)', { exact: true }).inputValue(),
    'First walk',
  );
  await button('Switch to dark mode').click();
  await shot('itinerary-dark-1440');
  await tab('Pricing').click();
  await page.getByLabel('Starting price', { exact: true }).fill('1.001');
  await button('Save draft').click();
  await page.getByText(/Enter a three-letter currency/).waitFor();
  await page.getByLabel('Starting price', { exact: true }).fill('3500.00');
  await tab('Gallery').click();
  await button('Choose existing images').click();
  const picker = page.getByRole('dialog', { name: 'Choose existing images' });
  await picker.getByRole('button', { name: 'Select image', exact: true }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await picker.waitFor({ state: 'hidden' });
  await page.getByText('Cover image', { exact: true }).waitFor();
  await shot('gallery-dark-1440');

  await button('Save draft').click();
  await page.getByText('The package slug is already in use.').waitFor();
  await button('Save draft').click();
  await heading('Alpine discovery').waitFor();
  await page.getByText('From INR 3500.00 per person').waitFor();
  await page.getByText('Day 1 · Second walk').waitFor();
  await link('Edit package').click();
  await heading('Edit package').waitFor();
  await page.getByLabel('Name (required)').fill('Alpine discovery edited');
  await button('Save draft').click();
  await heading('Alpine discovery edited').waitFor();
  await button('Publish').click();
  await page
    .getByRole('alertdialog', { name: 'Publish package' })
    .getByRole('button', { name: 'Publish', exact: true })
    .click();
  await page.locator('.admin-badge').getByText('Published', { exact: true }).first().waitFor();
  await button('Archive').click();
  const dialog = page.getByRole('alertdialog', { name: 'Archive package' });
  await dialog.waitFor();
  await shot('archive-dark-1440');
  await dialog.getByRole('button', { name: 'Archive', exact: true }).click();
  await page.locator('.admin-badge').getByText('Archived', { exact: true }).waitFor();

  await button('Switch to light mode').click();
  await page.unrouteAll({ behavior: 'wait' });
  await page.setViewportSize(viewport);
  console.log('Package browser flows passed at 360, 768, 1024 and 1440px.');
}
