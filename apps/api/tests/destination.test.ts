import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { createApp } from '../src/app.js';
import { loadAuthConfig } from '../src/config/auth.js';
import { Prisma, type PrismaClient } from '../src/generated/prisma/client.js';
import type { AuthRepository } from '../src/modules/auth/auth.repository.js';
import { createCookies } from '../src/modules/auth/auth.cookies.js';
import { createTokens } from '../src/modules/auth/auth.tokens.js';
import { createDestinationRepository } from '../src/modules/destinations/destination.repository.js';

const origin = 'http://localhost:4201';
const config = loadAuthConfig({
  JWT_ACCESS_SECRET: 'test-only-access-key-for-destinations',
  JWT_REFRESH_SECRET: 'test-only-refresh-key-for-destinations',
  AUTH_ALLOWED_ORIGINS: origin,
});
const input = { name: '  Gulmarg Valley ', countryCode: 'in' };

test('rechecks dependencies after an archive serialization failure', async (context) => {
  const f = await fixture(context);
  const row = await (await f.request('', 'POST', input)).json();
  const path = '/' + row.id;
  assert.equal((await f.request(path + '/status', 'PATCH', { status: 'PUBLISHED' })).status, 200);
  f.raceArchive();
  const response = await f.request(path + '/status', 'PATCH', { status: 'ARCHIVED' });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error.code, 'DESTINATION_IN_USE');
  assert.equal((await (await f.request(path)).json()).status, 'PUBLISHED');
  assert.equal(f.audit().length, 2);
});
const timestamp = new Date();
const actorAdminId = randomUUID();
const sessionId = randomUUID();

type Row = {
  id: string;
  name: string;
  slug: string;
  countryCode: string;
  region: string | null;
  description: string | null;
  galleryId: string | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  publishedAt: Date | null;
};
type Filter = { status?: string; OR?: Record<string, { contains: string }>[] };

async function fixture(context: TestContext) {
  let role: 'OWNER' | 'MANAGER' | 'AGENT' = 'OWNER';
  let rows = new Map<string, Row>();
  let audit: unknown[] = [];
  let queue = Promise.resolve();
  let hasDependents = false;
  let conflictOnArchive = false;
  let failAudit = false;
  const auth = {
    findActiveSession: async (sid: string, id: string) =>
      sid === sessionId && id === actorAdminId
        ? {
            expiresAt: new Date(Date.now() + 60_000),
            admin: { id, email: 'owner@example.test', displayName: 'Owner', role },
          }
        : null,
  } as AuthRepository;
  function filter(where: Filter) {
    return [...rows.values()].filter(
      (row) =>
        (!where.status || row.status === where.status) &&
        (!where.OR ||
          where.OR.some((predicate) =>
            Object.entries(predicate).some(([key, value]) =>
              String(row[key as keyof Row] ?? '')
                .toLowerCase()
                .includes(value.contains.toLowerCase()),
            ),
          )),
    );
  }
  const db = {
    destination: {
      findUnique: async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null,
      findFirst: async () => (hasDependents ? { id: 'dependent' } : null),
      count: async ({ where }: { where: Filter }) => filter(where).length,
      findMany: async ({
        where,
        orderBy,
        skip,
        take,
      }: {
        where: Filter;
        orderBy: Record<string, 'asc' | 'desc'>[];
        skip: number;
        take: number;
      }) =>
        filter(where)
          .sort((a, b) => {
            for (const order of orderBy) {
              const [field, direction] = Object.entries(order)[0]!;
              const key = field as keyof Row;
              const comparison = String(a[key]).localeCompare(String(b[key]));
              if (comparison) return direction === 'asc' ? comparison : -comparison;
            }
            return 0;
          })
          .slice(skip, skip + take),
      create: async ({ data }: { data: Pick<Row, 'name' | 'slug' | 'countryCode'> }) => {
        if ([...rows.values()].some(({ slug }) => slug === data.slug)) {
          throw new Prisma.PrismaClientKnownRequestError('test constraint violation', {
            code: 'P2002',
            clientVersion: 'test',
          });
        }
        const row: Row = {
          id: randomUUID(),
          status: 'DRAFT',
          region: null,
          description: null,
          galleryId: null,
          publishedAt: null,
          createdAt: timestamp,
          updatedAt: timestamp,
          ...data,
        };
        rows.set(row.id, row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
        if (conflictOnArchive && data.status === 'ARCHIVED') {
          conflictOnArchive = false;
          hasDependents = true;
          throw new Prisma.PrismaClientKnownRequestError('test serialization conflict', {
            code: 'P2034',
            clientVersion: 'test',
          });
        }
        const row = { ...rows.get(where.id)!, ...data };
        rows.set(row.id, row);
        return row;
      },
    },
    auditLog: {
      create: async ({ data }: { data: unknown }) => {
        if (failAudit) throw new Error('test audit failure');
        audit.push(data);
      },
    },
    $transaction(task: Promise<unknown>[] | ((tx: unknown) => Promise<unknown>)) {
      if (Array.isArray(task)) return Promise.all(task);
      const run = queue.then(async () => {
        const beforeRows = new Map(rows);
        const beforeAudit = [...audit];
        try {
          return await task(db);
        } catch (error) {
          rows = beforeRows;
          audit = beforeAudit;
          throw error;
        }
      });
      queue = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
  };
  const server = createApp(
    { config, repository: auth },
    createDestinationRepository(db as unknown as PrismaClient),
  ).listen(0, '127.0.0.1');
  context.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/admin/destinations`;
  const token = createTokens(config).issue(
    actorAdminId,
    sessionId,
    new Date(Date.now() + 60_000),
  ).access;
  const cookie = `${createCookies(config).names.access}=${token}`;
  return {
    role: (value: typeof role) => {
      role = value;
    },
    dependents: () => {
      hasDependents = true;
    },
    raceArchive: () => {
      conflictOnArchive = true;
    },
    failAudit: () => {
      failAudit = true;
    },
    audit: () => audit,
    request(path = '', method = 'GET', body?: unknown, authenticated = true, csrf = true) {
      return fetch(url + path, {
        method,
        headers: {
          Origin: origin,
          'Content-Type': 'application/json',
          'X-TukTuk-CSRF': csrf ? '1' : '',
          ...(authenticated ? { Cookie: cookie } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    },
  };
}

test('requires authentication, OWNER writes and CSRF and rejects invalid inputs', async (context) => {
  const f = await fixture(context);
  assert.equal((await f.request('', 'GET', undefined, false)).status, 401);
  assert.equal((await f.request('', 'POST', input, true, false)).status, 403);
  for (const role of ['MANAGER', 'AGENT'] as const) {
    f.role(role);
    assert.equal((await f.request()).status, 200);
    assert.equal((await f.request('', 'POST', input)).status, 403);
  }
  f.role('OWNER');
  assert.equal((await f.request('', 'POST', { ...input, status: 'PUBLISHED' })).status, 400);
  assert.equal((await f.request('?pageSize=101')).status, 400);
  assert.equal((await f.request('?sortBy=description')).status, 400);
  assert.equal((await f.request('/bad-id')).status, 400);
});

test('creates, retrieves, validates and updates with audit metadata', async (context) => {
  const f = await fixture(context);
  const response = await f.request('', 'POST', input);
  assert.equal(response.status, 201);
  const row = await response.json();
  assert.equal(row.slug, 'gulmarg-valley');
  assert.equal(row.countryCode, 'IN');
  assert.equal(row.status, 'DRAFT');
  assert.equal(response.headers.get('location'), '/api/v1/admin/destinations/' + row.id);
  assert.deepEqual(await (await f.request('/' + row.id)).json(), row);
  assert.equal((await f.request('/' + randomUUID())).status, 404);
  assert.equal((await f.request('/' + row.id, 'PATCH', { galleryId: randomUUID() })).status, 400);
  assert.equal((await f.request('/' + row.id, 'PATCH', { countryCode: 'India' })).status, 400);
  const updated = await (
    await f.request('/' + row.id, 'PATCH', { name: ' Gulmarg ', region: ' Kashmir ' })
  ).json();
  assert.equal(updated.name, 'Gulmarg');
  assert.equal(updated.region, 'Kashmir');
  assert.equal(updated.slug, row.slug);
  assert.deepEqual(
    f.audit(),
    ['CREATE', 'UPDATE'].map((action) => ({
      actorAdminId,
      entityType: 'DESTINATION',
      entityId: row.id,
      action,
    })),
  );
});

test('maps concurrent and sequential slug conflicts and rolls back failed audits', async (context) => {
  const f = await fixture(context);
  const statuses = await Promise.all([f.request('', 'POST', input), f.request('', 'POST', input)]);
  assert.deepEqual(statuses.map((response) => response.status).sort(), [201, 409]);
  const conflict = await f.request('', 'POST', input);
  assert.equal((await conflict.json()).error.code, 'DESTINATION_SLUG_TAKEN');
  f.failAudit();
  assert.equal((await f.request('', 'POST', { ...input, name: 'Audit failure' })).status, 500);
  assert.equal((await (await f.request('?search=audit')).json()).total, 0);
  assert.equal(f.audit().length, 1);
});

test('filters searches, sorts and paginates destination records', async (context) => {
  const f = await fixture(context);
  for (const name of ['Zeta Valley', 'Alpha Valley', 'Village']) {
    await f.request('', 'POST', { ...input, name });
  }
  const query = '?search=vAlLeY&status=DRAFT&pageSize=1&sortBy=name&sortDirection=desc';
  const first = await (await f.request(query)).json();
  const second = await (await f.request(query + '&page=2')).json();
  assert.deepEqual([first.total, first.totalPages, first.page, first.pageSize], [2, 2, 1, 1]);
  assert.equal(first.items[0].name, 'Zeta Valley');
  assert.equal(second.items[0].name, 'Alpha Valley');
  assert.equal('description' in second.items[0], false);
  assert.equal((await (await f.request('?status=PUBLISHED')).json()).total, 0);
});

test('publishes, unpublishes and republishes while preserving first publication and protecting dependents', async (context) => {
  const f = await fixture(context);
  const row = await (await f.request('', 'POST', input)).json();
  const path = '/' + row.id;
  const status = (value: string) => f.request(path + '/status', 'PATCH', { status: value });
  assert.equal((await status('DRAFT')).status, 409);
  const published = await (await status('PUBLISHED')).json();
  assert.ok(published.publishedAt);
  assert.equal((await f.request(path, 'PATCH', { slug: 'new-slug' })).status, 409);
  assert.equal((await status('DRAFT')).status, 200);
  assert.equal((await status('ARCHIVED')).status, 200);
  assert.equal((await status('DRAFT')).status, 409);
  const republished = await (await status('PUBLISHED')).json();
  assert.equal(republished.publishedAt, published.publishedAt);
  f.dependents();
  assert.equal((await status('DRAFT')).status, 409);
  const blocked = await status('ARCHIVED');
  assert.equal(blocked.status, 409);
  assert.equal((await blocked.json()).error.code, 'DESTINATION_IN_USE');
  assert.deepEqual(
    f.audit().map((record) => (record as { action: string }).action),
    ['CREATE', 'PUBLISH', 'STATUS_CHANGE', 'ARCHIVE', 'PUBLISH'],
  );
});
