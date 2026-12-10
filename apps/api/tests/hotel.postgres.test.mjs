import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { PrismaPg } from '@prisma/adapter-pg';
import { hash } from 'argon2';
import { createApp } from '../dist/app.js';
import { loadAuthConfig } from '../dist/config/auth.js';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { createAuthRepository } from '../dist/modules/auth/auth.repository.js';
import { createDestinationRepository } from '../dist/modules/destinations/destination.repository.js';
import { createHotelRepository } from '../dist/modules/hotels/hotel.repository.js';

const database = process.env.HOTEL_TEST_DATABASE_URL;
if (!database)
  throw new Error('Set HOTEL_TEST_DATABASE_URL to an already migrated disposable local database.');
const target = new URL(database);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(target.hostname));
assert.match(target.pathname, /^\/tuktuk_test_[a-z0-9_]+$/);
assert.equal(target.search, '');

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: database }) });
const origin = 'http://localhost:4201';
const config = loadAuthConfig({
  AUTH_ALLOWED_ORIGINS: origin,
  JWT_ACCESS_SECRET: 'hotel-test-access-only-0123456789',
  JWT_REFRESH_SECRET: 'hotel-test-refresh-only-0123456789',
});
const hotels = '/admin/hotels';
const destinations = '/admin/destinations';
const suffix = randomUUID().slice(0, 8);
const password = 'local-hotel-test-password';
let server,
  root,
  owner,
  manager,
  agent,
  actorId,
  publishedDestination,
  draftDestination,
  amenityId,
  mediaId;
let afterDestinationRead, afterHotelRead;

const draft = (name = 'River hotel', destinationId = publishedDestination) => ({
  name: `${name} ${suffix}`,
  destinationId,
  category: 'HOTEL',
});
const room = (name = 'Valley suite') => ({ name: `${name} ${suffix}`, maxGuests: 3 });
const gallery = () => ({
  expected: null,
  items: [{ mediaAssetId: mediaId, altTextOverride: 'Room view' }],
});

async function call(path, expected, { method = 'GET', body, cookie = owner, csrf = true } = {}) {
  const response = await fetch(root + path, {
    method,
    headers: {
      Origin: origin,
      Cookie: cookie ?? '',
      'Content-Type': 'application/json',
      ...(csrf ? { 'X-TukTuk-CSRF': '1' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const payload = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(payload)}`);
  return { response, payload };
}
const create = async (path, body, expected = 201) =>
  (await call(path, expected, { method: 'POST', body })).payload;
const patch = async (path, row, fields, expected = 200) =>
  (
    await call(path + '/' + row.id, expected, {
      method: 'PATCH',
      body: { expectedUpdatedAt: row.updatedAt, ...fields },
    })
  ).payload;
const status = async (path, row, status, expected = 200) =>
  (await call(path + '/' + row.id + '/status', expected, { method: 'PATCH', body: { status } }))
    .payload;
async function destination(name, published = true) {
  const value = await create(destinations, { name: name + ' ' + suffix, countryCode: 'IN' });
  return published ? status(destinations, value, 'PUBLISHED') : value;
}

before(async () => {
  const repository = createHotelRepository(prisma);
  server = createApp(
    { config, repository: createAuthRepository(prisma) },
    createDestinationRepository(prisma),
    undefined,
    undefined,
    {
      ...repository,
      write: (run) =>
        repository.write((tx) =>
          run({
            ...tx,
            async destination(id) {
              const row = await tx.destination(id);
              await afterDestinationRead?.();
              return row;
            },
            async hotelIdentity(id) {
              const row = await tx.hotelIdentity(id);
              await afterHotelRead?.();
              return row;
            },
          }),
        ),
    },
  ).listen(0, '127.0.0.1');
  await once(server, 'listening');
  root = `http://127.0.0.1:${server.address().port}/api/v1`;
  const passwordHash = await hash(password);
  for (const role of ['OWNER', 'MANAGER', 'AGENT']) {
    const email = `${role.toLowerCase()}-${suffix}@example.test`;
    const account = await prisma.adminAccount.create({
      data: { email, displayName: role, passwordHash, role },
    });
    const { response } = await call('/auth/login', 200, {
      method: 'POST',
      body: { email, password },
      cookie: '',
    });
    const cookie = response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    if (role === 'OWNER') {
      owner = cookie;
      actorId = account.id;
    } else if (role === 'MANAGER') manager = cookie;
    else agent = cookie;
  }
  publishedDestination = (await destination('Published destination')).id;
  draftDestination = (await destination('Draft destination', false)).id;
  amenityId = (await prisma.amenity.create({ data: { code: 'fixture-wifi', name: 'Test Wi-Fi' } }))
    .id;
  mediaId = (
    await prisma.mediaAsset.create({
      data: {
        imagekitFileId: 'hotel-fixture-' + suffix,
        url: 'https://ik.imagekit.io/test/hotel.png',
        mimeType: 'image/png',
        width: 480,
        height: 320,
      },
    })
  ).id;
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
});

test('protects hotel, room and amenity routes and validates supported data', async () => {
  await call(hotels, 401, { cookie: '' });
  await call(hotels + '/amenities', 401, { cookie: '' });
  for (const cookie of [manager, agent]) {
    await call(hotels, 200, { cookie });
    await call(hotels + '/amenities?search=Wi-Fi', 200, { cookie });
    await call(hotels, 403, { cookie, method: 'POST', body: draft() });
    await call(hotels + '/' + randomUUID() + '/rooms', 403, {
      cookie,
      method: 'POST',
      body: room(),
    });
  }
  await call(hotels, 403, { method: 'POST', body: draft(), csrf: false });
  await create(hotels, { ...draft(), destinationId: randomUUID() }, 400);
  await create(hotels, { ...draft(), amenityIds: [randomUUID()] }, 400);
  await create(hotels, { ...draft(), amenityIds: [amenityId, amenityId] }, 400);
  await create(hotels, { ...draft(), checkInTime: '24:00' }, 400);
  const amenities = (await call(hotels + '/amenities?search=wi-fi', 200)).payload;
  assert.equal(amenities[0].id, amenityId);
});

test('creates, retrieves and updates amenity links and exact wall times with audit and stale protection', async () => {
  const { payload: row, response } = await call(hotels, 201, {
    method: 'POST',
    body: {
      ...draft('Wall clock'),
      checkInTime: '23:05:12',
      checkOutTime: '01:45',
      amenityIds: [amenityId],
      mealPlans: ['BREAKFAST', 'FULL_BOARD'],
      gallery: gallery(),
    },
  });
  assert.ok(response.headers.get('location').endsWith(row.id));
  assert.equal(row.status, 'DRAFT');
  assert.equal(row.checkInTime, '23:05:12');
  assert.equal(row.checkOutTime, '01:45:00');
  assert.equal(row.cover.asset.id, mediaId);
  assert.deepEqual((await call(hotels + '/' + row.id, 200)).payload, row);
  const updated = await patch(hotels, row, {
    address: 'Test address',
    amenityIds: [],
    checkInTime: null,
  });
  assert.deepEqual(updated.amenities, []);
  assert.equal(updated.checkInTime, null);
  assert.equal(updated.checkOutTime, '01:45:00');
  await patch(hotels, row, { address: 'Stale' }, 409);
  const audit = await prisma.auditLog.findMany({
    where: { entityId: row.id, entityType: 'HOTEL', actorAdminId: actorId },
  });
  assert.deepEqual(audit.map(({ action }) => action).sort(), ['CREATE', 'UPDATE']);
});

test('filters and sorts hotel pages and handles concurrent duplicate hotel slugs', async () => {
  await create(hotels, draft('Filter alpha'));
  await create(hotels, draft('Filter zulu'));
  await create(hotels, { ...draft('Filter cottage'), category: 'COTTAGE' });
  await create(hotels, draft('Filter draft destination', draftDestination));
  const query = `?search=filter&category=HOTEL&destinationId=${publishedDestination}&status=DRAFT&sortBy=name&sortDirection=desc&pageSize=1`;
  const first = (await call(hotels + query, 200)).payload;
  const second = (await call(hotels + query + '&page=2', 200)).payload;
  assert.equal(first.total, 2);
  assert.equal(first.totalPages, 2);
  assert.match(first.items[0].name, /zulu/);
  assert.match(second.items[0].name, /alpha/);
  const input = draft('Concurrent hotel');
  const send = () =>
    fetch(root + hotels, {
      method: 'POST',
      headers: {
        Origin: origin,
        Cookie: owner,
        'Content-Type': 'application/json',
        'X-TukTuk-CSRF': '1',
      },
      body: JSON.stringify(input),
    });
  const writes = await Promise.all([send(), send()]);
  assert.deepEqual(writes.map(({ status }) => status).sort(), [201, 409]);
  await create(hotels, input, 409);
});

test('scopes nested operations and room slugs to the parent while preserving exact rate and capacity', async () => {
  const hotel = await create(hotels, draft('Room ownership one'));
  const other = await create(hotels, draft('Room ownership two'));
  const endpoint = hotels + '/' + hotel.id + '/rooms';
  const wrong = hotels + '/' + other.id + '/rooms';
  const value = await create(endpoint, {
    ...room(),
    nightlyPrice: '999999999999.99',
    gallery: gallery(),
  });
  assert.deepEqual(value.nightlyPrice, { amount: '999999999999.99', currencyCode: 'INR' });
  assert.equal(value.maxGuests, 3);
  assert.equal(value.gallery.items[0].asset.id, mediaId);
  await create(endpoint, room(), 409);
  await create(wrong, room());
  await create(endpoint, { ...room('Invalid guests'), maxGuests: 0 }, 400);
  await create(endpoint, { ...room('Invalid price'), nightlyPrice: '1.000' }, 400);
  await create(endpoint, { ...room('Invalid currency'), currencyCode: 'INR' }, 400);
  await call(wrong + '/' + value.id, 404);
  await patch(wrong, value, { maxGuests: 2 }, 404);
  await status(wrong, value, 'ARCHIVED', 404);
  const changed = await patch(endpoint, value, {
    maxGuests: 2,
    nightlyPrice: '0.00',
    currencyCode: 'usd',
  });
  assert.equal(changed.maxGuests, 2);
  assert.deepEqual(changed.nightlyPrice, { amount: '0.00', currencyCode: 'USD' });
  await patch(endpoint, value, { maxGuests: 1 }, 409);
  const paged = (await call(endpoint + '?pageSize=1', 200)).payload;
  assert.equal(paged.items[0].id, value.id);
  assert.equal(paged.total, 1);
  const audit = await prisma.auditLog.findMany({
    where: { entityId: value.id, entityType: 'ROOM_CATEGORY', actorAdminId: actorId },
  });
  assert.deepEqual(audit.map(({ action }) => action).sort(), ['CREATE', 'UPDATE']);
});

test('forks a gallery shared by a hotel and room and detaches without removing the asset', async () => {
  const hotel = await create(hotels, { ...draft('Shared gallery hotel'), gallery: gallery() });
  const endpoint = hotels + '/' + hotel.id + '/rooms';
  const value = await create(endpoint, room('Shared gallery room'));
  const changed = await prisma.hotelRoomCategory.update({
    where: { id: value.id },
    data: { galleryId: hotel.gallery.id },
  });
  const edited = await patch(
    endpoint,
    { id: value.id, updatedAt: changed.updatedAt.toISOString() },
    {
      gallery: {
        expected: { id: hotel.gallery.id, updatedAt: hotel.gallery.updatedAt },
        items: [{ mediaAssetId: mediaId, altTextOverride: 'Changed by room' }],
      },
    },
  );
  assert.notEqual(edited.gallery.id, hotel.gallery.id);
  assert.equal(
    (await call(hotels + '/' + hotel.id, 200)).payload.gallery.items[0].altTextOverride,
    'Room view',
  );
  const detached = await patch(endpoint, edited, {
    gallery: {
      expected: { id: edited.gallery.id, updatedAt: edited.gallery.updatedAt },
      items: [],
    },
  });
  assert.equal(detached.gallery, null);
  assert.ok(await prisma.mediaAsset.findUnique({ where: { id: mediaId } }));
});

test('publishes hotels with no rooms, guards destination and parent availability, and derives prices by currency', async () => {
  const blocked = await create(hotels, draft('Blocked hotel', draftDestination));
  assert.equal(
    (await status(hotels, blocked, 'PUBLISHED', 409)).error.code,
    'HOTEL_DESTINATION_UNAVAILABLE',
  );
  const hotel = await create(hotels, draft('Lifecycle hotel'));
  const endpoint = hotels + '/' + hotel.id + '/rooms';
  const published = await status(hotels, hotel, 'PUBLISHED');
  assert.deepEqual(published.startingNightlyPrices, []);
  await patch(hotels, published, { destinationId: draftDestination }, 409);
  await patch(hotels, published, { slug: 'new-slug' }, 409);
  await status(destinations, { id: publishedDestination }, 'ARCHIVED', 409);
  const inr = await create(endpoint, { ...room('INR room'), nightlyPrice: '2345.67' });
  const usd = await create(endpoint, {
    ...room('USD room'),
    nightlyPrice: '10.20',
    currencyCode: 'USD',
  });
  await create(endpoint, { ...room('Ineligible draft room'), nightlyPrice: '1.00' });
  const other = await create(hotels, draft('Unpublished parent'));
  const unready = await create(hotels + '/' + other.id + '/rooms', room('Unready room'));
  assert.equal(
    (await status(hotels + '/' + other.id + '/rooms', unready, 'PUBLISHED', 409)).error.code,
    'ROOM_HOTEL_UNAVAILABLE',
  );
  const inrPublished = await status(endpoint, inr, 'PUBLISHED');
  await status(endpoint, usd, 'PUBLISHED');
  assert.deepEqual((await call(hotels + '/' + hotel.id, 200)).payload.startingNightlyPrices, [
    { amount: '2345.67', currencyCode: 'INR' },
    { amount: '10.20', currencyCode: 'USD' },
  ]);
  assert.equal(
    (await status(hotels, published, 'ARCHIVED', 409)).error.code,
    'HOTEL_PUBLISHED_ROOMS',
  );
  await patch(endpoint, inrPublished, { slug: 'changed-room-slug' }, 409);
  await status(endpoint, inr, 'ARCHIVED');
  await status(endpoint, usd, 'DRAFT');
  const archived = await status(hotels, published, 'ARCHIVED');
  assert.equal(archived.publishedAt, published.publishedAt);
  assert.deepEqual(archived.startingNightlyPrices, []);
  await status(endpoint, inr, 'PUBLISHED', 409);
});

async function race(kind, publication, archive) {
  const reached = Promise.withResolvers();
  const release = Promise.withResolvers();
  let reads = 0;
  const hold = async () => {
    if (++reads === 1) {
      reached.resolve();
      await release.promise;
    }
  };
  if (kind === 'destination') afterDestinationRead = hold;
  else afterHotelRead = hold;
  const pending = publication();
  try {
    await Promise.race([
      reached.promise,
      pending.then(() => {
        throw new Error('Publication ended before readiness read.');
      }),
    ]);
    await archive();
    release.resolve();
    await pending;
    assert.equal(reads, 2);
  } finally {
    release.resolve();
    afterDestinationRead = undefined;
    afterHotelRead = undefined;
  }
}

test('retries hotel publication after a competing destination archive and blocks the stale publication', async () => {
  const place = await destination('Archive race destination');
  const hotel = await create(hotels, draft('Archive race hotel', place.id));
  await race(
    'destination',
    () => status(hotels, hotel, 'PUBLISHED', 409),
    () => status(destinations, place, 'ARCHIVED'),
  );
  assert.equal((await prisma.hotel.findUnique({ where: { id: hotel.id } })).status, 'DRAFT');
});

test('retries room publication after a competing hotel archive', async () => {
  const hotel = await create(hotels, draft('Room race hotel'));
  await status(hotels, hotel, 'PUBLISHED');
  const endpoint = hotels + '/' + hotel.id + '/rooms';
  const value = await create(endpoint, room('Room race'));
  await race(
    'hotel',
    () => status(endpoint, value, 'PUBLISHED', 409),
    () => status(hotels, hotel, 'ARCHIVED'),
  );
  assert.equal(
    (await prisma.hotelRoomCategory.findUnique({ where: { id: value.id } })).status,
    'DRAFT',
  );
});

test('room and hotel archival preserve historical booking references and catalogue snapshots', async () => {
  const hotel = await create(hotels, draft('Historical hotel'));
  await status(hotels, hotel, 'PUBLISHED');
  const endpoint = hotels + '/' + hotel.id + '/rooms';
  const value = await create(endpoint, room('Historical room'));
  await status(endpoint, value, 'PUBLISHED');
  const snapshot = { version: 1, name: hotel.name, slug: hotel.slug, cataloguePrice: null };
  const bookingId = randomUUID();
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`INSERT INTO bookings (id,reference,type,source,contact_name,contact_phone)
      VALUES (${bookingId}::uuid,${'HIST-' + suffix.toUpperCase()},'HOTEL','WEBSITE','Guest','+919876543210')`;
    await tx.$executeRaw`INSERT INTO hotel_booking_details (booking_id,hotel_id,room_category_id,check_in_date,check_out_date,
      room_count,adult_count,catalogue_snapshot)
      VALUES (${bookingId}::uuid,${hotel.id}::uuid,${value.id}::uuid,'2030-01-01','2030-01-02',1,2,${JSON.stringify(snapshot)}::jsonb)`;
  });
  await status(endpoint, value, 'ARCHIVED');
  await status(hotels, hotel, 'ARCHIVED');
  const booking = await prisma.hotelBookingDetails.findUnique({ where: { bookingId } });
  assert.equal(booking.hotelId, hotel.id);
  assert.equal(booking.roomCategoryId, value.id);
  assert.deepEqual(booking.catalogueSnapshot, snapshot);
  assert.equal((await prisma.booking.findUnique({ where: { id: bookingId } })).status, 'PENDING');
  assert.equal(
    (
      await fetch(root + endpoint + '/' + value.id, {
        method: 'DELETE',
        headers: { Cookie: owner, Origin: origin, 'X-TukTuk-CSRF': '1' },
      })
    ).status,
    404,
  );
});

test('rolls hotel, amenities and gallery back on audit failure', async () => {
  await prisma.$executeRawUnsafe(`CREATE FUNCTION phase8_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.entity_type = 'HOTEL' AND NEW.action = 'CREATE' THEN RAISE EXCEPTION 'fixture audit failure'; END IF;
    RETURN NEW; END $$`);
  try {
    await prisma.$executeRawUnsafe(`CREATE TRIGGER phase8_audit_failure BEFORE INSERT ON audit_logs
      FOR EACH ROW EXECUTE FUNCTION phase8_audit_failure()`);
    const input = draft('Rollback hotel');
    await create(hotels, { ...input, amenityIds: [amenityId], gallery: gallery() }, 500);
    assert.equal(await prisma.hotel.count({ where: { name: input.name } }), 0);
    assert.equal(await prisma.gallery.count({ where: { name: input.name } }), 0);
  } finally {
    await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS phase8_audit_failure ON audit_logs');
    await prisma.$executeRawUnsafe('DROP FUNCTION phase8_audit_failure()');
  }
});
