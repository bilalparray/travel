import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as shared from '@tuktuk/shared';
import * as prisma from '../src/generated/prisma/enums.js';
import { inquiryInput } from '../src/modules/agency/agency.validation.js';
import {
  bookingTrackingSchema,
  bookingStatusChangeSchema,
  confirmedBookingDetailsSchema,
  publicBookingContactSchema,
} from '../src/modules/bookings/booking.validation.js';

const enumNames = [
  'BookingType',
  'BookingStatus',
  'BookingSource',
  'PublicationStatus',
  'PackageCategory',
  'PricingType',
  'VehicleCategory',
  'HotelCategory',
  'HotelMealPlan',
  'CarPricingType',
  'CarTransmission',
  'CarTripType',
  'InquiryStatus',
] as const;

test('inquiries, bookings and tracking normalize national and international mobile numbers consistently', () => {
  for (const [input, expected] of [['98765 43210', '+919876543210'], ['919876543210', '+919876543210'], ['+1 (202) 555-0102', '+12025550102']]) {
    const contact = { name: 'Guest', phone: input };
    assert.equal(inquiryInput.parse({ ...contact, message: 'Example inquiry' }).phone, expected);
    assert.equal(publicBookingContactSchema.parse(contact).phone, expected);
    assert.equal(bookingTrackingSchema.parse({ reference: 'TT-EXAMPLE', phone: input }).phone, expected);
  }
  for (const phone of ['123', '98765abc10', '98765432101']) {
    assert.equal(publicBookingContactSchema.safeParse({ name: 'Guest', phone }).success, false);
  }
});

test('shared enum exports match the generated Prisma enums', () => {
  for (const name of enumNames) {
    assert.deepEqual(shared[name], prisma[name], name);
  }
});

test('SQL booking transition edges match the shared definition', () => {
  const sql = readFileSync(
    new URL('../prisma/migrations/20261209000000_initial_database/migration.sql', import.meta.url),
    'utf8',
  );
  const rules = sql.match(/BEGIN BOOKING TRANSITIONS([\s\S]*?)END BOOKING TRANSITIONS/)?.[1];
  assert.ok(rules, 'migration transition rules');
  const edges = Array.from(
    rules.matchAll(/\('([A-Z_]+)', '([A-Z_]+)'\)/g),
    ([, from, to]) => `${from}:${to}`,
  );
  const expected = Object.entries(shared.BOOKING_STATUS_TRANSITIONS).flatMap(([from, targets]) =>
    targets.map((to) => `${from}:${to}`),
  );
  assert.deepEqual(edges.sort(), expected.sort());
});

test('booking input validation normalizes contacts and requires rejection or cancellation reasons', () => {
  assert.deepEqual(
    publicBookingContactSchema.parse({
      name: ' Guest ',
      phone: '+91 98765-43210',
      email: ' Guest@Example.com ',
    }),
    { name: 'Guest', phone: '+919876543210', email: 'guest@example.com' },
  );
  assert.equal(
    publicBookingContactSchema.safeParse({ name: 'Guest', email: 'guest@example.com' }).success,
    false,
  );
  assert.equal(
    bookingStatusChangeSchema.safeParse({ toStatus: 'CANCELLED', reason: '  ' }).success,
    false,
  );
  assert.equal(
    bookingStatusChangeSchema.safeParse({ toStatus: 'REJECTED', reason: 'Unavailable' }).success,
    true,
  );
});

test('confirmation validation enforces versions and trip schedules', () => {
  const oneWay = {
    version: 1,
    type: 'CAR',
    carId: '00000000-0000-4000-8000-000000000001',
    tripType: 'ONE_WAY',
    pickupAt: '2030-01-01T09:00:00Z',
    travelTimezone: 'Asia/Kolkata',
    pickupLocation: 'Station',
    dropoffLocation: 'Hotel',
    passengerCount: 2,
  };
  assert.equal(confirmedBookingDetailsSchema.safeParse(oneWay).success, true);
  assert.equal(confirmedBookingDetailsSchema.safeParse({ ...oneWay, version: 2 }).success, false);
  assert.equal(
    confirmedBookingDetailsSchema.safeParse({ ...oneWay, tripType: 'ROUND_TRIP' }).success,
    false,
  );
  assert.equal(
    confirmedBookingDetailsSchema.safeParse({
      ...oneWay,
      tripType: 'ROUND_TRIP',
      returnAt: '2030-01-01T10:00:00Z',
    }).success,
    true,
  );
});
