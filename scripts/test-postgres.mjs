import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import pg from 'pg';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = new URL(process.env.TEST_POSTGRES_ADMIN_URL ?? '');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(source.hostname), 'Use a disposable local PostgreSQL server.');
assert.equal(source.pathname, '/postgres');
assert.equal(source.search, '');
const runId = randomUUID().replaceAll('-', '').slice(0, 12);
const suites = [
  ['constraints', 'TUKTUK_MIGRATION_TEST_URL', 'migration-constraints.test.mjs', false],
  ['bootstrap', 'BOOTSTRAP_TEST_DATABASE_URL', 'bootstrap.postgres.test.mjs', true],
  ['package', 'PACKAGE_TEST_DATABASE_URL', 'package.postgres.test.mjs', true],
  ['hotel', 'HOTEL_TEST_DATABASE_URL', 'hotel.postgres.test.mjs', true],
  ['car', 'CAR_TEST_DATABASE_URL', 'car.postgres.test.mjs', true],
  ['public', 'PUBLIC_TEST_DATABASE_URL', 'public.postgres.test.mjs', true],
  ['booking', 'BOOKING_TEST_DATABASE_URL', 'booking.postgres.test.mjs', true],
  ['homepage', 'HOMEPAGE_TEST_DATABASE_URL', 'homepage.postgres.test.mjs', true],
];
const client = new pg.Client({ connectionString: source.href });
const created = [];
function run(args, cwd, env) {
  const result = spawnSync(process.execPath, args, { cwd, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Release test command failed with exit code ' + result.status);
}
await client.connect();
try {
  for (const [suite, key, file, migrate] of suites) {
    const name = 'tuktuk_test_release_' + runId + '_' + suite;
    assert.match(name, /^tuktuk_test_release_[a-f0-9]{12}_[a-z]+$/);
    await client.query(`CREATE DATABASE "${name}"`);
    created.push(name);
    const target = new URL(source);
    target.pathname = '/' + name;
    const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: target.href, DIRECT_URL: target.href, [key]: target.href };
    if (migrate) run([join(root, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'], join(root, 'apps/api'), env);
    run(['--test', join(root, 'apps/api/tests', file)], root, env);
  }
} finally {
  // Only remove databases successfully created by this invocation on the explicitly local server.
  try {
    for (const name of created) await client.query(`DROP DATABASE "${name}" WITH (FORCE)`);
  } finally {
    await client.end();
  }
}
