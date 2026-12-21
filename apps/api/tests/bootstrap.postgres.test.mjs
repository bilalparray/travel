import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { verify } from 'argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { bootstrapAgency } from '../dist/database/bootstrap.js';

const url = new URL(process.env.BOOTSTRAP_TEST_DATABASE_URL);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
assert.match(url.pathname, /^\/tuktuk_test_[a-z0-9_]+$/);
assert.equal(url.search, '');
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.href }) });
const values = {
  agencyName: 'Release Test Agency', fullName: 'Release Test Travel Agency',
  ownerEmail: 'owner@example.test', ownerName: 'Release Test Owner',
  ownerPassword: 'synthetic-release-test-only-password',
};
before(async () => assert.equal(await db.adminAccount.count(), 0));
after(async () => db.$disconnect());

test('bootstrap creates the agency and first owner once and never overwrites another client or password', async () => {
  assert.equal(await bootstrapAgency(db, values), true);
  const owner = await db.adminAccount.findUniqueOrThrow({ where: { email: values.ownerEmail } });
  assert.equal(owner.role, 'OWNER');
  assert.ok(await verify(owner.passwordHash, values.ownerPassword));
  assert.equal(await db.agencySettings.count(), 1);
  assert.equal(await db.amenity.count(), 4);
  assert.equal(await db.vehicleCategoryRecord.count(), 7);
  assert.equal(await db.homepageSettings.count(), 1);
  assert.equal(await db.destination.count(), 0);
  assert.equal(await db.booking.count(), 0);
  assert.equal(await bootstrapAgency(db, { ...values, ownerPassword: 'different-synthetic-password' }), false);
  assert.equal((await db.adminAccount.findUniqueOrThrow({ where: { id: owner.id } })).passwordHash, owner.passwordHash);
  await assert.rejects(bootstrapAgency(db, { ...values, agencyName: 'Different client' }));
  await assert.rejects(bootstrapAgency(db, { ...values, ownerEmail: 'other@example.test' }));
  assert.equal(await db.adminAccount.count(), 1);
  assert.equal(await db.auditLog.count({ where: { entityId: owner.id, action: 'CREATE' } }), 1);
});
