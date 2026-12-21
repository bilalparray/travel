import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { loadAuthConfig } from '../src/config/auth.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { createCookies } from '../src/modules/auth/auth.cookies.js';
import type { AuthRepository } from '../src/modules/auth/auth.repository.js';
import { createTokens } from '../src/modules/auth/auth.tokens.js';
import { loadMediaConfig } from '../src/modules/media/media.config.js';
import { createMediaRepository } from '../src/modules/media/media.repository.js';
import { createImageKitProvider, ImageKitFailure } from '../src/modules/media/imagekit.provider.js';
import { createDestinationRepository } from '../src/modules/destinations/destination.repository.js';

const origin = 'http://localhost:4201';
const config = loadAuthConfig({
  JWT_ACCESS_SECRET: 'test-only-access-secret-for-phase-six',
  JWT_REFRESH_SECRET: 'test-only-refresh-secret-for-phase-six',
  AUTH_ALLOWED_ORIGINS: origin,
});
const mediaConfig = loadMediaConfig({
  IMAGEKIT_URL_ENDPOINT: 'https://ik.imagekit.io/test',
  IMAGEKIT_PRIVATE_KEY: 'mock',
});
const actor = randomUUID();
const sid = randomUUID();
const id = randomUUID();
const anotherId = randomUUID();
const png = sharp({ create: { width: 24, height: 16, channels: 3, background: '#68a4be' } })
  .png()
  .toBuffer();

async function fixture(context: TestContext, enabled = true) {
  const state = {
    role: 'OWNER' as 'OWNER' | 'AGENT',
    uploadError: undefined as ImageKitFailure | undefined,
    databaseFailure: false,
    compensationFailure: false,
    committed: false,
    uploads: 0,
    deletes: 0,
    stored: false,
    removed: false,
    blockUpload: undefined as Promise<void> | undefined,
    replacedMemberships: 0,
  };
  const row = {
    id,
    imagekitFileId: 'provider-test-id',
    deletionPendingAt: null as Date | null,
    mimeType: 'image/png',
    url: 'https://ik.imagekit.io/test/test.png',
    width: 24,
    height: 16,
    defaultAltText: null as string | null,
    createdAt: new Date(),
    updatedAt: new Date(),
    _count: { galleryItems: 0, agencySettings: 1 },
  };
  const audit: unknown[] = [];
  let galleryId = randomUUID();
  const destinationId = randomUUID();
  const destination = {
    id: destinationId,
    slug: 'phase-six',
    name: 'Phase Six',
    countryCode: 'IN',
    status: 'ARCHIVED',
    galleryId: null as string | null,
    region: null,
    description: null,
    publishedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  let galleryVersion = new Date();
  let shared = false;
  let galleryItems: { mediaAssetId: string; position: number; altTextOverride: string | null }[] =
    [];
  const db = {
    mediaAsset: {
      create: async ({
        data,
      }: {
        data: { mimeType: string; width: number; height: number; url: string };
      }) => {
        if (state.databaseFailure) throw new Error('db unavailable');
        Object.assign(row, data);
        state.stored = true;
        return row;
      },
      findMany: async ({ where, skip }: { where: unknown; skip: number }) => {
        assert.ok(where);
        return skip ? [] : [row];
      },
      count: async ({ where }: { where: { id?: { in: string[] } } }) =>
        where.id ? where.id.in.filter((value) => value === id || value === anotherId).length : 1,
      findUnique: async ({ where }: { where: { imagekitFileId?: string } }) =>
        state.removed ? null : where.imagekitFileId ? (state.committed || state.stored ? { id } : null) : row,
      update: async ({ data }: { data: { defaultAltText: string | null } }) =>
        Object.assign(row, data),
      deleteMany: async () => {
        if (state.removed) return { count: 0 };
        state.removed = true;
        return { count: 1 };
      },
    },
    destination: {
      findUnique: async () => destination,
      update: async ({ data }: { data: { galleryId: string | null } }) =>
        Object.assign(destination, data),
    },
    gallery: {
      findUnique: async ({ select }: { select: { _count?: unknown } }) =>
        select._count
          ? { updatedAt: galleryVersion, _count: { destinations: shared ? 2 : 1 } }
          : {
              id: galleryId,
              name: destination.name,
              updatedAt: galleryVersion,
              items: galleryItems.map((item) => ({ ...item, id: randomUUID(), mediaAsset: row })),
            },
      create: async ({
        data,
      }: {
        data: { items: { createMany: { data: typeof galleryItems } } };
      }) => {
        galleryId = randomUUID();
        galleryItems = data.items.createMany.data;
        return { id: galleryId };
      },
      update: async ({
        data,
      }: {
        data: { updatedAt: Date; items: { createMany: { data: typeof galleryItems } } };
      }) => {
        galleryVersion = data.updatedAt;
        galleryItems = data.items.createMany.data;
      },
      delete: async () => {
        galleryItems = [];
      },
    },
    galleryItem: {
      deleteMany: async () => {
        state.replacedMemberships++;
        galleryItems = [];
      },
    },
    auditLog: { create: async ({ data }: { data: unknown }) => audit.push(data) },
    $queryRaw: async () => [{ id }],
    $transaction: async (work: ((tx: unknown) => unknown) | Promise<unknown>[]) =>
      Array.isArray(work) ? Promise.all(work) : work(db),
  };
  const provider = {
    async upload() {
      state.uploads++;
      await state.blockUpload;
      if (state.uploadError) throw state.uploadError;
      return { fileId: 'provider-test-id', filePath: '/test.png', width: 24, height: 16 };
    },
    async metadata() {
      return { fileId: 'provider-test-id', filePath: '/test.png', width: 24, height: 16 };
    },
    deliveryUrl: () => row.url,
    async remove() {
      state.deletes++;
      if (state.compensationFailure) throw new Error('provider unavailable');
    },
  };
  const auth = {
    findActiveSession: async () => ({
      expiresAt: new Date(Date.now() + 60_000),
      admin: { id: actor, email: 'test@example.test', displayName: 'Test', role: state.role },
    }),
  } as unknown as AuthRepository;
  const prisma = db as unknown as PrismaClient;
  const server = createApp({ config, repository: auth }, createDestinationRepository(prisma), {
    config: mediaConfig,
    repository: createMediaRepository(prisma),
    provider: enabled ? provider : undefined,
  }).listen(0, '127.0.0.1');
  context.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/v1/admin';
  const token = createTokens(config).issue(actor, sid, new Date(Date.now() + 60_000)).access;
  const cookie = createCookies(config).names.access + '=' + token;

  function send(
    path: string,
    method = 'GET',
    data?: FormData | object,
    loggedIn = true,
    csrf = true,
  ) {
    const multipart = data instanceof FormData;
    return fetch(base + path, {
      method,
      body: multipart ? data : data === undefined ? undefined : JSON.stringify(data),
      headers: {
        Origin: origin,
        ...(multipart ? {} : { 'Content-Type': 'application/json' }),
        ...(loggedIn ? { Cookie: cookie } : {}),
        ...(csrf ? { 'X-TukTuk-CSRF': '1' } : {}),
      },
    });
  }

  async function upload(bytes = png, loggedIn = true, csrf = true) {
    const form = new FormData();
    form.set(
      'image',
      new Blob([Uint8Array.from(await bytes)], { type: 'image/png' }),
      'misleading-name.png',
    );
    return send('/media/upload', 'POST', form, loggedIn, csrf);
  }
  return {
    state,
    row,
    audit,
    send,
    upload,
    destination,
    setShared: () => {
      shared = true;
    },
  };
}

test('uploads verified images and records metadata-only audit through the protected route', async (context) => {
  const f = await fixture(context);
  assert.equal((await f.upload(png, false)).status, 401);
  assert.equal((await f.upload(png, true, false)).status, 403);
  f.state.role = 'AGENT';
  assert.equal((await f.upload()).status, 403);
  assert.equal(f.state.uploads, 0);
  f.state.role = 'OWNER';
  const response = await f.upload();
  assert.equal(response.status, 201);
  const asset = await response.json();
  assert.equal(asset.width, 24);
  assert.equal(asset.height, 16);
  assert.equal(asset.imagekitFileId, undefined);
  assert.deepEqual(f.audit, [
    { actorAdminId: actor, entityId: id, entityType: 'MEDIA_ASSET', action: 'CREATE' },
  ]);
});

test('rejects mismatched signatures, SVG, truncated input, oversized files and excessive dimensions', async (context) => {
  const f = await fixture(context);
  for (const invalid of [
    Buffer.from('not a PNG'),
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
  ]) {
    assert.equal((await f.upload(Promise.resolve(invalid))).status, 415);
  }
  assert.equal((await f.upload(png.then((value) => value.subarray(0, 24)))).status, 400);
  assert.equal(
    (await f.upload(Promise.resolve(Buffer.alloc(mediaConfig.maxFileBytes + 1)))).status,
    413,
  );
  const wide = sharp({ create: { width: 8193, height: 1, channels: 3, background: '#fff' } })
    .png()
    .toBuffer();
  assert.equal((await f.upload(wide)).status, 400);
  assert.equal(f.state.uploads, 0);
});

test('distinguishes rejected and uncertain uploads and compensates failed database inserts', async (context) => {
  const f = await fixture(context);
  f.state.uploadError = new ImageKitFailure(400);
  assert.equal((await (await f.upload()).json()).error.code, 'MEDIA_UPLOAD_REJECTED');
  f.state.uploadError = new ImageKitFailure();
  assert.equal((await (await f.upload()).json()).error.code, 'MEDIA_UPLOAD_UNCERTAIN');
  assert.equal(f.state.deletes, 0);
  f.state.uploadError = undefined;
  f.state.databaseFailure = true;
  assert.equal((await (await f.upload()).json()).error.code, 'MEDIA_SAVE_FAILED');
  assert.equal(f.state.deletes, 1);
  f.state.compensationFailure = true;
  assert.equal((await (await f.upload()).json()).error.code, 'MEDIA_UPLOAD_UNCERTAIN');
  f.state.committed = true;
  assert.equal((await (await f.upload()).json()).error.code, 'MEDIA_UPLOAD_UNCERTAIN');
  assert.equal(f.state.deletes, 2);
});

test('lists, paginates, validates filters and protects used images from deletion', async (context) => {
  const f = await fixture(context);
  const found = await (await f.send('/media?usage=used&search=test&pageSize=1')).json();
  assert.equal(found.items[0].used, true);
  assert.equal(found.pageSize, 1);
  assert.equal((await (await f.send('/media?page=2&pageSize=1')).json()).items.length, 0);
  assert.equal((await f.send('/media?usage=everything')).status, 400);
  const changed = await (
    await f.send('/media/' + id, 'PATCH', { defaultAltText: '  Mountain  ' })
  ).json();
  assert.equal(changed.defaultAltText, 'Mountain');
  assert.equal((await f.send('/media/' + id, 'DELETE')).status, 409);
  assert.equal(f.state.deletes, 0);
  assert.deepEqual(f.audit, [
    { actorAdminId: actor, entityId: id, entityType: 'MEDIA_ASSET', action: 'UPDATE' },
  ]);
});

test('only an owner can delete unused images and pending provider failures can be retried', async context => {
  const f = await fixture(context);
  f.row._count.agencySettings = 0;
  f.state.role = 'AGENT';
  assert.equal((await f.send('/media/' + id, 'DELETE')).status, 403);
  f.state.role = 'OWNER';
  assert.equal((await f.send('/media/' + id, 'DELETE', undefined, true, false)).status, 403);
  f.state.compensationFailure = true;
  assert.equal((await f.send('/media/' + id, 'DELETE')).status, 502);
  assert.ok(f.row.deletionPendingAt);
  assert.equal(f.state.removed, false);
  f.state.compensationFailure = false;
  assert.equal((await f.send('/media/' + id, 'DELETE')).status, 204);
  assert.equal(f.state.removed, true);
  assert.equal((await f.send('/media/' + id, 'DELETE')).status, 204);
  assert.equal(f.state.deletes, 2);
  assert.deepEqual(f.audit.map(entry => (entry as { action: string }).action), ['STATUS_CHANGE', 'DELETE']);
});

test('reports missing provider configuration without blocking library reads', async (context) => {
  const f = await fixture(context, false);
  assert.equal((await f.upload()).status, 503);
  assert.equal((await f.send('/media')).status, 200);
  assert.equal(createImageKitProvider(loadMediaConfig({})), undefined);
  assert.throws(() => loadMediaConfig({ IMAGEKIT_FOLDER: '/tuktuk/production' }));
});

test('external images use public HTTPS links and delete without contacting ImageKit', async context => {
  const f = await fixture(context, false);
  const input = { url: 'https://images.unsplash.com/photo-example?auto=format', mimeType: 'image/jpeg',
    defaultAltText: 'Travel landscape', width: 1200, height: 800 };
  assert.equal((await f.send('/media/external', 'POST', { ...input, url: 'https://localhost/image.jpg' })).status, 400);
  assert.equal((await f.send('/media/external', 'POST', { ...input, url: 'http://example.com/image.jpg' })).status, 400);
  const response = await f.send('/media/external', 'POST', input);
  assert.equal(response.status, 201);
  assert.equal((await response.json()).source, 'EXTERNAL');
  f.row._count.agencySettings = 0;
  assert.equal((await f.send('/media/' + id, 'DELETE')).status, 204);
  assert.equal(f.state.deletes, 0);
});

test('holds two server upload slots and rejects a third until a slot is free', async (context) => {
  const f = await fixture(context);
  let release!: () => void;
  f.state.blockUpload = new Promise<void>((resolve) => {
    release = resolve;
  });
  const first = f.upload();
  const second = f.upload();
  try {
    const deadline = Date.now() + 5000;
    while (f.state.uploads < 2 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal(f.state.uploads, 2);
    const response = await f.upload();
    assert.equal(response.status, 429);
    assert.equal(response.headers.get('retry-after'), '2');
  } finally {
    release();
    await Promise.all([first, second]);
  }
});

test('attaches a gallery to an archived destination, rejects duplicates and stale edits, and detaches safely', async (context) => {
  const f = await fixture(context);
  const route = '/destinations/' + f.destination.id;
  const image = { mediaAssetId: id, altTextOverride: '  A mountain  ' };
  assert.equal(
    (await f.send(route, 'PATCH', { gallery: { expected: null, items: [image, image] } })).status,
    400,
  );
  const attached = await (
    await f.send(route, 'PATCH', { gallery: { expected: null, items: [image] } })
  ).json();
  assert.equal(attached.status, 'ARCHIVED');
  assert.equal(attached.slug, f.destination.slug);
  const gallery = await (await f.send(route + '/gallery')).json();
  assert.equal(gallery.id, attached.galleryId);
  assert.equal(gallery.items[0].position, 0);
  assert.equal(gallery.items[0].altTextOverride, 'A mountain');
  assert.equal(
    (await f.send(route, 'PATCH', { gallery: { expected: null, items: [] } })).status,
    409,
  );
  const detached = await (
    await f.send(route, 'PATCH', {
      gallery: { expected: { id: gallery.id, updatedAt: gallery.updatedAt }, items: [] },
    })
  ).json();
  assert.equal(detached.galleryId, null);
  assert.equal(f.state.deletes, 0);
  assert.equal(f.audit.length, 4);
});

test('orders gallery membership atomically and forks edits to a shared gallery', async (context) => {
  const f = await fixture(context);
  const route = '/destinations/' + f.destination.id;
  const image = { mediaAssetId: id, altTextOverride: null };
  const second = { mediaAssetId: anotherId, altTextOverride: 'Cover' };
  await f.send(route, 'PATCH', { gallery: { expected: null, items: [image, second] } });
  const read = async () => (await f.send(route + '/gallery')).json();
  const first = await read();
  const updated = await f.send(route, 'PATCH', {
    gallery: {
      expected: { id: first.id, updatedAt: first.updatedAt },
      items: [second, image],
    },
  });
  assert.equal(updated.status, 200);
  const reordered = await read();
  assert.equal(reordered.id, first.id);
  assert.deepEqual(
    reordered.items.map((item: { mediaAssetId: string; position: number }) => [
      item.mediaAssetId,
      item.position,
    ]),
    [
      [anotherId, 0],
      [id, 1],
    ],
  );
  assert.equal(f.state.replacedMemberships, 1);
  f.setShared();
  await f.send(route, 'PATCH', {
    gallery: {
      expected: { id: reordered.id, updatedAt: reordered.updatedAt },
      items: [image],
    },
  });
  assert.notEqual(f.destination.galleryId, first.id);
  assert.equal(f.state.replacedMemberships, 1);
});

test('provider never retries an upload but retries a transient metadata read and accepts a missing file on compensation', async () => {
  const methods: string[] = [];
  const request = async (_url: unknown, init?: RequestInit) => {
    const method = init?.method ?? '';
    methods.push(method);
    if (method === 'POST') throw new Error('connection lost');
    if (method === 'DELETE') return new Response(null, { status: 404 });
    if (methods.filter((value) => value === 'GET').length === 1)
      return new Response(null, { status: 503 });
    return Response.json({ fileId: 'test', filePath: '/test.png', width: 24, height: 16 });
  };
  const provider = createImageKitProvider(mediaConfig, request)!;
  await assert.rejects(provider.upload(await png, 'image/png', 'test.png'), ImageKitFailure);
  assert.equal((await provider.metadata('test')).fileId, 'test');
  await provider.remove('test');
  assert.deepEqual(methods, ['POST', 'GET', 'GET', 'DELETE']);
});
