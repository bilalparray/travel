import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../src/app.js';
import { loadEnvironment } from '../src/config/env.js';
import { loadMediaConfig } from '../src/modules/media/media.config.js';

test('health endpoint reports API liveness without a database', async (context) => {
  const server = createApp().listen(0, '127.0.0.1');
  context.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  );
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}/api/v1/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  const readiness = await fetch(`http://127.0.0.1:${port}/api/v1/ready`);
  assert.equal(readiness.status, 503);
  assert.deepEqual(await readiness.json(), { status: 'unavailable' });
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/v1/missing`)).status, 404);
});

test('production environment validation requires secure origins and database TLS and rejects blanket proxy trust', () => {
  const production = {
    NODE_ENV: 'production',
    WEBSITE_URL: 'https://travel.example.test',
    ADMIN_URL: 'https://admin.example.test',
    DATABASE_URL: 'postgresql://user:secret@db.example.test/agency?sslmode=require',
    TRUSTED_PROXIES: 'loopback,10.0.0.12/32',
  };
  assert.equal(loadEnvironment(production).HOST, '127.0.0.1');
  assert.deepEqual(loadEnvironment(production).TRUSTED_PROXIES, ['loopback', '10.0.0.12/32']);
  assert.throws(() => loadEnvironment({ ...production, WEBSITE_URL: 'http://travel.example.test' }));
  assert.throws(() => loadEnvironment({ ...production, DATABASE_URL: 'postgresql://db.example.test/agency' }));
  assert.throws(() => loadEnvironment({ ...production, TRUSTED_PROXIES: 'true' }));
  assert.throws(() => loadEnvironment({ ...production, TRUSTED_PROXIES: '0.0.0.0/0' }));
  assert.throws(() => loadMediaConfig({ NODE_ENV: 'production' }));
  assert.throws(() => loadMediaConfig({ NODE_ENV: 'production', IMAGEKIT_FOLDER: '/tuktuk/development' }));
  assert.equal(loadEnvironment({ NODE_ENV: 'development' }).TRUSTED_PROXIES.length, 0);
});
