import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carQuery, createCarBody, updateCarBody } from '../src/modules/cars/car.validation.js';

const vehicleCategoryId = '1b26348c-7e8a-4598-b63c-836a5400680e';
const vehicle = {
  name: '  Shuttle  ',
  vehicleCategoryId,
  manufacturer: 'Test',
  model: 'Tourer',
  seats: 5,
  luggageCapacity: 0,
  hasAc: true,
  transmission: 'AUTOMATIC',
  driverIncluded: true,
  pricingType: 'PER_DAY',
  startingPrice: '999999999999.99',
  currencyCode: 'inr',
};

test('vehicle input normalizes identifiers and currency while preserving exact decimal strings', () => {
  const result = createCarBody.parse(vehicle);
  assert.equal(result.name, 'Shuttle');
  assert.equal(result.currencyCode, 'INR');
  assert.equal(result.startingPrice, '999999999999.99');
  assert.equal(result.luggageCapacity, 0);
  assert.equal(carQuery.parse({ minSeats: '5', pageSize: '10' }).minSeats, 5);
});

test('vehicle input rejects fractional capacity, invalid money, unsupported fields and empty updates', () => {
  for (const fields of [
    { seats: 1.5 },
    { luggageCapacity: -1 },
    { startingPrice: '1000000000000' },
    { startingPrice: -1 },
    { registrationNumber: 'unsupported' },
  ]) {
    assert.equal(createCarBody.safeParse({ ...vehicle, ...fields }).success, false);
  }
  assert.equal(
    updateCarBody.safeParse({ expectedUpdatedAt: '2026-12-10T10:00:00.000Z' }).success,
    false,
  );
  assert.equal(carQuery.safeParse({ sortBy: 'startingPrice' }).success, false);
});
