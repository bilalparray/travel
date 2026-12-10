import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const api = '/api/v1/admin/destinations';

export async function verifyDestinations(page, base) {
  const originalViewport = page.viewportSize();
  const date = '2026-12-10T08:00:00.000Z';
  const records = Array.from({ length: 21 }, (_, i) => ({
    id: String(i + 1),
    name: i === 0 ? 'Gulmarg Valley' : `Destination ${String(i + 1).padStart(2, '0')}`,
    slug: i === 0 ? 'gulmarg-valley' : `destination-${i + 1}`,
    countryCode: 'IN',
    region: i === 0 ? 'Kashmir' : null,
    description: i === 0 ? 'Alpine meadows and mountain views.' : null,
    status: i === 0 ? 'PUBLISHED' : 'DRAFT',
    createdAt: date,
    updatedAt: date,
    publishedAt: i === 0 ? date : null,
    galleryId: null,
  }));
  let listFailure = false;
  let writeForbidden = false;
  let releaseList;
  const delay = new Promise((resolve) => {
    releaseList = resolve;
  });
  const requests = [];
  const failure = (status, message) => ({ status, json: { error: { message } } });
  await page.route('**/api/v1/admin/destinations**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const [id, action] = url.pathname.slice(api.length + 1).split('/');
    const method = request.method();
    const data = method === 'GET' ? undefined : request.postDataJSON();
    requests.push([method, url.pathname, url.search, data]);
    if (method !== 'GET') {
      assert.equal(request.headers()['x-tuktuk-csrf'], '1');
      if (writeForbidden)
        return route.fulfill(failure(403, 'You do not have permission for this action.'));
    }
    if (method === 'GET' && !id) {
      await delay;
      if (listFailure) return route.fulfill(failure(500, 'Unexpected server error.'));
      const q = url.searchParams;
      const status = q.get('status');
      const search = q.get('search')?.toLowerCase() ?? '';
      const sortBy = q.get('sortBy') ?? 'name';
      const direction = q.get('sortDirection') === 'desc' ? -1 : 1;
      const page = Number(q.get('page') ?? 1);
      const pageSize = Number(q.get('pageSize') ?? 20);
      const rows = records
        .filter(
          (row) =>
            (!status || row.status === status) &&
            [row.name, row.slug, row.countryCode, row.region].some((value) =>
              value?.toLowerCase().includes(search),
            ),
        )
        .sort((a, b) => direction * a[sortBy].localeCompare(b[sortBy]));
      return route.fulfill({
        json: {
          items: rows.slice((page - 1) * pageSize, page * pageSize),
          total: rows.length,
          page,
          pageSize,
          totalPages: Math.ceil(rows.length / pageSize),
        },
      });
    }
    if (method === 'POST') {
      if (records.some((row) => row.slug === data.slug)) {
        return route.fulfill(failure(409, 'This destination slug is already in use.'));
      }
      const row = {
        ...data,
        id: 'created',
        status: 'DRAFT',
        createdAt: date,
        updatedAt: date,
        publishedAt: null,
        galleryId: null,
      };
      records.push(row);
      return route.fulfill({ status: 201, json: row });
    }
    const row = records.find((candidate) => candidate.id === id);
    if (!row) return route.fulfill(failure(404, 'Destination not found.'));
    if (method === 'PATCH') {
      Object.assign(row, data);
      if (action === 'status' && data.status === 'PUBLISHED') row.publishedAt ??= date;
    }
    return route.fulfill({ json: row });
  });

  const button = (name) => page.getByRole('button', { name, exact: true });
  const heading = (name) => page.getByRole('heading', { name, exact: true });
  const link = (name) => page.getByRole('link', { name, exact: true });
  const gulmarg = page.getByRole('cell', { name: 'Gulmarg Valley gulmarg-valley', exact: true });
  const fit = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  const shots = resolve('docs/admin/screenshots/phase-5');
  await mkdir(shots, { recursive: true });
  const screenshot = (name) => page.screenshot({ path: resolve(shots, name + '.png') });

  await page.goto(base + '/destinations');
  await page.getByText('Loading destinations', { exact: true }).waitFor();
  releaseList();
  await page.getByRole('table').waitFor();
  await button('Next Page').click();
  await page.waitForURL(/page=2/);
  await gulmarg.waitFor();
  await button('Name').click();
  await page.waitForURL(/sortDirection=desc/);
  await gulmarg.waitFor();
  assert.match(page.url(), /page=1/);

  const search = page.getByRole('searchbox', { name: 'Search' });
  await search.fill('unmatched');
  await heading('No destinations found').waitFor();
  await search.fill('Gulmarg');
  await gulmarg.waitFor();
  const filter = page.getByLabel('Publication status');
  await filter.selectOption('DRAFT');
  await heading('No destinations found').waitFor();
  await filter.selectOption('PUBLISHED');
  await gulmarg.waitFor();
  assert.ok(
    requests.some(
      (request) => request[2].includes('search=Gulmarg') && request[2].includes('status=PUBLISHED'),
    ),
  );
  listFailure = true;
  await page.reload();
  await page.getByText('Could not load destinations.', { exact: true }).waitFor();
  assert.equal(await filter.inputValue(), 'PUBLISHED');
  listFailure = false;
  await button('Try again').click();
  await page.getByRole('table').waitFor();

  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await fit(), true, `destination list overflow at ${width}px`);
    await screenshot(`list-${width}`);
    if (width === 360) {
      const tableRegion = page.getByRole('region', { name: 'Destinations table' });
      assert.equal(await tableRegion.evaluate((node) => node.scrollWidth > node.clientWidth), true);
      await tableRegion.focus();
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(
        () => document.querySelector('[aria-label="Destinations table"]')?.scrollLeft > 0,
      );
    }
    await link('Add destination').click();
    await heading('Add destination').waitFor();
    assert.equal(await fit(), true, `destination form overflow at ${width}px`);
    const name = page.getByLabel('Name (required)');
    await name.focus();
    await page.keyboard.press('Tab');
    assert.equal(
      await page.getByLabel('Slug (required)').evaluate((node) => document.activeElement === node),
      true,
    );
    if (width === 360) await screenshot('form-360');
    if (width !== 1440) {
      await link('Cancel').click();
      await page.getByRole('table').waitFor();
    }
  }
  await button('Switch to dark mode').click();
  await screenshot('form-dark-1440');
  await button('Save destination').click();
  await page.getByText('Enter a name up to 180 characters.').waitFor();
  const name = page.getByLabel('Name (required)');
  const slug = page.getByLabel('Slug (required)');
  await name.fill('Gulmarg Valley');
  await page.getByLabel('Country code (required)').fill('in');
  assert.equal(await slug.inputValue(), 'gulmarg-valley');
  await button('Save destination').click();
  await page.getByText('This destination slug is already in use.').waitFor();
  assert.equal(await name.inputValue(), 'Gulmarg Valley');

  page.once('dialog', (dialog) => dialog.dismiss());
  await link('Cancel').click();
  await heading('Add destination').waitFor();
  assert.equal(await name.inputValue(), 'Gulmarg Valley');

  await name.fill('Pahalgam Meadows');
  writeForbidden = true;
  await button('Save destination').click();
  await page.getByText('You do not have permission for this action.').waitFor();
  writeForbidden = false;
  await button('Save destination').click();
  await heading('Pahalgam Meadows').waitFor();
  await page.getByText('Destination created', { exact: true }).waitFor();
  await link('Edit destination').click();
  await heading('Edit destination').waitFor();
  await page.getByLabel('Region').fill('Kashmir');
  await button('Save destination').click();
  await heading('Pahalgam Meadows').waitFor();
  await page.getByText('Kashmir', { exact: true }).waitFor();
  await page.getByText('Destination updated', { exact: true }).waitFor();

  await button('Publish').click();
  let dialog = page.getByRole('alertdialog', { name: 'Publish destination' });
  await dialog.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.locator('.admin-badge').getByText('Published').waitFor();
  await link('Edit destination').click();
  await page.getByText('The slug is fixed after first publication.').waitFor();
  assert.equal(await page.getByLabel('Slug (required)').isDisabled(), true);
  await link('Cancel').click();
  await button('Archive').click();
  dialog = page.getByRole('alertdialog', { name: 'Archive destination' });
  await screenshot('archive-confirmation-dark-1440');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.locator('.admin-badge').getByText('Published').waitFor();
  await button('Archive').click();
  await dialog.getByRole('button', { name: 'Archive', exact: true }).click();
  await page.locator('.admin-badge').getByText('Archived').waitFor();
  await page.getByText('Destination status updated', { exact: true }).last().waitFor();

  await link('Back to destinations').click();
  await page.getByRole('table').waitFor();
  await screenshot('list-dark-1440');
  await button('Switch to light mode').click();
  await page.unroute('**/api/v1/admin/destinations**');
  await page.setViewportSize(originalViewport);
  console.log('Destination browser flows passed at 360, 768, 1024 and 1440px.');
}
