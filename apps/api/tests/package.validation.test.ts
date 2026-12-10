import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import {
  createPackageBody,
  updatePackageBody,
  packageListQuery,
} from '../src/modules/packages/package.validation.js';

const base = {
  name: ' Valley tour ',
  category: 'ADVENTURE',
  pricingType: 'PER_GROUP',
  durationNights: 0,
};

test('package validation preserves decimal strings and applies catalogue normalization', () => {
  const result = createPackageBody.parse({
    ...base,
    startingPrice: '999999999999.99',
    currencyCode: 'inr',
    slug: ' Valley-Trip ',
  });
  assert.equal(result.name, 'Valley tour');
  assert.equal(result.startingPrice, '999999999999.99');
  assert.equal(result.currencyCode, 'INR');
  assert.equal(result.slug, 'valley-trip');
  for (const price of [-1, 0.1, '-1', '1.001', '1e3', '1000000000000.00']) {
    assert.equal(createPackageBody.safeParse({ ...base, startingPrice: price }).success, false);
  }
});

test('package validation rejects unsupported fields, invalid duration and repeated relationships', () => {
  const id = randomUUID();
  assert.equal(createPackageBody.safeParse({ ...base, durationNights: -1 }).success, false);
  assert.equal(createPackageBody.safeParse({ ...base, durationNights: 1.5 }).success, false);
  assert.equal(createPackageBody.safeParse({ ...base, status: 'PUBLISHED' }).success, false);
  assert.equal(
    createPackageBody.safeParse({ ...base, destinationIds: [id, id.toUpperCase()] }).success,
    false,
  );
  const day = { id, title: 'Valley', description: 'Walk', destinationId: null };
  assert.equal(createPackageBody.safeParse({ ...base, itinerary: [day, day] }).success, false);
  assert.equal(updatePackageBody.safeParse({ name: 'Name' }).success, false);
  assert.equal(
    updatePackageBody.safeParse({ expectedUpdatedAt: new Date().toISOString() }).success,
    false,
  );
  assert.equal(packageListQuery.safeParse({ sortBy: 'description' }).success, false);
  assert.equal(packageListQuery.safeParse({ pageSize: '101' }).success, false);
});
