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
import { createPackageRepository } from '../dist/modules/packages/package.repository.js';

const database = process.env.PACKAGE_TEST_DATABASE_URL;
if (!database)
  throw new Error('Set PACKAGE_TEST_DATABASE_URL to a disposable migrated local database.');
const target = new URL(database);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(target.hostname));
assert.match(target.pathname, /^\/tuktuk_test_[a-z0-9_]+$/);
assert.equal(target.search, '');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: database }) });
const origin = 'http://localhost:4201';
const config = loadAuthConfig({
  AUTH_ALLOWED_ORIGINS: origin,
  JWT_ACCESS_SECRET: 'package-test-access-only-0123456789',
  JWT_REFRESH_SECRET: 'package-test-refresh-only-0123456789',
});
const api = '/admin/packages';
const destinations = '/admin/destinations';
const suffix = randomUUID().slice(0, 8);
const passport = 'package-postgres-fixture';
let root;
let server;
let owner;
let agent;
let ownerId;
let publishedId;
let draftId;
let assetId;
let packageWithGallery;
let afterDestinationRead;

async function request(path, expected, { method = 'GET', body, cookie = owner, csrf = true } = {}) {
  const response = await fetch(root + path, {
    method,
    headers: {
      Origin: origin,
      Cookie: cookie ?? '',
      'Content-Type': 'application/json',
      ...(csrf ? { 'X-TukTuk-CSRF': '1' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(data)}`);
  return { data, response };
}
const create = async (data, expected = 201) =>
  (await request(api, expected, { method: 'POST', body: data })).data;
const update = async (row, body, expected = 200) =>
  (
    await request(api + '/' + row.id, expected, {
      method: 'PATCH',
      body: { expectedUpdatedAt: row.updatedAt, ...body },
    })
  ).data;
const change = async (path, id, status, expected = 200) =>
  (await request(path + '/' + id + '/status', expected, { method: 'PATCH', body: { status } }))
    .data;
const draft = (name = 'Valley package') => ({
  name: `${name} ${suffix}`,
  category: 'ADVENTURE',
  pricingType: 'PER_PERSON',
  durationNights: 0,
});
const day = (title, destinationId) => ({
  title,
  description: 'Explore the valley.',
  destinationId,
});
const gallery = () => ({
  expected: null,
  items: [{ mediaAssetId: assetId, altTextOverride: 'Mountain view' }],
});
const destination = async (name, status) => {
  const { data } = await request(destinations, 201, {
    method: 'POST',
    body: { name: `${name} ${suffix}`, countryCode: 'IN' },
  });
  if (status) await change(destinations, data.id, status);
  return data.id;
};

before(async () => {
  const repository = createPackageRepository(prisma);
  server = createApp(
    { config, repository: createAuthRepository(prisma) },
    createDestinationRepository(prisma),
    undefined,
    {
      ...repository,
      write: (run) => repository.write((tx) => run({
        ...tx,
        async destinations(ids) {
          const rows = await tx.destinations(ids);
          await afterDestinationRead?.();
          return rows;
        },
      })),
    },
  ).listen(0, '127.0.0.1');
  await once(server, 'listening');
  root = `http://127.0.0.1:${server.address().port}/api/v1`;
  const passwordHash = await hash(passport);
  for (const role of ['OWNER', 'AGENT']) {
    const email = `${role.toLowerCase()}-${suffix}@example.test`;
    const account = await prisma.adminAccount.create({
      data: { email, displayName: role, passwordHash, role },
    });
    const { response } = await request('/auth/login', 200, {
      method: 'POST',
      cookie: '',
      body: { email, password: passport },
    });
    const cookie = response.headers
      .getSetCookie()
      .map((line) => line.split(';')[0])
      .join('; ');
    if (role === 'OWNER') {
      owner = cookie;
      ownerId = account.id;
    } else {
      agent = cookie;
    }
  }
  publishedId = await destination('Published destination', 'PUBLISHED');
  draftId = await destination('Draft destination');
  assetId = (
    await prisma.mediaAsset.create({
      data: {
        imagekitFileId: 'test-' + suffix,
        url: 'https://ik.imagekit.io/test/image.png',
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

test('authenticates package access and rejects unauthorized, CSRF and invalid writes', async () => {
  await request(api, 401, { cookie: '' });
  await request(api, 200, { cookie: agent });
  await request(api, 403, { method: 'POST', body: draft(), cookie: agent });
  await request(api, 403, { method: 'POST', body: draft(), csrf: false });
  await create({ ...draft(), durationNights: -1 }, 400);
  await create({ ...draft(), destinationIds: [publishedId, publishedId] }, 400);
  await create({ ...draft(), destinationIds: [randomUUID()] }, 400);
  await create({ ...draft(), itinerary: [day('Unselected destination', draftId)] }, 400);
  await create({ ...draft(), startingPrice: '0.10', discountedPrice: '0.11' }, 400);
  await create({ ...draft(), currencyCode: 'INR' }, 400);
  await create({ ...draft(), itinerary: [day('One', null), day('Two', null)] }, 400);
  await create({ ...draft(), minTravellers: 3, maxTravellers: 2 }, 400);
  await request(api + '/' + randomUUID(), 404);
});

test('destination unpublication uses a supported audit action on PostgreSQL', async () => {
  const id = await destination('Unpublication regression', 'PUBLISHED');
  const row = await change(destinations, id, 'DRAFT');
  assert.equal(row.status, 'DRAFT');
  assert.ok(row.publishedAt);
  assert.equal(
    await prisma.auditLog.count({
      where: { entityId: id, entityType: 'DESTINATION', action: 'STATUS_CHANGE' },
    }),
    1,
  );
});

test('creates, retrieves and atomically updates itinerary, ordered destinations, terms, money and gallery', async () => {
  const input = {
    ...draft(),
    durationNights: 1,
    startingPrice: '999999999999.99',
    discountedPrice: '999999999999.98',
    destinationIds: [publishedId, draftId],
    itinerary: [day('Arrival', publishedId), day('Walk', draftId)],
    inclusions: ['Guide'],
    exclusions: ['Flights'],
    gallery: gallery(),
  };
  const { data: row, response } = await request(api, 201, { method: 'POST', body: input });
  assert.ok(response.headers.get('location').endsWith(row.id));
  assert.equal(row.startingPrice, '999999999999.99');
  assert.equal(row.discountedPrice, '999999999999.98');
  assert.equal(row.currencyCode, 'INR');
  assert.equal(row.status, 'DRAFT');
  assert.equal(row.cover.asset.id, assetId);
  assert.equal(row.gallery.items[0].altTextOverride, 'Mountain view');
  assert.deepEqual((await request(api + '/' + row.id, 200)).data, row);
  const changed = await update(row, {
    destinationIds: [draftId, publishedId],
    itinerary: [...row.itinerary].reverse().map(({ dayNumber, ...day }) => day),
    exclusions: [],
  });
  assert.deepEqual(
    changed.itinerary.map(({ id, dayNumber }) => [id, dayNumber]),
    [
      [row.itinerary[1].id, 1],
      [row.itinerary[0].id, 2],
    ],
  );
  assert.deepEqual(
    changed.destinations.map(({ id, position }) => [id, position]),
    [
      [row.destinations[1].id, 0],
      [row.destinations[0].id, 1],
    ],
  );
  assert.deepEqual(changed.exclusions, []);
  await update(row, { name: 'Stale update' }, 409);
  await update(changed, { itinerary: [{ ...day('Foreign day', null), id: randomUUID() }] }, 400);
  const audit = await prisma.auditLog.findMany({
    where: { entityId: row.id, actorAdminId: ownerId, entityType: 'TOUR_PACKAGE' },
  });
  assert.deepEqual(audit.map(({ action }) => action).sort(), ['CREATE', 'UPDATE']);
  packageWithGallery = changed;
});

test('forks a shared gallery and leaves the original membership and provider asset intact', async () => {
  const source = packageWithGallery;
  assert.ok(source);
  const other = await create(draft('Other gallery package'));
  await prisma.tourPackage.update({
    where: { id: other.id },
    data: { galleryId: source.gallery.id },
  });
  const changed = await update(source, {
    gallery: {
      expected: { id: source.gallery.id, updatedAt: source.gallery.updatedAt },
      items: [{ mediaAssetId: assetId, altTextOverride: 'New cover caption' }],
    },
  });
  assert.notEqual(changed.gallery.id, source.gallery.id);
  assert.equal(
    (await request(api + '/' + other.id, 200)).data.gallery.items[0].altTextOverride,
    'Mountain view',
  );
  const detached = await update(changed, {
    gallery: {
      expected: { id: changed.gallery.id, updatedAt: changed.gallery.updatedAt },
      items: [],
    },
  });
  assert.equal(detached.gallery, null);
  assert.ok(await prisma.mediaAsset.findUnique({ where: { id: assetId } }));
});

test('filters, paginates and sorts and resolves concurrent duplicate slug creation', async () => {
  await create({ ...draft('Sort alpha'), destinationIds: [publishedId] });
  await create({ ...draft('Sort zulu'), destinationIds: [publishedId] });
  await create({ ...draft('Sort filtered'), destinationIds: [draftId] });
  const query = `?search=sort%20&destinationId=${publishedId}&status=DRAFT&sortBy=name&sortDirection=desc&pageSize=1`;
  const first = (await request(api + query, 200)).data;
  const second = (await request(api + query + '&page=2', 200)).data;
  assert.equal(first.total, 2);
  assert.equal(first.totalPages, 2);
  assert.match(first.items[0].name, /zulu/);
  assert.match(second.items[0].name, /alpha/);
  const same = draft('Concurrent slug');
  const call = () =>
    fetch(root + api, {
      method: 'POST',
      headers: {
        Origin: origin,
        Cookie: owner,
        'X-TukTuk-CSRF': '1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(same),
    });
  const results = await Promise.all([call(), call()]);
  assert.deepEqual(results.map((res) => res.status).sort(), [201, 409]);
  await create(same, 409);
});

test('enforces readiness, first-publication history and the destination dependency guard', async () => {
  const row = await create({
    ...draft('Lifecycle'),
    destinationIds: [draftId],
    itinerary: [day('Arrival', draftId)],
  });
  assert.equal(
    (await change(api, row.id, 'PUBLISHED', 409)).error.code,
    'PACKAGE_DESTINATION_UNAVAILABLE',
  );
  const ready = await update(row, {
    destinationIds: [publishedId],
    itinerary: [{ ...day('Arrival', publishedId), id: row.itinerary[0].id }],
  });
  const published = await change(api, ready.id, 'PUBLISHED');
  await change(api, published.id, 'PUBLISHED', 409);
  await update(published, { slug: 'different-slug' }, 409);
  await update(published, { itinerary: [] }, 409);
  await change(destinations, publishedId, 'ARCHIVED', 409);
  const unpublish = await change(api, published.id, 'DRAFT');
  assert.equal(unpublish.publishedAt, published.publishedAt);
  await change(api, published.id, 'ARCHIVED');
  await change(api, published.id, 'DRAFT', 409);
  const republished = await change(api, published.id, 'PUBLISHED');
  assert.equal(republished.publishedAt, published.publishedAt);
  await change(api, published.id, 'ARCHIVED');
});

test('concurrent package publication and destination archival cannot both succeed', async () => {
  const destinationId = await destination('Concurrent publication', 'PUBLISHED');
  const row = await create({
    ...draft('Concurrent publication'),
    destinationIds: [destinationId],
    itinerary: [day('Day trip', destinationId)],
  });
  const readinessRead = Promise.withResolvers();
  const release = Promise.withResolvers();
  let reads = 0;
  afterDestinationRead = async () => {
    reads++;
    if (reads === 1) {
      readinessRead.resolve();
      await release.promise;
    }
  };
  const publishing = change(api, row.id, 'PUBLISHED', 409);
  try {
    await Promise.race([readinessRead.promise, publishing.then(() => {
      throw new Error('Publication completed before the destination readiness check.');
    })]);
    await change(destinations, destinationId, 'ARCHIVED');
  } finally {
    release.resolve();
  }
  try {
    assert.equal((await publishing).error.code, 'PACKAGE_DESTINATION_UNAVAILABLE');
    assert.equal(reads, 2);
  } finally {
    afterDestinationRead = undefined;
  }
  const [pack, dest] = await Promise.all([
    prisma.tourPackage.findUnique({ where: { id: row.id } }),
    prisma.destination.findUnique({ where: { id: destinationId } }),
  ]);
  assert.equal(pack.status, 'DRAFT');
  assert.equal(dest.status, 'ARCHIVED');
});

test('rolls back changes to a package and its gallery when the audit insert fails', async () => {
  // The disposable database can reject only the operation under test.
  await prisma.$executeRawUnsafe(`CREATE FUNCTION phase7_force_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.entity_type = 'TOUR_PACKAGE' AND NEW.action = 'CREATE' THEN RAISE EXCEPTION 'fixture audit failure'; END IF;
    RETURN NEW; END $$`);
  try {
    await prisma.$executeRawUnsafe(`CREATE TRIGGER phase7_force_audit_failure BEFORE INSERT ON audit_logs
      FOR EACH ROW EXECUTE FUNCTION phase7_force_audit_failure()`);
    const name = draft('Atomic rollback').name;
    await create({ ...draft('Atomic rollback'), gallery: gallery() }, 500);
    assert.equal(await prisma.tourPackage.count({ where: { name } }), 0);
    assert.equal(await prisma.gallery.count({ where: { name } }), 0);
  } finally {
    await prisma.$executeRawUnsafe(
      'DROP TRIGGER IF EXISTS phase7_force_audit_failure ON audit_logs',
    );
    await prisma.$executeRawUnsafe('DROP FUNCTION phase7_force_audit_failure()');
  }
});
