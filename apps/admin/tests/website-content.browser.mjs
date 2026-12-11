import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { defaultHomepageSections } from '@tuktuk/shared';

const { chromium } = await import(process.env.ADMIN_PLAYWRIGHT
  ? pathToFileURL(resolve(process.env.ADMIN_PLAYWRIGHT)).href : 'playwright-core');
const dist = resolve('apps/admin/dist/admin/browser');
const screenshots = resolve('docs/website/screenshots/phase-13');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const updatedAt = '2026-12-11T09:00:00.000Z';
let owner = true;
const settings = { updatedAt, heroVisible: true, sections: defaultHomepageSections(), gallery: null };
const rows = {
  banners: [{ id: 'banner', title: 'River valley', subtitle: 'Explore the region', position: 1, status: 'DRAFT', updatedAt }],
  videos: [{ id: 'video', title: 'Travel film', description: 'A short travel film', youtubeId: 'dQw4w9WgXcQ', isShort: true, position: 0, status: 'PUBLISHED', updatedAt }],
  faqs: [{ id: 'faq', question: 'Where can I ask about a trip?', answer: 'Send an inquiry from Contact.', position: 0, status: 'PUBLISHED', updatedAt }],
  benefits: [{ id: 'benefit', title: 'Planning support', description: 'Ask about an itinerary', icon: 'map', position: 0, status: 'PUBLISHED', updatedAt }],
};
async function body(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks));
}
const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const json = (data, status = 200) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
  if (pathname === '/api/v1/auth/me') return json({
    id: 'fixture-admin', displayName: 'Fixture Administrator', role: owner ? 'OWNER' : 'MANAGER', email: 'owner@example.test',
  });
  if (pathname === '/api/v1/public/settings') return json({ name: 'TukTuk' });
  if (pathname === '/api/v1/admin/website/settings') {
    if (req.method === 'PATCH') {
      assert.equal(req.headers['x-tuktuk-csrf'], '1');
      Object.assign(settings, await body(req));
    }
    return json(settings);
  }
  const match = pathname.match(/^\/api\/v1\/admin\/website\/content(?:\/([^/]+))?$/);
  if (match) {
    if (req.method === 'POST' || req.method === 'PATCH') {
      assert.equal(req.headers['x-tuktuk-csrf'], '1');
      const input = await body(req);
      const record = rows[input.kind].find(row => row.id === match[1]);
      if (record) Object.assign(record, input);
      else rows[input.kind].push({ ...input, id: 'new-record', updatedAt });
      return json(input, req.method === 'POST' ? 201 : 200);
    }
    const items = rows[match[1]] ?? [];
    return json({ items, page: 1, pageSize: 20, total: items.length });
  }
  try {
    const extension = extname(pathname);
    const file = extension ? resolve(dist, '.' + pathname) : resolve(dist, 'index.html');
    if (!file.startsWith(dist + sep)) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': types[extension] || 'text/html' }).end(await readFile(file));
  } catch { res.end(); }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  await mkdir(screenshots, { recursive: true });
  browser = await chromium.launch(process.env.ADMIN_BROWSER ? { executablePath: process.env.ADMIN_BROWSER } : {});
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  await page.route('https://www.youtube-nocookie.com/**', route => route.fulfill({ body: 'Fixture player', contentType: 'text/plain' }));
  const paths = [
    ['homepage', 'Homepage settings'], ['banners', 'Hero banners'], ['videos', 'Travel videos'],
    ['gallery', 'Homepage gallery'], ['benefits', 'Agency benefits'], ['faqs', 'FAQs'],
  ];
  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    for (const [path, title] of paths) {
      await page.goto(base + '/website/' + path);
      await page.getByRole('heading', { name: title, exact: true }).waitFor();
      if (path === 'homepage') await page.getByRole('button', { name: 'Save homepage settings' }).waitFor();
      if (path === 'videos') await page.getByText('Travel film', { exact: true }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path + ' at ' + width);
      if (path === 'homepage' && width === 1440) {
        await page.getByRole('button', { name: 'Switch to dark mode' }).click();
        await page.screenshot({ path: resolve(screenshots, 'admin-homepage-dark-1440.png'), fullPage: true });
        await page.getByRole('button', { name: 'Switch to light mode' }).click();
      }
      if (path === 'videos' && width === 360) {
        await page.getByRole('button', { name: 'Edit', exact: true }).click();
        await page.screenshot({ path: resolve(screenshots, 'admin-videos-360.png'), fullPage: true });
      }
    }
  }
  await page.goto(base + '/website/homepage');
  await page.getByRole('button', { name: 'Move Travel videos up' }).click();
  await page.getByRole('checkbox', { name: 'Show FAQs' }).uncheck();
  await page.getByRole('button', { name: 'Save homepage settings' }).click();
  await page.getByText('Homepage settings saved', { exact: true }).waitFor();
  assert.equal(settings.sections[3].type, 'videos');
  assert.equal(settings.sections.find(section => section.type === 'faqs').visible, false);
  await page.goto(base + '/website/videos');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  assert.equal(await page.locator('iframe').count(), 0);
  await page.getByRole('button', { name: 'Load video preview' }).click();
  assert.equal(await page.locator('iframe').getAttribute('src'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  await page.getByLabel('Title', { exact: true }).fill('Updated travel film');
  await page.getByRole('button', { name: 'Save content', exact: true }).click();
  await page.getByText('Updated travel film', { exact: true }).waitFor();
  owner = false;
  await page.goto(base + '/website/videos');
  await page.waitForURL('**/dashboard');
  assert.deepEqual(errors, []);
  console.log('Website Content admin checks passed at 360, 768, 1024 and 1440 pixels.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
