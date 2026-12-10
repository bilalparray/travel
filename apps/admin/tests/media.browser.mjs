import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

const mediaPath = '/api/v1/admin/media';
const destPath = '/api/v1/admin/destinations/media-preview';
const time = '2026-12-10T09:00:00.000Z';

export async function verifyMedia(page, base) {
  const viewport = page.viewportSize();
  const png = await sharp({ create: { width: 48, height: 32, channels: 3, background: '#2a9d8f' } })
    .png()
    .toBuffer();
  const image = {
    id: 'first',
    url: 'https://ik.imagekit.io/test/mountain.png',
    width: 48,
    height: 32,
    mimeType: 'image/png',
    defaultAltText: 'Mountain image',
    used: false,
    createdAt: time,
    updatedAt: time,
  };
  const records = [image];
  let uploads = 0;
  let release;
  const waiting = new Promise((resolveUpload) => {
    release = resolveUpload;
  });
  let listError = false;
  let gallery = null;
  const destination = {
    id: 'media-preview',
    name: 'Gallery fixture',
    slug: 'gallery-fixture',
    countryCode: 'IN',
    region: 'Test',
    description: null,
    status: 'ARCHIVED',
    galleryId: null,
    publishedAt: time,
    createdAt: time,
    updatedAt: time,
  };
  const error = (status, code, message) => ({ status, json: { error: { code, message } } });
  await page.route('https://ik.imagekit.io/test/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: png }),
  );
  await page.route('**/api/v1/admin/media**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    if (url.pathname === mediaPath + '/limits') {
      return route.fulfill({ json: { maxFileBytes: 5 * 1024 * 1024, maxBatchSize: 10 } });
    }
    if (url.pathname === mediaPath + '/upload' && method === 'POST') {
      assert.equal(request.headers()['x-tuktuk-csrf'], '1');
      const attempt = ++uploads;
      await waiting;
      if (attempt === 1)
        return route.fulfill(
          error(429, 'MEDIA_UPLOAD_BUSY', 'Uploads are busy. Try again shortly.'),
        );
      const added = { ...image, id: 'uploaded-' + attempt, defaultAltText: null };
      records.push(added);
      return route.fulfill({ status: 201, json: added });
    }
    if (url.pathname === mediaPath) {
      if (listError) return route.fulfill(error(500, 'INTERNAL_ERROR', 'Unexpected server error.'));
      const query = url.searchParams.get('search')?.toLowerCase() ?? '';
      const items = records.filter((record) =>
        (record.defaultAltText ?? '').toLowerCase().includes(query),
      );
      return route.fulfill({
        json: {
          items,
          page: 1,
          pageSize: 20,
          total: items.length,
          totalPages: items.length ? 1 : 0,
        },
      });
    }
    if (method === 'PATCH') {
      assert.equal(request.headers()['x-tuktuk-csrf'], '1');
      image.defaultAltText = request.postDataJSON().defaultAltText;
    }
    return route.fulfill({ json: image });
  });
  await page.route('**' + destPath + '**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith('/gallery')) return route.fulfill({ json: gallery });
    if (request.method() === 'PATCH') {
      const input = request.postDataJSON().gallery;
      const items = input.items.map((entry, position) => ({
        ...entry,
        id: 'item-' + position,
        position,
        asset: records.find((record) => record.id === entry.mediaAssetId),
      }));
      gallery = items.length
        ? { id: 'gallery-id', name: destination.name, updatedAt: time, items }
        : null;
      destination.galleryId = gallery?.id ?? null;
    }
    return route.fulfill({ json: destination });
  });

  const shots = resolve('docs/admin/screenshots/phase-6');
  await mkdir(shots, { recursive: true });
  const shot = (name) => page.screenshot({ path: resolve(shots, name + '.png') });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const heading = (name) => page.getByRole('heading', { name, exact: true });
  const fit = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const open = async () => {
    await button('Upload images').click();
    await page.getByRole('dialog', { name: 'Upload images' }).getByLabel('Choose images').waitFor();
  };
  const uploadDialog = page.getByRole('dialog', { name: 'Upload images' });
  await page.goto(base + '/media');
  await heading('Media').waitFor();
  await page.getByText('Mountain image', { exact: true }).waitFor();
  const search = page.getByRole('searchbox', { name: 'Search images' });
  await search.fill('missing');
  await heading('No images found').waitFor();
  await search.fill('');
  await page.getByText('Mountain image', { exact: true }).waitFor();
  listError = true;
  await page.reload();
  await page.getByText('Could not load images.', { exact: true }).waitFor();
  listError = false;
  await button('Try again').click();
  await page.getByText('Mountain image', { exact: true }).waitFor();

  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await fit(), true, `media library overflow at ${width}px`);
    await shot(`library-${width}`);
    await button('Upload images').focus();
    await page.keyboard.press('Enter');
    await uploadDialog.getByLabel('Choose images').waitFor();
    assert.equal(await fit(), true, `upload dialog overflow at ${width}px`);
    if (width === 360) await shot('upload-360');
    await uploadDialog.getByRole('button', { name: 'Close', exact: true }).last().click();
    await uploadDialog.waitFor({ state: 'hidden' });
  }
  await open();
  const input = uploadDialog.getByLabel('Choose images');
  await input.setInputFiles({
    name: 'invalid.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg/>'),
  });
  await uploadDialog.getByText('Unsupported or oversized images: invalid.svg').waitFor();
  await input.setInputFiles(
    ['first.png', 'second.png'].map((name) => ({ name, mimeType: 'image/png', buffer: png })),
  );
  assert.equal(await uploadDialog.locator('img').count(), 2);
  await button('Start upload').click();
  await uploadDialog.getByRole('progressbar').first().waitFor();
  await shot('upload-progress-1440');
  release();
  await uploadDialog.getByText('Uploads are busy. Try again shortly.').waitFor();
  await uploadDialog.getByText('Uploaded', { exact: true }).waitFor();
  await button('Retry').click();
  await uploadDialog.getByText('Uploaded', { exact: true }).nth(1).waitFor();
  await uploadDialog.getByRole('button', { name: 'Close', exact: true }).last().click();
  await uploadDialog.waitFor({ state: 'hidden' });

  await page.getByRole('link', { name: 'View image' }).first().click();
  await heading('Image details').waitFor();
  await page.getByLabel('Default alt text').fill('Mountain at sunrise');
  await button('Save alt text').click();
  await page.getByText('Alt text saved', { exact: true }).waitFor();

  await page.goto(base + '/destinations/media-preview/edit');
  await heading('Edit destination').waitFor();
  await button('Switch to dark mode').click();
  assert.equal(await page.locator('html.admin-dark').count(), 1);
  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await button('Choose existing images').click();
    const picker = page.getByRole('dialog', { name: 'Choose existing images' });
    await picker.getByRole('button', { name: 'Select image', exact: true }).first().waitFor();
    assert.equal(await fit(), true, `picker overflow at ${width}px`);
    if (width === 360 || width === 1440) await shot(`picker-dark-${width}`);
    if (width === 1440) {
      await picker
        .getByRole('article')
        .nth(0)
        .getByRole('button', { name: 'Select image' })
        .click();
      await picker
        .getByRole('article')
        .nth(1)
        .getByRole('button', { name: 'Select image' })
        .click();
    }
    await picker.getByRole('button', { name: 'Done', exact: true }).click();
    await picker.waitFor({ state: 'hidden' });
    assert.equal(await fit(), true, `gallery editor overflow at ${width}px`);
  }
  await button('Set cover').last().click();
  const editor = page.getByRole('region', { name: 'Gallery editor' });
  const cover = editor.locator('[data-media-id="uploaded-2"]');
  await cover.getByText('Cover image', { exact: true }).waitFor();
  await cover.getByLabel('Alt text for image 1', { exact: true }).fill('Cover caption');
  assert.equal(await editor.locator('[data-media-id="first"]').getByRole('textbox').inputValue(), '');
  await shot('gallery-editor-dark-1440');
  await button('Save destination').click();
  await heading('Gallery fixture').waitFor();
  assert.equal(gallery.items[0].asset.id, 'uploaded-2');
  assert.equal(gallery.items[0].altTextOverride, 'Cover caption');
  assert.equal(gallery.items[1].altTextOverride, null);
  await page
    .getByRole('region', { name: 'Destination gallery' })
    .getByText('Cover image')
    .waitFor();
  await page.getByRole('link', { name: 'Edit destination' }).click();
  await button('Remove gallery').click();
  const dialog = page.getByRole('alertdialog', { name: 'Remove gallery' });
  await dialog.waitFor();
  await shot('remove-gallery-confirmation-dark-1440');
  await dialog.getByRole('button', { name: 'Remove gallery', exact: true }).click();
  await button('Save destination').click();
  await heading('Gallery fixture').waitFor();
  assert.equal(gallery, null);

  await button('Switch to light mode').click();
  await page.unrouteAll({ behavior: 'wait' });
  await page.setViewportSize(viewport);
  console.log(
    'Media library, upload and destination gallery browser flows passed at 360, 768, 1024 and 1440px.',
  );
}
