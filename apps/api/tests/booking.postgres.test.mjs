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
import { createBookingService } from '../dist/modules/bookings/booking.service.js';
import { createAgencyService } from '../dist/modules/agency/agency.service.js';
import { createPublicRepository } from '../dist/modules/public-catalogue/public.repository.js';
import { agencyCases } from './agency.postgres-cases.mjs';

const connectionString = process.env.BOOKING_TEST_DATABASE_URL;
assert.ok(connectionString, 'Provide a migrated disposable local booking test database.');
const url = new URL(connectionString);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
assert.match(url.pathname, /^\/tuktuk_test_[a-z0-9_]+$/);
assert.equal(url.search, '');
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
const service = createBookingService(db);
const origin = 'http://localhost:4201';
const config = loadAuthConfig({
  AUTH_ALLOWED_ORIGINS: origin,
  JWT_ACCESS_SECRET: 'booking-local-test-access-0123456789',
  JWT_REFRESH_SECRET: 'booking-local-test-refresh-0123456789',
});
const guest = { name: 'Synthetic Test Guest', phone: '+1 (202) 555-0102', email: 'booking@example.test' };
const published = { status: 'PUBLISHED', publishedAt: new Date() };
const packageRequest = { type: 'PACKAGE', slug: 'test-tour', departureDate: '2099-03-05', adultCount: 2, childCount: 0 };
const hotelRequest = { type: 'HOTEL', slug: 'test-hotel', checkInDate: '2099-03-05', checkOutDate: '2099-03-07', adultCount: 2, childCount: 0, roomCount: 1 };
const carRequest = { type: 'CAR', slug: 'test-car', tripType: 'LOCAL_SIGHTSEEING', pickupAt: '2099-03-04T22:00:00.000Z',
  travelTimezone: 'Asia/Kolkata', pickupLocation: 'Town Square', dropoffLocation: 'Union Station', passengerCount: 2 };
let server, root, owner, manager, ownerId, tour, hotel, room, otherRoom, car, destination;
const receipts = {};
let failAudit = false;

async function request(path, { method = 'GET', body, cookie, csrf = true, key, publicOrigin } = {}) {
  const response = await fetch(root + path, {
    method, headers: {
      ...(cookie ? { Cookie: cookie, Origin: origin } : {}),
      ...(csrf ? { 'X-TukTuk-CSRF': '1' } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(key ? { 'Idempotency-Key': key } : {}),
      ...(publicOrigin ? { Origin: publicOrigin } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  return { response, body: await response.json(), status: response.status };
}
const submit = (details, contact = guest, key = randomUUID(), publicOrigin) =>
  request('/public/bookings', { method: 'POST', body: { details, contact }, key, publicOrigin });
const admin = (path = '', options = {}) => request('/admin/bookings' + path, { cookie: owner, ...options });
agencyCases({
  db, request, actors: () => ({ owner, manager, ownerId }), bookingService: service,
  packageRequest: () => ({ type: 'PACKAGE', packageId: tour.id, departureDate: '2099-03-05', adultCount: 2, childCount: 0 }),
});
async function booking(reference) {
  const row = await db.booking.findUniqueOrThrow({ where: { reference }, select: { id: true } });
  return service.detail(row.id);
}

before(async () => {
  const wrapped = { ...service, submit: async (input) => {
    if (failAudit) {
      await db.$executeRawUnsafe("ALTER TABLE audit_logs ADD CONSTRAINT local_test_audit_fail CHECK (entity_type <> 'BOOKING') NOT VALID");
      try { return await service.submit(input); }
      finally { await db.$executeRawUnsafe('ALTER TABLE audit_logs DROP CONSTRAINT local_test_audit_fail'); }
    }
    return service.submit(input);
  } };
  server = createApp({ config, repository: createAuthRepository(db) }, undefined, undefined,
    undefined, undefined, undefined, createPublicRepository(db), wrapped, createAgencyService(db)).listen(0, '127.0.0.1');
  await once(server, 'listening');
  root = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const password = 'synthetic-owner-test-2026';
  for (const role of ['OWNER', 'MANAGER']) {
    const email = role.toLowerCase() + '@example.test';
    const account = await db.adminAccount.create({ data: { displayName: role, email, role, passwordHash: await hash(password) } });
    const login = await request('/auth/login', { method: 'POST', body: { email, password }, publicOrigin: origin });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    const cookie = login.response.headers.getSetCookie().map((entry) => entry.split(';')[0]).join('; ');
    if (role === 'OWNER') { owner = cookie; ownerId = account.id; }
    else manager = cookie;
  }
  destination = await db.destination.create({ data: { ...published, name: 'Test Town', slug: 'test-town', countryCode: 'IN' } });
  tour = await db.tourPackage.create({ data: { ...published, name: 'Test Tour', slug: 'test-tour',
    category: 'LEISURE', durationNights: 1, pricingType: 'PER_GROUP', startingPrice: '9999999999.99', currencyCode: 'INR',
    minTravellers: 2, maxTravellers: 6, destinations: { create: { destinationId: destination.id, position: 0 } },
  } });
  hotel = await db.hotel.create({ data: { ...published, name: 'Test Hotel', slug: 'test-hotel', category: 'HOTEL', destinationId: destination.id } });
  const anotherHotel = await db.hotel.create({ data: { ...published, name: 'Another Hotel', slug: 'another-hotel', category: 'HOTEL', destinationId: destination.id } });
  room = await db.hotelRoomCategory.create({ data: { ...published, hotelId: hotel.id, slug: 'double', name: 'Double Room',
    maxGuests: 2, nightlyPrice: '123.45', currencyCode: 'INR' } });
  otherRoom = await db.hotelRoomCategory.create({ data: { ...published, hotelId: anotherHotel.id, slug: 'other', name: 'Other Room', maxGuests: 6 } });
  await db.hotelRoomCategory.create({ data: { ...published, hotelId: hotel.id, slug: 'family', name: 'Family Room', maxGuests: 4 } });
  const category = await db.vehicleCategoryRecord.create({ data: { ...published, code: 'VAN', slug: 'test-van', name: 'Test Van' } });
  car = await db.car.create({ data: { ...published, vehicleCategoryId: category.id, slug: 'test-car', name: 'Test Car', manufacturer: 'Test', model: 'Test',
    seats: 4, luggageCapacity: 2, hasAc: true, transmission: 'MANUAL', driverIncluded: true,
  } });
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await db.$disconnect();
});

test('anonymous requests create three PENDING bookings with distinct references and private records', async () => {
  const results = await Promise.all([packageRequest, hotelRequest, carRequest].map((details) => submit(details)));
  for (const { response, status, body } of results) {
    assert.equal(status, 201, JSON.stringify(body));
    assert.deepEqual(Object.keys(body).sort(), ['message', 'reference', 'status', 'type']);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(body.status, 'PENDING');
    assert.match(body.reference, /^TT-[0-9A-F]{20}$/);
    receipts[body.type] = body.reference;
    const stored = await booking(body.reference);
    assert.equal(stored.contact.phone, '+12025550102');
    assert.equal(stored.history[0].actor, null);
    assert.ok(Math.abs(Date.parse(stored.history[0].createdAt) - Date.parse(stored.createdAt)) < 5000);
    assert.equal(stored.catalogue.version, 1);
    const event = await db.auditLog.findFirst({ where: { entityId: stored.id, entityType: 'BOOKING' } });
    assert.equal(event.action, 'CREATE');
    assert.equal(event.actorAdminId, null);
  }
  assert.equal(new Set(Object.values(receipts)).size, 3);
  assert.equal((await booking(receipts.PACKAGE)).estimatedAmount, '9999999999.99');
  assert.equal((await booking(receipts.CAR)).original.returnAt, null);
  assert.equal((await booking(receipts.CAR)).travelStart, '2099-03-05');
  assert.equal(await db.customer.count({ where: { phone: '+12025550102' } }), 3);
});

test('strict input rejects malformed, mixed, and capacity-exceeding requests', async () => {
  for (const [details, contact] of [
    [{ ...packageRequest, hotelId: hotel.id }, guest],
    [packageRequest, { name: 'Missing mobile' }],
    [packageRequest, { ...guest, email: 'invalid' }],
    [{ ...packageRequest, departureDate: '2099-02-30' }, guest],
    [{ ...packageRequest, departureDate: '2000-01-01' }, guest],
    [{ ...packageRequest, adultCount: 1 }, guest],
    [{ ...hotelRequest, roomSlug: 'other' }, guest],
    [{ ...hotelRequest, roomSlug: 'double', childCount: 1 }, guest],
    [{ ...hotelRequest, checkOutDate: hotelRequest.checkInDate }, guest],
  ]) {
    const parsed = await serviceInput(details, contact);
    assert.equal(parsed.status, 400, JSON.stringify(parsed.body));
  }
});

async function serviceInput(details, contact = guest) {
  // Isolate API rate windows while exercising the same anonymous router.
  const app = createApp(undefined, undefined, undefined, undefined, undefined, undefined, undefined, service);
  const temp = app.listen(0, '127.0.0.1');
  await once(temp, 'listening');
  try {
    const response = await fetch('http://127.0.0.1:' + temp.address().port + '/api/v1/public/bookings', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
      body: JSON.stringify({ details, contact }),
    });
    return { status: response.status, body: await response.json() };
  } finally { await new Promise((resolve) => temp.close(resolve)); }
}

test('vehicle limits and trip-specific schedule are enforced', async () => {
  for (const fields of [{ passengerCount: 5 }, { tripType: 'ROUND_TRIP' }, { tripType: 'ONE_WAY', returnAt: '2099-03-05T06:00:00.000Z' }])
    assert.equal((await serviceInput({ ...carRequest, ...fields })).status, 400);
});

test('duplicates share one receipt while a reused token with different input conflicts', async () => {
  const key = randomUUID();
  const [first, second] = await Promise.all([submit(carRequest, guest, key), submit(carRequest, guest, key)]);
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.deepEqual(first.body, second.body);
  assert.equal((await submit({ ...carRequest, passengerCount: 3 }, guest, key)).status, 409);
  assert.equal((await submit(carRequest, guest, randomUUID(), 'https://invalid.example')).status, 403);
});

test('owner authorization, CSRF, safe search and pagination', async () => {
  assert.equal((await admin('', { cookie: '' })).status, 401);
  assert.equal((await admin('', { cookie: manager })).status, 403);
  assert.equal((await admin('', { method: 'POST', body: {}, csrf: false })).status, 403);
  const result = await admin('?search=booking%40example.test&pageSize=2&sort=reference&direction=asc');
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.items.length, 2);
  assert.ok(result.body.total > 2);
  assert.ok(result.body.items[0].reference < result.body.items[1].reference);
  assert.ok(result.body.items.every((item) => !('history' in item)));
});

test('manual creation uses trusted active ID without overwriting customer contact', async () => {
  const original = await db.booking.findUniqueOrThrow({ where: { reference: receipts.PACKAGE } });
  const { slug: _, ...details } = packageRequest;
  const result = await admin('', { method: 'POST', body: {
    source: 'PHONE', existingCustomerId: original.customerId, contact: { name: 'Assisted Guest', email: 'assisted@example.test' },
    details: { ...details, packageId: tour.id },
  } });
  assert.equal(result.status, 201, JSON.stringify(result.body));
  assert.equal(result.body.contact.phone, null);
  const stored = await db.booking.findUniqueOrThrow({ where: { reference: result.body.reference }, include: { customer: true } });
  assert.equal(stored.customer.fullName, guest.name);
  assert.equal(stored.createdByAdminId, ownerId);
});

test('hotel confirmation adds a different eligible category and keeps original estimate and selection', async () => {
  const requestWithRoom = await serviceInput({ ...hotelRequest, roomSlug: 'double' });
  assert.equal(requestWithRoom.status, 201, JSON.stringify(requestWithRoom.body));
  const initial = await booking(requestWithRoom.body.reference);
  assert.equal(initial.estimatedAmount, '246.90');
  const path = '/' + initial.id;
  const contacted = await admin(path + '/status', { method: 'PATCH', body: { updatedAt: initial.updatedAt, toStatus: 'CONTACTED' } });
  assert.equal(contacted.status, 200, JSON.stringify(contacted.body));
  assert.equal((await admin(path, { method: 'PATCH', body: { updatedAt: initial.updatedAt, internalAdminNotes: 'Stale' } })).status, 409);
  const replacement = await db.hotelRoomCategory.findUniqueOrThrow({ where: { hotelId_slug: { hotelId: hotel.id, slug: 'family' } } });
  const payload = { updatedAt: contacted.body.updatedAt, agreed: { amount: '999999999999.99', currencyCode: 'INR' },
    details: { ...initial.original, version: 1, roomCategoryId: replacement.id, adultCount: 4 } };
  for (const changed of [
    { ...payload, agreed: undefined },
    { ...payload, details: { ...payload.details, roomCategoryId: room.id } },
    { ...payload, details: { ...payload.details, roomCategoryId: otherRoom.id } },
    { ...payload, details: { ...payload.details, roomCategoryId: undefined } },
  ]) assert.equal((await admin(path + '/confirm', { method: 'POST', body: changed })).status, 400);
  const confirmations = await Promise.all([1, 2].map(() => admin(path + '/confirm', { method: 'POST', body: payload })));
  assert.deepEqual(confirmations.map(({ status }) => status).sort(), [200, 409], JSON.stringify(confirmations));
  const confirmed = confirmations.find((entry) => entry.status === 200).body;
  assert.equal(confirmed.agreedAmount, '999999999999.99');
  assert.equal(confirmed.estimatedAmount, '246.90');
  assert.equal(confirmed.confirmedBy, 'OWNER');
  assert.ok(confirmed.confirmedAt);
  assert.equal(confirmed.confirmedDetails.roomCategoryName, 'Family Room');
  assert.deepEqual(confirmed.original, initial.original);
  assert.deepEqual(confirmed.catalogue, initial.catalogue);
  assert.equal((await admin(path + '/status', { method: 'PATCH', body: { updatedAt: confirmed.updatedAt, toStatus: 'CONTACTED' } })).status, 409);
  const completed = await admin(path + '/status', { method: 'PATCH', body: { updatedAt: confirmed.updatedAt, toStatus: 'COMPLETED' } });
  assert.equal(completed.status, 200, JSON.stringify(completed.body));
  const history = await admin(path + '/history');
  assert.deepEqual(history.body.map(({ toStatus }) => toStatus), ['PENDING', 'CONTACTED', 'CONFIRMED', 'COMPLETED']);
  assert.equal(await db.auditLog.count({ where: { entityId: initial.id, action: 'STATUS_CHANGE' } }), 3);
});

test('hotel request without a room supports assignment at confirmation', async () => {
  const initial = await booking(receipts.HOTEL);
  assert.equal(initial.original.roomCategoryId, undefined);
  const confirmed = await admin('/' + initial.id + '/confirm', { method: 'POST', body: {
    updatedAt: initial.updatedAt, agreed: { amount: '456.78', currencyCode: 'INR' },
    details: { ...initial.original, version: 1, roomCategoryId: room.id },
  } });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  assert.equal(confirmed.body.original.roomCategoryId, undefined);
  assert.equal(confirmed.body.confirmedDetails.roomCategoryId, room.id);
});

test('catalogue withdrawal wins when the submission waits for its row lock', async () => {
  let pending;
  await db.$transaction(async (tx) => {
    await tx.car.update({ where: { id: car.id }, data: { status: 'ARCHIVED' } });
    pending = serviceInput(carRequest);
    // Wait until the booking transaction is blocked on the catalogue row.
    for (let attempt = 0; attempt < 30; attempt++) {
      const waits = await db.$queryRawUnsafe("SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE 'SELECT id FROM cars%'");
      if (waits.length) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assert.fail('Booking did not acquire a conflicting catalogue lock.');
  });
  assert.equal((await pending).status, 409);
});

test('audit failure rolls back the customer, booking and initial history', async () => {
  const counts = async () => Promise.all([db.booking.count(), db.customer.count(), db.bookingStatusHistory.count()]);
  const beforeCounts = await counts();
  failAudit = true;
  try { assert.equal((await submit(packageRequest)).status, 500); }
  finally { failAudit = false; }
  assert.deepEqual(await counts(), beforeCounts);
});

test('only one concurrent status change succeeds and terminal requests stay closed', async () => {
  const initial = await booking(receipts.CAR);
  const path = '/' + initial.id + '/status';
  const body = { updatedAt: initial.updatedAt, toStatus: 'REJECTED', reason: 'Availability' };
  const results = await Promise.all([
    admin(path, { method: 'PATCH', body }),
    admin(path, { method: 'PATCH', body: { ...body, toStatus: 'CANCELLED' } }),
  ]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409], JSON.stringify(results));
  const terminal = results.find(({ status }) => status === 200).body;
  assert.equal(terminal.history.length, 2);
  assert.equal((await admin(path, { method: 'PATCH', body: { updatedAt: terminal.updatedAt, toStatus: 'CONTACTED' } })).status, 409);
});

test('status history and audit failures roll back confirmation metadata and money', async () => {
  const initial = await booking(receipts.PACKAGE);
  const path = '/' + initial.id;
  const payload = { updatedAt: initial.updatedAt, agreed: { amount: '1200.42', currencyCode: 'INR' },
    details: { ...initial.original, version: 1 } };
  const conditions = [
    ['booking_status_history', "to_status <> 'CONFIRMED'"],
    ['audit_logs', "action <> 'STATUS_CHANGE'"],
  ];
  for (const [table, condition] of conditions) {
    await db.$executeRawUnsafe('ALTER TABLE ' + table + ' ADD CONSTRAINT local_test_confirmation_fail CHECK (' + condition + ') NOT VALID');
    try {
      const failed = await admin(path + '/confirm', { method: 'POST', body: payload });
      assert.equal(failed.status, 500);
      assert.deepEqual(await booking(initial.reference), initial);
    } finally {
      await db.$executeRawUnsafe('ALTER TABLE ' + table + ' DROP CONSTRAINT local_test_confirmation_fail');
    }
  }
});

test('tracking requires a matching mobile and returns status alone', async () => {
  const server = createApp(undefined, undefined, undefined, undefined, undefined, undefined, undefined, service)
    .listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const endpoint = 'http://127.0.0.1:' + server.address().port + '/api/v1/public/bookings/track';
    const track = (reference, phone) => fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference, phone }),
    });
    const found = await track(receipts.HOTEL.toLowerCase(), guest.phone);
    assert.equal(found.status, 200);
    assert.match(found.headers.get('cache-control'), /no-store/);
    assert.deepEqual(await found.json(), { status: 'CONFIRMED' });
    const wrong = await track(receipts.HOTEL, '+12025550199');
    const missing = await track('TT-DOES-NOT-EXIST', guest.phone);
    assert.equal(wrong.status, 404);
    assert.equal(missing.status, 404);
    assert.deepEqual(await wrong.json(), await missing.json());
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('references grant no anonymous read access and rate limiting is enforced', async () => {
  const response = await fetch(root + '/public/bookings/' + receipts.PACKAGE);
  assert.equal(response.status, 404);
  assert.doesNotMatch(await response.text(), /Synthetic Test Guest|booking@example\.test/);
  for (let attempt = 0; attempt < 9; attempt++) {
    const result = await submit(carRequest, { name: 'Rate Test' });
    if (result.status === 429) {
      assert.ok(Number(result.response.headers.get('retry-after')) >= 1);
      return;
    }
    assert.equal(result.status, 400);
  }
  assert.fail('Expected anonymous booking rate limit');
});
