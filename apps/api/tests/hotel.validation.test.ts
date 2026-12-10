import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import {
  createHotelBody,
  createRoomBody,
  hotelListQuery,
  updateRoomBody,
} from '../src/modules/hotels/hotel.validation.js';

const hotel = { name: '  River Hotel  ', destinationId: randomUUID(), category: 'HOTEL' };
const room = { name: 'Suite', maxGuests: 4 };

test('hotel validation enforces local wall times, classification and unique supported associations', () => {
  assert.equal(createHotelBody.parse({ ...hotel, checkInTime: '23:50:00' }).name, 'River Hotel');
  for (const value of ['24:00', '09:61', '12:00Z', '09:03:73']) {
    assert.equal(createHotelBody.safeParse({ ...hotel, checkInTime: value }).success, false);
  }
  const id = randomUUID();
  for (const fields of [
    { amenityIds: [id, id.toUpperCase()] },
    { mealPlans: ['BREAKFAST', 'BREAKFAST'] },
    { starRating: 6 },
    { category: 'HUT' },
    { latitude: 34 },
    { googleMapsUrl: 'javascript:alert(1)' },
  ]) {
    assert.equal(createHotelBody.safeParse({ ...hotel, ...fields }).success, false);
  }
  assert.equal(hotelListQuery.safeParse({ sortBy: 'address', pageSize: '101' }).success, false);
});

test('room validation accepts exact prices and rejects invalid capacity and unsupported amenities', () => {
  const result = createRoomBody.parse({
    ...room,
    nightlyPrice: '999999999999.99',
    currencyCode: 'inr',
  });
  assert.equal(result.nightlyPrice, '999999999999.99');
  assert.equal(result.currencyCode, 'INR');
  for (const fields of [
    { nightlyPrice: 1.1 },
    { nightlyPrice: '-0.01' },
    { nightlyPrice: '1.001' },
    { maxGuests: 0 },
    { maxGuests: 2.5 },
    { maxAdults: 12 },
    { amenityIds: [] },
    { hotelId: randomUUID() },
  ]) {
    assert.equal(createRoomBody.safeParse({ ...room, ...fields }).success, false);
  }
  assert.equal(
    updateRoomBody.safeParse({ expectedUpdatedAt: new Date().toISOString() }).success,
    false,
  );
});
