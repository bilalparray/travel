import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { verifyBookings } from './bookings.browser.mjs';

const kinds = ['destinations', 'packages', 'hotels', 'cars'];
const settings = {
  name: 'TukTuk',
  fullName: 'TukTuk Tours & Travels',
  tagline: 'Explore More, Travel Better',
  logo: null,
  logoUrl: null,
  faviconUrl: null,
  email: 'fixture@example.test',
  phone: null,
  whatsapp: null,
  address: null,
  socialLinks: { facebook: null, instagram: null, youtube: null },
  currency: 'INR',
  timezone: 'Asia/Kolkata',
};
const image = {
  url: '/images/valley-hero.webp',
  width: 1600,
  height: 1067,
  alt: 'A river winding through a mountain valley',
};
const image2 = {
  ...image,
  url: '/images/valley-hero.webp?view=2',
  alt: 'Mountain valley from above',
};
const general = {
  description: 'A quiet mountain valley with clear rivers and sweeping views.',
  cover: image,
};
const dest = {
  ...general,
  kind: 'destinations',
  slug: 'river-valley',
  name: 'River Valley',
  region: 'Kashmir',
  countryCode: 'IN',
};
const destination = { slug: dest.slug, name: dest.name };
const rate = (amount, currencyCode = 'INR') => ({ amount, currencyCode });
const tour = {
  ...general,
  kind: 'packages',
  slug: 'valley-walking-tour',
  name: 'Valley Walking Tour',
  category: 'ADVENTURE',
  pricingType: 'PER_PERSON',
  durationNights: 1,
  destinations: [destination],
  price: rate('4500.35'),
  discountedPrice: rate('4200.27'),
};
const hotel = {
  ...general,
  kind: 'hotels',
  slug: 'riverside-lodge',
  name: 'Riverside Lodge',
  category: 'HOTEL',
  destination,
  starRating: 4,
  prices: [rate('3200.15')],
};
const category = { name: 'Van', code: 'VAN' };
const car = {
  ...general,
  kind: 'cars',
  slug: 'valley-shuttle',
  name: 'Valley Shuttle',
  category,
  seats: 5,
  luggageCapacity: 2,
  pricingType: 'PER_KILOMETRE',
  price: rate('18.35'),
  cover: null,
};
const records = { destinations: dest, packages: tour, hotels: hotel, cars: car };
const detail = { gallery: [image, image2], seoTitle: null, seoDescription: null, youtubeId: null };
const details = {
  destinations: { ...dest, ...detail, packages: [tour], hotels: [hotel] },
  packages: {
    ...tour,
    ...detail,
    overview: general.description,
    minTravellers: 2,
    maxTravellers: 6,
    itinerary: [{ dayNumber: 1, title: 'Arrival', description: 'Walk by the river.', destination }],
    inclusions: ['Guided walk'],
    exclusions: ['Flights'],
    accommodationDetails: null,
    transportationDetails: null,
    mealDetails: null,
    importantInformation: null,
    cancellationPolicy: null,
    related: [],
    seoTitle: 'Walk the River Valley',
    seoDescription: 'An overnight tour of the river valley.',
    youtubeId: 'dQw4w9WgXcQ',
  },
  hotels: {
    ...hotel,
    ...detail,
    address: 'Riverside Road',
    checkInTime: '14:30:00',
    checkOutTime: '11:00:00',
    mapsUrl: 'https://maps.app.goo.gl/example',
    cancellationPolicy: null,
    mealPlans: ['BREAKFAST'],
    amenities: ['Wi-Fi'],
    rooms: [
      {
        slug: 'river-suite',
        name: 'River Suite',
        description: 'A room overlooking the river.',
        maxGuests: 3,
        price: rate('3200.15'),
        gallery: [image],
      },
    ],
  },
  cars: {
    ...car,
    ...detail,
    gallery: [],
    manufacturer: 'Sample Motors',
    model: 'Tourer',
    transmission: 'AUTOMATIC',
    hasAc: true,
    driverIncluded: true,
    includedCharges: 'Driver',
    excludedCharges: 'Parking',
    termsAndConditions: null,
  },
};
let fail = false;
let empty = false;
let homepageContent;
const inquiryAttempts = [];
const fixture = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const [kind, slug] = url.pathname.slice('/api/v1/public/'.length).split('/');
  res.setHeader('Content-Type', 'application/json');
  let data;
  if (kind === 'inquiries' && req.method === 'POST') {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      inquiryAttempts.push({ key: req.headers['idempotency-key'], body: JSON.parse(raw) });
      if (inquiryAttempts.length === 1) {
        res.writeHead(503).end(JSON.stringify({ error: { message: 'Temporary failure' } }));
      } else {
        res.writeHead(201).end(JSON.stringify({ received: true }));
      }
    });
    return;
  }
  if (kind === 'bookings' && req.method === 'POST') {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      const request = JSON.parse(raw);
      if (slug === 'track') {
        if (request.reference === 'TT-BROWSER-BOOKING' && request.phone === '+12025550102') {
          res.writeHead(200).end(JSON.stringify({ status: 'CONFIRMED' }));
        } else {
          res.writeHead(404).end(JSON.stringify({ error: { message: 'No booking matches.' } }));
        }
        return;
      }
      res.writeHead(201).end(JSON.stringify({
        reference: 'TT-BROWSER-BOOKING', type: request.details.type, status: 'PENDING', message: 'Request received.',
      }));
    });
    return;
  } else if (fail && kind !== 'settings') {
    res.statusCode = 503;
    data = {};
  } else if (kind === 'settings') data = settings;
  else if (kind === 'home')
    data = { ...Object.fromEntries(kinds.map((key) => [key, empty ? [] : [records[key]]])),
      ...(homepageContent ? { content: homepageContent } : {}) };
  else if (kind === 'sitemap') {
    const key = url.searchParams.get('kind');
    data = { paths: ['/' + key + '/' + records[key].slug] };
  } else if (slug && details[kind]?.slug === slug) data = details[kind];
  else if (!slug && records[kind]) {
    const page = Number(url.searchParams.get('page') ?? 1);
    const query = (url.searchParams.get('search') ?? '').toLowerCase();
    const seats = Number(url.searchParams.get('minSeats') ?? 0);
    const items =
      empty ||
      !records[kind].name.toLowerCase().includes(query) ||
      (kind === 'cars' && seats > car.seats)
        ? []
        : [{ ...records[kind], ...(page === 2 && { name: 'Second ' + records[kind].name }) }];
    data = {
      items,
      total: items.length ? 13 : 0,
      totalPages: items.length ? 2 : 0,
      page,
      pageSize: 12,
      ...(kind === 'cars' && { categories: [category] }),
      ...(['packages', 'hotels'].includes(kind) && { destinations: [destination] }),
    };
  } else {
    res.statusCode = 404;
    data = {};
  }
  res.end(JSON.stringify(data));
});
fixture.listen(0, '127.0.0.1');
await once(fixture, 'listening');
process.env.PUBLIC_SERVER_API_BASE =
  'http://127.0.0.1:' + fixture.address().port + '/api/v1/public';
process.env.PUBLIC_SITE_ORIGIN = 'https://travel.example.test';
process.env.PUBLIC_INDEXING = 'true';
process.env.NODE_ENV = 'production';

const { reqHandler } = await import('../dist/website/server/server.mjs');
const website = createServer((req, res) =>
  reqHandler(req, res, () => {
    res.statusCode = 404;
    res.end();
  }),
);
website.listen(0, '127.0.0.1');
await once(website, 'listening');
const base = 'http://127.0.0.1:' + website.address().port;
let browser;
async function html(path, expected = 200) {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, expected, path);
  return response.text();
}

try {
  const serverHome = await html('/');
  const health = await fetch(base + '/healthz');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok' });
  assert.equal(health.headers.get('cache-control'), 'no-store');
  const favicon = await fetch(base + '/favicon.ico');
  assert.equal(favicon.status, 200);
  assert.match(favicon.headers.get('cache-control'), /must-revalidate/);
  const fingerprinted = serverHome.match(/src="([^"]+-[A-Z0-9]{8}\.js)"/)?.[1];
  assert.ok(fingerprinted, 'A fingerprinted script should be present in the production build.');
  const staticScript = await fetch(new URL(fingerprinted, base));
  assert.equal(staticScript.status, 200);
  assert.match(staticScript.headers.get('cache-control'), /immutable/);
  assert.ok(/<h1[^>]*>\s*Find your next/.test(serverHome), 'SSR homepage heading is missing.');
  assert.ok(serverHome.includes('What kind of trip are you planning?'));
  assert.ok(!serverHome.includes('Frequently asked questions'));
  for (const key of kinds) {
    const item = records[key];
    assert.ok(serverHome.includes(item.name));
    assert.ok((await html('/' + key)).includes(item.name));
    const markup = await html('/' + key + '/' + item.slug);
    assert.ok(markup.includes(item.name));
    assert.match(markup, /rel="canonical"/);
    assert.ok(markup.includes('https://travel.example.test/' + key + '/' + item.slug));
  }
  const packageMarkup = await html('/packages/valley-walking-tour');
  assert.match(packageMarkup, /<title>Walk the River Valley \| TukTuk<\/title>/);
  assert.match(packageMarkup, /INR 4200\.27 per person/);
  assert.match(packageMarkup, /Day 1/);
  assert.match(await html('/hotels/riverside-lodge'), /INR 3200\.15 per room per night/);
  assert.match(await html('/cars/valley-shuttle'), /INR 18\.35 per kilometre/);
  assert.match(await html('/about'), /About Us/);
  assert.match(await html('/contact'), /fixture@example.test/);
  const privacy = await html('/privacy-policy');
  assert.match(privacy, /Information we collect/);
  assert.match(privacy, /TukTuk Tours &amp; Travels/);
  assert.match(await html('/terms-and-conditions'), /Booking requests and confirmation/);
  settings.description = 'Configured agency description';
  settings.about = 'Configured agency introduction';
  settings.privacyPolicy = 'Configured privacy notice <script>unsafe()</script>';
  settings.termsAndConditions = 'Configured booking terms';
  settings.footerHeading = 'Configured footer heading';
  settings.contactMessage = 'Configured contact message';
  assert.match(await html('/about'), /Configured agency introduction/);
  const customPrivacy = await html('/privacy-policy');
  assert.match(customPrivacy, /Configured privacy notice/);
  assert.doesNotMatch(customPrivacy, /<script>unsafe\(\)<\/script>/);
  assert.match(await html('/terms-and-conditions'), /Configured booking terms/);
  assert.match(await html('/contact'), /Configured contact message/);
  assert.match(await html('/'), /Configured footer heading/);
  for (const key of ['description', 'about', 'privacyPolicy', 'termsAndConditions', 'footerHeading', 'contactMessage']) delete settings[key];
  assert.match(await html('/packages/not-here', 404), /Page not found/);
  assert.match(await html('/unknown-route', 404), /Page not found/);
  assert.match(await html('/robots.txt'), /Sitemap: https:\/\/travel.example.test\/sitemap.xml/);
  const sitemap = await html('/sitemap.xml');
  assert.match(sitemap, /<loc>https:\/\/travel.example.test\/cars\/valley-shuttle<\/loc>/);
  assert.doesNotMatch(sitemap, /privacy-policy|not-here|http:\/\/127/);
  fail = true;
  assert.match(await html('/destinations', 503), /temporarily unavailable/);
  fail = false;
  empty = true;
  assert.match(await html('/'), /The catalogue is being prepared/);
  assert.match(await html('/cars'), /No results found/);
  empty = false;

  const { chromium } = await import(
    process.env.WEBSITE_PLAYWRIGHT
      ? pathToFileURL(resolve(process.env.WEBSITE_PLAYWRIGHT)).href
      : 'playwright-core'
  );
  browser = await chromium.launch(
    process.env.WEBSITE_BROWSER ? { executablePath: process.env.WEBSITE_BROWSER } : {},
  );
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  const requests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (event) => {
    if (event.type() === 'error' && /NG05\d+/.test(event.text())) errors.push(event.text());
  });
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/public')) requests.push(request.url());
  });
  const folder = resolve('docs/website/screenshots/phase-10');
  await mkdir(folder, { recursive: true });
  const shot = (name) => process.env.BOOKING_BROWSER_SKIP_PHASE10_SCREENSHOTS ? Promise.resolve() :
    page.screenshot({
      path: resolve(folder, name + '.png'),
      animations: 'disabled',
      fullPage: true,
    });
  if (!process.env.PHASE13_BROWSER_ONLY) {
  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    assert.deepEqual(requests.splice(0), [], 'Initial hydration repeated public API requests.');
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    if (width < 1024) {
      const menu = page.getByRole('button', { name: 'Menu', exact: true });
      await menu.focus();
      await page.keyboard.press('Enter');
      await nav.getByRole('link', { name: 'Destinations' }).waitFor();
      await page.keyboard.press('Escape');
      await nav.waitFor({ state: 'hidden' });
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (width < 1024) await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await nav.getByRole('link', { name: 'Track booking', exact: true }).click();
    await page.waitForURL('**/track-booking');
    await page.getByRole('heading', { name: 'Track a booking', exact: true }).waitFor();
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    const contrast = await page.locator('.button-gold').evaluate((node) => {
      const style = getComputedStyle(node);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d');
      const luminance = (color) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3)
          .map((value) => value / 255)
          .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
          .reduce((sum, value, channel) => sum + value * [0.2126, 0.7152, 0.0722][channel], 0);
      };
      const values = [luminance(style.color), luminance(style.backgroundColor)];
      return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
    });
    assert.ok(contrast >= 4.5, 'Homepage action contrast is below 4.5:1.');
    if ([360, 1440].includes(width)) await shot('home-' + width);
    for (const kind of kinds) {
      await page.goto(base + '/' + kind, { waitUntil: 'networkidle' });
      await page.getByRole('link', { name: records[kind].name, exact: true }).waitFor();
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        kind + ' overflow at ' + width,
      );
      await page.goto(base + '/' + kind + '/' + records[kind].slug, { waitUntil: 'networkidle' });
      await page
        .getByRole('heading', { level: 1, name: records[kind].name, exact: true })
        .waitFor();
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        kind + ' detail overflow at ' + width,
      );
      if (kind === 'packages' && [360, 1440].includes(width)) await shot('package-' + width);
    }
  }
  await verifyBookings(page, base);
  await page.goto(base + '/cars');
  await page.locator('.image-placeholder').first().waitFor();
  await page.getByRole('link', { name: 'Next', exact: true }).click();
  await page.waitForURL(/page=2/);
  await page.getByRole('link', { name: 'Second Valley Shuttle' }).waitFor();
  const search = page.getByRole('searchbox', { name: 'Search' });
  await search.fill('No matching vehicle');
  await page.getByRole('heading', { name: 'No results found' }).waitFor();
  await search.fill('Valley');
  await page.getByRole('link', { name: 'Valley Shuttle', exact: true }).waitFor();
  await page.getByLabel('Category').selectOption('VAN');
  await page.waitForURL(/category=VAN/);
  await page.getByLabel('Minimum passenger seats').fill('6');
  await page.getByLabel('Minimum passenger seats').press('Tab');
  await page.getByRole('heading', { name: 'No results found' }).waitFor();
  await page.goto(base + '/packages/valley-walking-tour', { waitUntil: 'networkidle' });
  const galleryImage = page.getByRole('button', {
    name: 'View image 2: Mountain valley from above',
  });
  await galleryImage.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'View image 2: Mountain valley from above', pressed: true }).waitFor();
  assert.equal(await galleryImage.getAttribute('aria-pressed'), 'true');
  assert.equal(await galleryImage.evaluate((node) => getComputedStyle(node).outlineStyle), 'solid');
  assert.equal(await page.locator('iframe').count(), 0);
  await page.route('https://www.youtube-nocookie.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Video fixture</title>' }),
  );
  await page.getByRole('button', { name: 'Load YouTube video' }).click();
  assert.equal(
    await page.locator('iframe').getAttribute('src'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
  );
  await page.goto(base + '/hotels/riverside-lodge');
  assert.equal(
    await page.getByRole('link', { name: /View on Google Maps/ }).getAttribute('href'),
    'https://maps.app.goo.gl/example',
  );
  let releaseListing;
  const pendingListing = new Promise((resolveListing) => {
    releaseListing = resolveListing;
  });
  await page.route('**/api/v1/public/destinations', async (route) => {
    await pendingListing;
    await route.continue();
  });
  const loader = page.getByRole('status').filter({ hasText: 'Loading page' });
  try {
    await page.getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: 'Destinations', exact: true }).click();
    await loader.waitFor({ state: 'visible' });
    assert.equal(await page.getByRole('main').getAttribute('aria-busy'), 'true');
  } finally {
    releaseListing();
  }
  await page.getByRole('heading', { name: 'Destinations', exact: true }).waitFor();
  await loader.waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('main').getAttribute('aria-busy'), null);
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.getByRole('link', { name: /Adventure Itineraries with an outdoor focus/ }).click();
  await page.waitForURL(/packages\?category=ADVENTURE/);
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.getByLabel('Search in').selectOption('cars');
  await page.getByRole('searchbox', { name: 'Search the catalogue' }).fill('Valley');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.waitForURL(/cars\?search=Valley/);
  await page.getByRole('link', { name: 'Valley Shuttle', exact: true }).waitFor();
  const phase12 = resolve('docs/agency/screenshots');
  await mkdir(phase12, { recursive: true });
  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base + '/contact', { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Send an inquiry' }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (!process.env.BOOKING_BROWSER_SKIP_BOOKING_SCREENSHOTS && [360, 1440].includes(width)) await page.screenshot({
      path: resolve(phase12, 'contact-' + width + '.png'), fullPage: true, animations: 'disabled',
    });
  }
  const inquiry = page.getByRole('region', { name: 'Send an inquiry' });
  const send = inquiry.getByRole('button', { name: 'Send inquiry' });
  await send.click();
  await inquiry.getByText('Enter your name.').waitFor();
  assert.equal(await inquiry.getByText('Enter your name.').evaluate(el => getComputedStyle(el).color), 'rgb(185, 28, 28)');
  assert.equal(inquiryAttempts.length, 0);
  await inquiry.getByLabel(/^Name/).fill('Synthetic Inquiry Guest');
  await inquiry.getByLabel(/^Mobile number/).fill('98765 43210');
  await inquiry.getByLabel(/^Email/).fill('guest@example.test');
  await inquiry.getByLabel(/^Message/).fill('Please send itinerary information.');
  await send.click();
  await inquiry.getByText('We could not confirm receipt.').waitFor();
  await send.click();
  await inquiry.getByRole('status').getByText('Your inquiry was received.', { exact: false }).waitFor();
  assert.equal(inquiryAttempts.length, 2);
  assert.equal(inquiryAttempts[0].body.phone, '+919876543210');
  assert.ok(inquiryAttempts[0].key);
  assert.deepEqual(inquiryAttempts[0], inquiryAttempts[1]);
  }
  const phase13 = resolve('docs/website/screenshots/phase-13');
  await mkdir(phase13, { recursive: true });
  const capture = name => process.env.BOOKING_BROWSER_SKIP_BOOKING_SCREENSHOTS ? Promise.resolve() :
    page.screenshot({ path: resolve(phase13, name + '.png'), fullPage: true, animations: 'disabled' });
  homepageContent = {
    banners: [
      { id: 'valley', title: 'Explore the river valley', subtitle: 'Travel ideas for your next trip', image,
        ctaLabel: 'See destinations', ctaPath: '/destinations' },
      { id: 'planning', title: 'Find your next stay', subtitle: null, image: { ...image, url: '/images/lake-planning.webp' },
        ctaLabel: 'Explore hotels', ctaPath: '/hotels' },
    ],
    videos: [
      { youtubeId: 'dQw4w9WgXcQ', title: 'River valley introduction', description: 'A short look at the valley.', format: 'LANDSCAPE' },
      { youtubeId: 'YQHsXMglC9A', title: 'A view from the trail', description: null, format: 'SHORT' },
    ],
    gallery: [{ ...image, alt: 'River valley' }, { ...image, url: '/images/lake-planning.webp', alt: 'Quiet mountain lake' }],
    benefits: [{ title: 'Itinerary planning', description: 'Ask about routes for your trip.', icon: 'map' }],
    faqs: [{ question: 'How do I get in touch?', answer: 'Use the Contact page to send an inquiry.' }],
    sections: ['videos', 'gallery', 'benefits', 'faqs', 'destinations', 'packages', 'hotels', 'cars', 'contact']
      .map(type => ({ type, heading: type === 'videos' ? 'Travel films' : null })),
  };
  settings.phone = '+1 (202) 555-0106';
  settings.footer = { destinations: [{ name: 'River Valley', slug: 'river-valley' }], hasFaqs: true };
  settings.whatsapp = '+1 (202) 555-0107';
  await page.route('https://i.ytimg.com/**', route => route.abort());
  await page.route('https://www.youtube-nocookie.com/**', route => route.fulfill({ body: 'Fixture player', contentType: 'text/plain' }));
  const enhanced = await html('/');
  for (const copy of ['Explore the river valley', 'Travel films', 'River valley introduction', 'Quiet mountain lake', 'Itinerary planning', 'How do I get in touch?']) {
    assert.ok(enhanced.includes(copy), copy);
  }
  assert.doesNotMatch(enhanced, /<iframe\b/);
  const direct = page.getByRole('navigation', { name: 'Direct contact' });
  const whatsappText = async () => new URL(await direct.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')).searchParams.get('text');
  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    requests.length = 0;
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    assert.deepEqual(requests.splice(0), [], 'Managed homepage hydration repeated public API requests.');
    const hero = page.locator('app-homepage-banner .home-hero');
    const originalHeight = (await hero.boundingBox()).height;
    if (width === 1440) {
      await page.mouse.move(0, 0);
      await page.getByRole('heading', { name: 'Find your next stay' }).waitFor();
      assert.equal((await hero.boundingBox()).height, originalHeight);
    }
    await page.getByRole('button', { name: 'Pause carousel' }).click();
    await page.getByRole('button', { name: 'Show slide 1' }).click();
    assert.equal(await page.locator('iframe').count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width));
    await page.evaluate(() => window.scrollTo(0, 600));
    assert.ok(await page.locator('app-header').evaluate(el => Math.abs(el.getBoundingClientRect().top) < 1));
    assert.equal(await direct.getByRole('link', { name: 'Call Now' }).getAttribute('href'), 'tel:+12025550106');
    assert.equal(await whatsappText(), 'Hello, I would like to plan a trip.');
    if (width >= 1024) {
      assert.equal(await page.locator('app-header').getByRole('link', { name: 'WhatsApp', exact: true }).getAttribute('href'),
        await direct.getByRole('link', { name: 'WhatsApp' }).getAttribute('href'));
    }
    if (width === 1440) {
      await page.locator('app-header').getByRole('link', { name: 'Destinations', exact: true }).click();
      await page.waitForURL('**/destinations');
      await page.waitForFunction(() => window.scrollY === 0);
      await page.goto(base + '/', { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Pause carousel' }).click();
      await page.getByRole('button', { name: 'Show slide 1' }).click();
    }
    const footer = page.getByRole('contentinfo');
    assert.equal(await footer.getByRole('link', { name: 'Call Us', exact: true }).getAttribute('href'), 'tel:+12025550106');
    assert.equal(await footer.getByRole('link', { name: 'WhatsApp', exact: true }).getAttribute('href'),
      await direct.getByRole('link', { name: 'WhatsApp' }).getAttribute('href'));
    assert.equal(await footer.getByRole('link', { name: 'River Valley' }).getAttribute('href'), '/destinations/river-valley');
    await footer.getByRole('link', { name: 'FAQs' }).click();
    await page.waitForURL('**/#faq-title');
    assert.ok(await page.locator('#faq-title').evaluate(el => el.getBoundingClientRect().top < innerHeight));
    assert.equal(await footer.locator('.columns').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length),
      width === 360 ? 1 : width === 1440 ? 5 : 3);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    if (width >= 1024) {
      await direct.waitFor({ state: 'hidden' });
      assert.equal(await page.locator('.contact-space').evaluate(el => el.getBoundingClientRect().height), 0);
      await page.evaluate(() => window.scrollTo(0, 0));
      await direct.waitFor({ state: 'visible' });
    } else {
      const [legalBox, dockBox] = await Promise.all([
        footer.getByRole('navigation', { name: 'Legal' }).boundingBox(),
        direct.boundingBox(),
      ]);
      assert.ok(legalBox.y + legalBox.height <= dockBox.y, `Footer links covered at ${width}px`);
    }
    if (width < 1024) {
      const menu = page.getByRole('button', { name: 'Menu', exact: true });
      await menu.click();
      await direct.waitFor({ state: 'hidden' });
      assert.equal(await page.locator('app-header').getByRole('link', { name: 'WhatsApp', exact: true }).getAttribute('href'),
        await page.locator('.contact-dock a[href^="https://wa.me/"]').getAttribute('href'));
      await page.getByRole('button', { name: 'Close menu' }).click();
      await direct.waitFor({ state: 'visible' });
    }
    if (width === 360 || width === 1440) await capture('homepage-' + width);
    await page.getByRole('button', { name: 'Next slide' }).click();
    await page.getByRole('heading', { name: 'Find your next stay' }).waitFor();
    assert.equal((await hero.boundingBox()).height, originalHeight);
    await page.keyboard.press('ArrowLeft');
    await page.getByRole('heading', { name: 'Explore the river valley' }).waitFor();
    await page.getByRole('button', { name: /Preview image 1/ }).click();
    const preview = page.getByRole('dialog', { name: 'Photo preview' });
    await preview.waitFor();
    assert.ok(await preview.evaluate(dialog => dialog.matches(':modal')));
    await page.keyboard.press('ArrowRight');
    await preview.getByText('Quiet mountain lake', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await preview.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Load YouTube video: A view from the trail' }).click();
    await page.locator('iframe').waitFor();
    assert.equal(await page.locator('iframe').count(), 1);
    assert.equal(await page.locator('iframe').getAttribute('src'), 'https://www.youtube-nocookie.com/embed/YQHsXMglC9A');
    if (width === 768) await capture('homepage-video-768');
    await page.getByText('How do I get in touch?', { exact: true }).click();
    await page.getByText('Use the Contact page to send an inquiry.', { exact: true }).waitFor();
  }
  for (const [kind, message] of [
    ['destinations', name => 'Hello, I would like to plan a trip to ' + name + '.'],
    ['packages', name => 'Hello, I am interested in ' + name + '. Please share more details.'],
    ['hotels', name => 'Hello, I would like to inquire about ' + name + '.'],
    ['cars', name => 'Hello, I am interested in renting ' + name + '.'],
  ]) {
    await page.goto(base + '/' + kind + '/' + details[kind].slug);
    assert.equal(await whatsappText(), message(details[kind].name));
  }
  await page.setViewportSize({ width: 360, height: 900 });
  await page.goto(base + '/track-booking', { waitUntil: 'networkidle' });
  await page.getByLabel('Booking reference').fill('TT-BROWSER-BOOKING');
  await page.getByLabel('Booking mobile number').fill('+12025550102');
  assert.equal(await whatsappText(), 'Hello, I would like to plan a trip.');
  const status = page.getByRole('button', { name: 'Check status' });
  await status.scrollIntoViewIfNeeded();
  const [buttonBox, contactBox] = await Promise.all([status.boundingBox(), direct.boundingBox()]);
  assert.ok(buttonBox.y + buttonBox.height <= contactBox.y);
  const [trackingResponse] = await Promise.all([
    page.waitForResponse(response => response.url().endsWith('/bookings/track')),
    status.click(),
  ]);
  assert.equal(trackingResponse.status(), 200);
  await page.getByRole('heading', { name: 'Confirmed', exact: true }).waitFor();
  assert.equal(await whatsappText(), 'Hello, I would like assistance with my booking TT-BROWSER-BOOKING.');
  await page.goto(base + '/contact');
  assert.equal(await whatsappText(), 'Hello, I would like to plan a trip.');
  settings.phone = 'invalid';
  await page.goto(base + '/');
  await direct.getByRole('link', { name: 'WhatsApp' }).waitFor();
  assert.equal(await direct.getByRole('link', { name: 'Call Now' }).count(), 0);
  settings.phone = null;
  settings.whatsapp = null;
  await page.goto(base + '/');
  assert.equal(await direct.count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    'SSR, status, sitemap, responsive navigation, catalogue filters, keyboard gallery and hydration checks passed.',
  );
} catch (error) {
  process.exitCode = 1;
  console.error(error instanceof Error ? error.stack?.slice(0, 1500) : error);
} finally {
  await browser?.close();
  await new Promise((resolveClose) => website.close(resolveClose));
  await new Promise((resolveClose) => fixture.close(resolveClose));
}
