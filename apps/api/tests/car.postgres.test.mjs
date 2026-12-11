import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { PrismaPg } from '@prisma/adapter-pg';
import { hash } from 'argon2';
import { createApp } from '../dist/app.js';
import { loadAuthConfig } from '../dist/config/auth.js';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { createAuthRepository } from '../dist/modules/auth/auth.repository.js';
import { createCarRepository } from '../dist/modules/cars/car.repository.js';

const database = process.env.CAR_TEST_DATABASE_URL;
if (!database)
  throw new Error('Set CAR_TEST_DATABASE_URL to an already migrated disposable local database.');
const target = new URL(database);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(target.hostname));
assert.match(target.pathname, /^\/tuktuk_test_[a-z0-9_]+$/);
assert.equal(target.search, '');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: database }) });
const origin = 'http://localhost:4201';
const config = loadAuthConfig({
  AUTH_ALLOWED_ORIGINS: origin,
  JWT_ACCESS_SECRET: 'car-disposable-test-access-0123456789',
  JWT_REFRESH_SECRET: 'car-disposable-test-refresh-0123456789',
});
const cars = '/admin/cars';
const suffix = randomUUID().slice(0, 8);
const credentials = { password: 'local-car-test-password' };
let server, root, owner, manager, agent, actorId, category, draftCategory;
let mediaIds;
let failAudit = false;

function input(name, fields = {}) {
  return {
    name: name + ' ' + suffix,
    vehicleCategoryId: category.id,
    manufacturer: 'Test Motors',
    model: 'Tourer',
    seats: 4,
    luggageCapacity: 2,
    hasAc: true,
    transmission: 'MANUAL',
    driverIncluded: true,
    ...fields,
  };
}
async function call(path, expected, { method = 'GET', body, cookie = owner, csrf = true } = {}) {
  const response = await fetch(root + path, {
    method,
    headers: {
      Origin: origin,
      Cookie: cookie ?? '',
      'Content-Type': 'application/json',
      ...(csrf && { 'X-TukTuk-CSRF': '1' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const payload = await response.json();
  assert.equal(response.status, expected, method + ' ' + path + ': ' + JSON.stringify(payload));
  return { response, payload };
}
const create = async (body, expected = 201) =>
  (await call(cars, expected, { method: 'POST', body })).payload;
const update = async (row, fields, expected = 200) =>
  (
    await call(cars + '/' + row.id, expected, {
      method: 'PATCH',
      body: { expectedUpdatedAt: row.updatedAt, ...fields },
    })
  ).payload;
const changeStatus = async (row, status, expected = 200) =>
  (await call(cars + '/' + row.id + '/status', expected, { method: 'PATCH', body: { status } }))
    .payload;
const items = (ids) => ids.map((mediaAssetId) => ({ mediaAssetId, altTextOverride: 'Exterior' }));

before(async () => {
  const repository = createCarRepository(prisma);
  server = createApp(
    { config, repository: createAuthRepository(prisma) },
    undefined,
    undefined,
    undefined,
    undefined,
    {
      ...repository,
      write: (run) =>
        repository.write((tx) =>
          run({
            ...tx,
            audit: (...args) => {
              if (failAudit) throw new Error('Fixture audit failure');
              return tx.audit(...args);
            },
          }),
        ),
    },
  ).listen(0, '127.0.0.1');
  await once(server, 'listening');
  root = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const passwordHash = await hash(credentials.password);
  for (const role of ['OWNER', 'MANAGER', 'AGENT']) {
    const email = role.toLowerCase() + '-car-' + suffix + '@example.test';
    const account = await prisma.adminAccount.create({
      data: { email, displayName: role, role, passwordHash },
    });
    const { response } = await call('/auth/login', 200, {
      method: 'POST',
      body: { email, ...credentials },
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
  category = await prisma.vehicleCategoryRecord.create({
    data: { code: 'VAN', slug: 'van', name: 'Van', status: 'PUBLISHED', publishedAt: new Date() },
  });
  draftCategory = await prisma.vehicleCategoryRecord.create({
    data: { code: 'SEDAN', slug: 'sedan', name: 'Sedan' },
  });
  mediaIds = [];
  for (const index of [1, 2]) {
    const media = await prisma.mediaAsset.create({
      data: {
        imagekitFileId: 'car-' + suffix + '-' + index,
        url: 'https://ik.imagekit.io/test/car-' + index + '.png',
        mimeType: 'image/png',
        width: 480,
        height: 320,
      },
    });
    mediaIds.push(media.id);
  }
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
});

test('requires an active session, owner mutations and CSRF, with read access across admin roles', async () => {
  await call(cars, 401, { cookie: '' });
  await call(cars + '/categories', 401, { cookie: '' });
  for (const cookie of [manager, agent]) {
    await call(cars, 200, { cookie });
    const { payload } = await call(cars + '/categories', 200, { cookie });
    assert.deepEqual(
      payload.map(({ id }) => id),
      [draftCategory.id, category.id],
    );
    await call(cars, 403, { method: 'POST', body: input('Forbidden'), cookie });
  }
  await call(cars, 403, { method: 'POST', body: input('Missing CSRF'), csrf: false });
});

test('validates category references, constraints, identities and query whitelist', async () => {
  for (const scope of [
    { vehicleCategoryId: randomUUID() },
    { name: '   ' },
    { seats: 0 },
    { seats: 32768 },
    { luggageCapacity: -1 },
    { luggageCapacity: 1.5 },
    { manufacturer: ' ' },
    { pricingType: 'PER_DAY', startingPrice: '-1' },
    { pricingType: 'PER_DAY', startingPrice: '1.001' },
    { startingPrice: '100' },
    { currencyCode: 'INR' },
    { registrationNumber: 'unsupported' },
  ])
    await create(input('Invalid', scope), 400);
  await call(cars + '?sortBy=startingPrice', 400);
  await call(cars + '?minSeats=0', 400);
});

test('creates, retrieves and updates exact rates and capacities with atomic audit and stale protection', async () => {
  const spec = input('Exact', {
    seats: 32767,
    luggageCapacity: 0,
    pricingType: 'PER_DAY',
    startingPrice: '999999999999.99',
  });
  const { response, payload: row } = await call(cars, 201, { method: 'POST', body: spec });
  assert.equal(response.headers.get('location'), '/api/v1' + cars + '/' + row.id);
  assert.equal(row.status, 'DRAFT');
  assert.equal(row.seats, 32767);
  assert.equal(row.luggageCapacity, 0);
  assert.deepEqual(row.price, { amount: '999999999999.99', currencyCode: 'INR' });
  assert.deepEqual((await call(cars + '/' + row.id, 200)).payload, row);
  const edited = await update(row, {
    pricingType: 'PER_KILOMETRE',
    startingPrice: '0',
    currencyCode: 'usd',
    seats: 7,
  });
  assert.deepEqual(edited.price, { amount: '0.00', currencyCode: 'USD' });
  assert.equal(edited.seats, 7);
  assert.equal(edited.createdAt, row.createdAt);
  await update(row, { seats: 8 }, 409);
  const audits = await prisma.auditLog.findMany({
    where: { entityId: row.id, actorAdminId: actorId, entityType: 'CAR' },
  });
  assert.deepEqual(audits.map(({ action }) => action).sort(), ['CREATE', 'UPDATE']);
});

test('rejects sequential and concurrent duplicate slugs', async () => {
  const body = input('Unique');
  const request = () =>
    fetch(root + cars, {
      method: 'POST',
      headers: {
        Origin: origin,
        Cookie: owner,
        'Content-Type': 'application/json',
        'X-TukTuk-CSRF': '1',
      },
      body: JSON.stringify(body),
    });
  const responses = await Promise.all([request(), request()]);
  assert.deepEqual(responses.map(({ status }) => status).sort(), [201, 409]);
  await create(body, 409);
});

test('searches and filters records with stable server pagination', async () => {
  const first = await create(input('Paged Alpha', { seats: 7 }));
  const second = await create(input('Paged Beta', { seats: 8 }));
  await create(input('Paged Too Small', { seats: 3 }));
  await create(input('Paged Sedan', { seats: 9, vehicleCategoryId: draftCategory.id }));
  const query =
    '?search=Paged&status=DRAFT&vehicleCategoryId=' +
    category.id +
    '&minSeats=7&sortBy=seats&sortDirection=desc&pageSize=1';
  const { payload: results } = await call(cars + query, 200);
  assert.equal(results.total, 2);
  assert.equal(results.totalPages, 2);
  assert.equal(results.items[0].id, second.id);
  assert.equal((await call(cars + query + '&page=2', 200)).payload.items[0].id, first.id);
});

test('attaches ordered galleries, forks shared edits, and detaches while preserving media', async () => {
  const row = await create(
    input('Gallery', { gallery: { expected: null, items: items(mediaIds) } }),
  );
  const other = await create(input('Shared owner'));
  await prisma.car.update({ where: { id: other.id }, data: { galleryId: row.gallery.id } });
  assert.equal(row.cover.asset.id, mediaIds[0]);
  const change = {
    expected: { id: row.gallery.id, updatedAt: row.gallery.updatedAt },
    items: items([...mediaIds].reverse()),
  };
  const updated = await update(row, { gallery: change });
  assert.notEqual(updated.gallery.id, row.gallery.id);
  assert.equal(updated.cover.asset.id, mediaIds[1]);
  assert.equal((await call(cars + '/' + other.id, 200)).payload.cover.asset.id, mediaIds[0]);
  const detached = await update(updated, {
    gallery: {
      expected: {
        id: updated.gallery.id,
        updatedAt: updated.gallery.updatedAt,
      },
      items: [],
    },
  });
  assert.equal(detached.gallery, null);
  assert.equal(await prisma.mediaAsset.count({ where: { id: { in: mediaIds } } }), 2);
});

test('enforces category and price readiness and preserves first publication across transitions', async () => {
  const draft = await create(
    input('Readiness', { vehicleCategoryId: draftCategory.id, pricingType: 'PER_DAY' }),
  );
  assert.equal(draft.price, null);
  await changeStatus(draft, 'PUBLISHED', 409);
  const readyCategory = await update(draft, { vehicleCategoryId: category.id });
  await changeStatus(readyCategory, 'PUBLISHED', 409);
  const onRequest = await update(readyCategory, { pricingType: 'ON_REQUEST' });
  const published = await changeStatus(onRequest, 'PUBLISHED');
  assert.equal(published.cover, null);
  await update(published, { vehicleCategoryId: draftCategory.id }, 409);
  await update(published, { slug: 'published-slug-change' }, 409);
  const draftAgain = await changeStatus(published, 'DRAFT');
  const archived = await changeStatus(draftAgain, 'ARCHIVED');
  await changeStatus(archived, 'DRAFT', 409);
  assert.equal((await changeStatus(archived, 'PUBLISHED')).publishedAt, published.publishedAt);
});

test('preserves historical booking references and snapshots through edits and archive', async () => {
  const row = await create(
    input('Historical', { pricingType: 'FIXED_TRIP', startingPrice: '3500.25' }),
  );
  const published = await changeStatus(row, 'PUBLISHED');
  const bookingId = randomUUID();
  const snapshot = {
    version: 1,
    name: row.name,
    slug: row.slug,
    cataloguePrice: { ...row.price, basis: row.pricingType },
  };
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`INSERT INTO bookings (id, reference, type, source, contact_name, contact_phone)
      VALUES (${bookingId}::uuid, ${'CAR-' + suffix.toUpperCase()}, 'CAR', 'WEBSITE', 'Guest', '+919876543210')`;
    await tx.$executeRaw`INSERT INTO car_booking_details
      (booking_id, car_id, trip_type, pickup_at, travel_timezone, pickup_location, dropoff_location,
       passenger_count, catalogue_snapshot)
      VALUES (${bookingId}::uuid, ${row.id}::uuid, 'ONE_WAY', '2030-01-01T12:00:00Z',
      'Asia/Kolkata', 'Airport', 'Hotel', 3, ${JSON.stringify(snapshot)}::jsonb)`;
  });
  const changed = await update(published, { seats: 2, startingPrice: '4500.00' });
  await changeStatus(changed, 'ARCHIVED');
  const booking = await prisma.carBookingDetails.findUnique({ where: { bookingId } });
  assert.equal(booking.carId, row.id);
  assert.equal(booking.passengerCount, 3);
  assert.deepEqual(booking.catalogueSnapshot, snapshot);
  assert.equal((await prisma.booking.findUnique({ where: { id: bookingId } })).status, 'PENDING');
  await assert.rejects(prisma.car.delete({ where: { id: row.id } }));
});

test('rolls vehicle, gallery and audit writes back together on audit failure', async () => {
  const body = input('Rollback', { gallery: { expected: null, items: items(mediaIds) } });
  failAudit = true;
  try {
    await create(body, 500);
  } finally {
    failAudit = false;
  }
  assert.equal(await prisma.car.count({ where: { name: body.name } }), 0);
  assert.equal(await prisma.gallery.count({ where: { name: body.name } }), 0);
});
