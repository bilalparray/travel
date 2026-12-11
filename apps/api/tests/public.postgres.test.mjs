import assert from 'node:assert/strict';
import { once } from 'node:events';
import { before, after, test } from 'node:test';
import { PrismaPg } from '@prisma/adapter-pg';
import { createApp } from '../dist/app.js';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { createPublicRepository } from '../dist/modules/public-catalogue/public.repository.js';

const database = process.env.PUBLIC_TEST_DATABASE_URL;
if (!database)
  throw new Error('Set PUBLIC_TEST_DATABASE_URL to a migrated disposable PostgreSQL database.');
const target = new URL(database);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(target.hostname));
assert.match(target.pathname, /^\/tuktuk_test_[a-z0-9_]+$/);
assert.equal(target.search, '');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: database }) });
const published = { status: 'PUBLISHED', publishedAt: new Date('2026-12-09T12:00:00Z') };
let server, base, hotel, publicCar, publishedPlace, packageRow;

before(async () => {
  server = createApp(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    createPublicRepository(prisma),
  ).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port + '/api/v1/public';
  const media = await prisma.mediaAsset.create({
    data: {
      imagekitFileId: 'private-provider-file',
      url: 'https://ik.imagekit.io/demo/view.webp',
      mimeType: 'image/webp',
      width: 1200,
      height: 800,
      defaultAltText: 'River valley',
    },
  });
  await prisma.agencySettings.create({
    data: {
      name: 'Fixture Travel',
      fullName: 'Fixture Travel Agency',
      logoMediaId: media.id,
      email: 'trips@example.test',
      phone: '+919876543210',
      address: 'Fixture address',
      defaultCurrency: 'INR',
      defaultTimezone: 'Asia/Kolkata',
      instagramUrl: 'javascript:alert(1)',
      inquiryRetentionMonths: 24,
    },
  });
  const gallery = await prisma.gallery.create({
    data: {
      name: 'Fixture',
      items: {
        create: { mediaAssetId: media.id, position: 0, altTextOverride: 'View of the valley' },
      },
    },
  });
  publishedPlace = await prisma.destination.create({
    data: {
      slug: 'river-valley',
      name: 'River Valley',
      countryCode: 'IN',
      region: 'North',
      galleryId: gallery.id,
      description: 'From the wooded hills to the river.',
      ...published,
    },
  });
  const other = await prisma.destination.create({
    data: { slug: 'sunny-hills', name: 'Sunny Hills', countryCode: 'IN', ...published },
  });
  const draft = await prisma.destination.create({
    data: { slug: 'private-place', name: 'Private Place', countryCode: 'IN' },
  });
  await prisma.destination.create({
    data: { slug: 'old-place', name: 'Old Place', countryCode: 'IN', status: 'ARCHIVED' },
  });
  const packageData = {
    category: 'LEISURE',
    pricingType: 'PER_PERSON',
    durationNights: 1,
    startingPrice: '6799.25',
    discountedPrice: '6200.05',
    currencyCode: 'INR',
    galleryId: gallery.id,
  };
  packageRow = await prisma.tourPackage.create({
    data: {
      ...packageData,
      ...published,
      slug: 'day-on-the-river',
      name: 'Day on the River',
      isFeatured: true,
      destinations: { create: { destinationId: publishedPlace.id, position: 0 } },
      itinerary: {
        create: [
          {
            dayNumber: 1,
            title: 'Arrival',
            description: 'Meet at the river.',
            destinationId: publishedPlace.id,
          },
          { dayNumber: 2, title: 'Departure', description: 'Depart from the river.' },
        ],
      },
      terms: { create: { kind: 'INCLUSION', position: 0, description: 'Guided walk' } },
      youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
    },
  });
  await prisma.tourPackage.create({
    data: {
      ...packageData,
      ...published,
      slug: 'hidden-package',
      name: 'Hidden Package',
      destinations: {
        create: [
          { destinationId: publishedPlace.id, position: 0 },
          { destinationId: draft.id, position: 1 },
        ],
      },
    },
  });
  await prisma.tourPackage.create({
    data: {
      ...packageData,
      ...published,
      slug: 'hidden-itinerary',
      name: 'Hidden Itinerary',
      destinations: { create: { destinationId: publishedPlace.id, position: 0 } },
      itinerary: {
        create: {
          dayNumber: 1,
          title: 'Private stop',
          description: 'Private destination',
          destinationId: draft.id,
        },
      },
    },
  });
  await prisma.tourPackage.create({
    data: {
      ...packageData,
      ...published,
      slug: 'another-package',
      name: 'Another Package',
      destinations: { create: { destinationId: other.id, position: 0 } },
    },
  });
  hotel = await prisma.hotel.create({
    data: {
      ...published,
      slug: 'riverside-lodge',
      name: 'Riverside Lodge',
      category: 'RESORT',
      starRating: 4,
      destinationId: publishedPlace.id,
      galleryId: gallery.id,
      isFeatured: true,
      checkInTime: new Date('1970-01-01T14:30:00Z'),
      googleMapsUrl: 'https://maps.app.goo.gl/example',
      youtubeUrl: 'https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ',
    },
  });
  await prisma.hotel.create({
    data: {
      ...published,
      slug: 'hidden-hotel',
      name: 'Hidden Hotel',
      category: 'HOTEL',
      destinationId: draft.id,
    },
  });
  for (const [slug, starting, currencyCode, status] of [
    ['river-suite', '2699.05', 'INR', 'PUBLISHED'],
    ['world-suite', '125.79', 'USD', 'PUBLISHED'],
    ['draft-suite', '0.01', 'INR', 'DRAFT'],
    ['archived-suite', '0.02', 'INR', 'ARCHIVED'],
  ])
    await prisma.hotelRoomCategory.create({
      data: {
        hotelId: hotel.id,
        name: slug,
        slug,
        maxGuests: 3,
        nightlyPrice: starting,
        currencyCode,
        status,
        publishedAt: status === 'PUBLISHED' ? published.publishedAt : null,
      },
    });
  const category = await prisma.vehicleCategoryRecord.create({
    data: { ...published, code: 'VAN', name: 'Van', slug: 'van' },
  });
  const hiddenCategory = await prisma.vehicleCategoryRecord.create({
    data: { code: 'SEDAN', name: 'Sedan', slug: 'sedan' },
  });
  const carData = {
    ...published,
    manufacturer: 'Fixture Motors',
    model: 'Tourer',
    seats: 6,
    luggageCapacity: 3,
    transmission: 'AUTOMATIC',
    hasAc: true,
    driverIncluded: true,
    startingPrice: '3600.27',
    currencyCode: 'INR',
    pricingType: 'PER_DAY',
  };
  publicCar = await prisma.car.create({
    data: {
      ...carData,
      slug: 'valley-shuttle',
      name: 'Valley Shuttle',
      vehicleCategoryId: category.id,
      galleryId: gallery.id,
      isFeatured: true,
    },
  });
  await prisma.car.create({
    data: {
      ...carData,
      slug: 'hidden-car',
      name: 'Hidden Car',
      vehicleCategoryId: hiddenCategory.id,
    },
  });
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
});
async function get(path, status = 200) {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(10000) });
  assert.equal(response.status, status, path);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return response.json();
}

test('public settings and cover responses expose only allowed fields without provider or staff identifiers', async () => {
  const settings = await get('/settings');
  assert.equal(settings.name, 'Fixture Travel');
  assert.deepEqual(settings.footer.destinations.map(place => place.slug).sort(), ['river-valley', 'sunny-hills']);
  assert.deepEqual(Object.keys(settings.footer.destinations[0]).sort(), ['name', 'slug']);
  assert.equal(settings.footer.hasFaqs, false);
  assert.equal(settings.socialLinks.instagram, null);
  assert.deepEqual(Object.keys(settings.logo).sort(), ['alt', 'height', 'url', 'width']);
  for (const field of [
    'id',
    'inquiryRetentionMonths',
    'updatedByAdminId',
    'logoMediaId',
    'websiteUrl',
  ])
    assert.equal(Object.hasOwn(settings, field), false);
  const destination = await get('/destinations/river-valley');
  assert.equal(destination.cover.alt, 'View of the valley');
  assert.deepEqual(Object.keys(destination.cover).sort(), ['alt', 'height', 'url', 'width']);
  assert.equal(JSON.stringify(destination).includes('private-provider-file'), false);
});

test('homepage is real, bounded and featured-first across eligible catalogues', async () => {
  const home = await get('/home');
  assert.deepEqual(
    home.packages.map(({ slug }) => slug),
    ['day-on-the-river', 'another-package'],
  );
  assert.deepEqual(
    home.hotels.map(({ slug }) => slug),
    ['riverside-lodge'],
  );
  assert.deepEqual(
    home.cars.map(({ slug }) => slug),
    ['valley-shuttle'],
  );
  assert.ok([home.destinations, home.packages, home.hotels, home.cars].every(items => items.length <= 4));
  assert.deepEqual(home.content.banners, []);
  assert.deepEqual(home.content.videos, []);
});

test('destinations expose only published related packages and hotels', async () => {
  const destination = await get('/destinations/river-valley');
  assert.deepEqual(
    destination.packages.map(({ slug }) => slug),
    ['day-on-the-river'],
  );
  assert.deepEqual(
    destination.hotels.map(({ slug }) => slug),
    ['riverside-lodge'],
  );
  for (const path of [
    '/destinations/private-place',
    '/destinations/old-place',
    '/destinations/unknown',
    '/packages/hidden-package',
    '/packages/hidden-itinerary',
    '/hotels/hidden-hotel',
    '/cars/hidden-car',
  ])
    await get(path, 404);
});

test('package pricing, itinerary, and terms are exact and public-safe', async () => {
  const item = await get('/packages/day-on-the-river');
  assert.deepEqual(item.price, { amount: '6799.25', currencyCode: 'INR' });
  assert.equal(item.discountedPrice.amount, '6200.05');
  assert.equal(item.pricingType, 'PER_PERSON');
  assert.deepEqual(
    item.itinerary.map(({ dayNumber }) => dayNumber),
    [1, 2],
  );
  assert.deepEqual(item.inclusions, ['Guided walk']);
  assert.equal(item.youtubeId, 'dQw4w9WgXcQ');
});

test('hotel prices and galleries use eligible published rooms and preserve currency separation', async () => {
  const item = await get('/hotels/riverside-lodge');
  assert.deepEqual(
    item.rooms.map(({ slug }) => slug),
    ['river-suite', 'world-suite'],
  );
  assert.deepEqual(item.prices, [
    { amount: '2699.05', currencyCode: 'INR' },
    { amount: '125.79', currencyCode: 'USD' },
  ]);
  assert.equal(item.checkInTime, '14:30:00');
  assert.equal(item.youtubeId, null);
  assert.match(item.mapsUrl, /^https:\/\/maps\.app\.goo\.gl\//);
});

test('car and package listing filters validate and paginate in stable order', async () => {
  const cars = await get('/cars?category=VAN&minSeats=6&search=Tourer');
  assert.deepEqual(
    cars.items.map(({ slug }) => slug),
    ['valley-shuttle'],
  );
  assert.equal(cars.items[0].price.amount, '3600.27');
  assert.equal((await get('/cars?minSeats=7')).total, 0);
  const page = await get('/packages?sort=name&page=2&pageSize=1');
  assert.equal(page.total, 2);
  assert.equal(page.items[0].slug, 'day-on-the-river');
  assert.equal(
    (await get('/packages?destination=river-valley&maxNights=1&category=LEISURE')).total,
    1,
  );
  for (const path of [
    '/destinations?pageSize=25',
    '/cars?minSeats=0',
    '/hotels?sort=price',
    '/destinations?category=VAN',
    '/cars?category=HOTEL',
    '/packages?search[]=river',
    '/settings?private=true',
  ])
    await get(path, 400);
});

test('sitemap and detail visibility change immediately after catalogue withdrawal', async () => {
  assert.deepEqual((await get('/sitemap?kind=cars')).paths, ['/cars/valley-shuttle']);
  assert.deepEqual((await get('/sitemap?kind=packages&after=another-package')).paths, [
    '/packages/day-on-the-river',
  ]);
  await prisma.car.update({ where: { id: publicCar.id }, data: { status: 'ARCHIVED' } });
  await prisma.tourPackage.update({ where: { id: packageRow.id }, data: { status: 'ARCHIVED' } });
  await prisma.hotel.update({ where: { id: hotel.id }, data: { status: 'ARCHIVED' } });
  await prisma.destination.update({
    where: { id: publishedPlace.id },
    data: { status: 'ARCHIVED' },
  });
  for (const path of [
    '/cars/valley-shuttle',
    '/packages/day-on-the-river',
    '/hotels/riverside-lodge',
    '/destinations/river-valley',
  ])
    await get(path, 404);
  assert.deepEqual((await get('/sitemap?kind=cars')).paths, []);
  assert.deepEqual((await get('/home')).hotels, []);
});
