import {
  BookingStatus,
  CarTripType,
  type ConfirmedBookingDetailsV1,
  type PublicBookingContact,
} from '@tuktuk/shared';
import { z } from 'zod';

const optionalEmail = z.preprocess(
  (value) => (typeof value === 'string' && !value.trim() ? undefined : value),
  z.string().trim().toLowerCase().pipe(z.email().max(254)).optional(),
);

export const publicBookingContactSchema = z.strictObject({
  name: z.string().trim().min(1).max(180),
  phone: z
    .string()
    .transform((value) => value.replace(/[\s().-]/g, ''))
    .pipe(
      z.string().regex(/^\+[1-9][0-9]{7,14}$/, 'Use an international number with a country code.'),
    ),
  email: optionalEmail,
}) satisfies z.ZodType<PublicBookingContact>;

export const bookingStatusChangeSchema = z
  .strictObject({
    toStatus: z.enum(BookingStatus),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .refine(
    ({ toStatus, reason }) =>
      (toStatus !== BookingStatus.REJECTED && toStatus !== BookingStatus.CANCELLED) ||
      Boolean(reason),
    { path: ['reason'], message: 'A reason is required when rejecting or cancelling a booking.' },
  );

const positiveCount = z.int().min(1).max(32767);
const childCount = z.int().min(0).max(32767);
const utcTimestamp = z.iso.datetime().regex(/T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?Z$/);
const ianaTimezone = z
  .string()
  .max(64)
  .refine((value) => {
    if (!/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(value)) return false;
    try {
      new Intl.DateTimeFormat('en', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, 'Use a valid IANA timezone.');

export const confirmedBookingDetailsSchema = z
  .discriminatedUnion('type', [
    z.strictObject({
      version: z.literal(1),
      type: z.literal('PACKAGE'),
      packageId: z.uuid(),
      departureDate: z.iso.date(),
      adultCount: positiveCount,
      childCount,
    }),
    z.strictObject({
      version: z.literal(1),
      type: z.literal('HOTEL'),
      hotelId: z.uuid(),
      roomCategoryId: z.uuid().optional(),
      roomCategoryName: z.string().trim().min(1).max(180).optional(),
      checkInDate: z.iso.date(),
      checkOutDate: z.iso.date(),
      roomCount: positiveCount,
      adultCount: positiveCount,
      childCount,
    }),
    z.strictObject({
      version: z.literal(1),
      type: z.literal('CAR'),
      carId: z.uuid(),
      tripType: z.enum(CarTripType),
      pickupAt: utcTimestamp,
      returnAt: utcTimestamp.nullish(),
      travelTimezone: ianaTimezone,
      pickupLocation: z.string().trim().min(1),
      dropoffLocation: z.string().trim().min(1),
      passengerCount: positiveCount,
    }),
  ])
  .superRefine((details, context) => {
    if (details.type === 'HOTEL' && details.checkOutDate <= details.checkInDate) {
      context.addIssue({
        code: 'custom',
        path: ['checkOutDate'],
        message: 'Checkout must follow check-in.',
      });
    }
    if (details.type !== 'CAR') return;
    const { tripType, returnAt, pickupAt } = details;
    if (
      (tripType === CarTripType.ONE_WAY && returnAt != null) ||
      ((tripType === CarTripType.ROUND_TRIP || tripType === CarTripType.MULTI_DAY) &&
        returnAt == null) ||
      (returnAt != null && Date.parse(returnAt) <= Date.parse(pickupAt))
    ) {
      context.addIssue({
        code: 'custom',
        path: ['returnAt'],
        message: 'Return time does not match the trip type or pickup time.',
      });
    }
  }) satisfies z.ZodType<ConfirmedBookingDetailsV1>;
