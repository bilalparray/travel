import {
  BookingStatus,
  BookingSource,
  BookingType,
  CATALOGUE_PRICE_PATTERN,
  normalizeCustomerPhone,
  type BookingRequestDetails,
  type PublicBookingDetails,
  CarTripType,
  type ConfirmedBookingDetailsV1,
  type PublicBookingContact,
} from '@tuktuk/shared';
import { z } from 'zod';

export const optionalEmail = z.preprocess(
  (value) => (typeof value === 'string' && !value.trim() ? undefined : value),
  z.string().trim().toLowerCase().pipe(z.email().max(254)).optional(),
);

export const phone = z
    .string().max(64)
    .transform((value) => value.replace(/[\s().-]/g, ''))
    .pipe(
      z.string().regex(/^\+[1-9][0-9]{7,14}$/, 'Use an international number with a country code.'),
    );
export const contactName = z.string().trim().min(1).max(180);
export const customerPhone = z.string().max(64).transform(normalizeCustomerPhone)
  .pipe(z.string({ error: 'Enter a valid mobile number.' }));
export const bookingTrackingSchema = z.strictObject({
  reference: z.string().trim().max(24).toUpperCase().regex(/^[A-Z0-9-]{8,24}$/),
  phone: customerPhone,
});
export const publicBookingContactSchema = z.strictObject({
  name: contactName,
  phone: customerPhone,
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

const packageFields = {
      type: z.literal('PACKAGE'),
      packageId: z.uuid(),
      departureDate: z.iso.date(),
      adultCount: positiveCount,
      childCount,
};
const hotelFields = {
      type: z.literal('HOTEL'),
      hotelId: z.uuid(),
      roomCategoryId: z.uuid().optional(),
      checkInDate: z.iso.date(),
      checkOutDate: z.iso.date(),
      roomCount: positiveCount,
      adultCount: positiveCount,
      childCount,
};
const carFields = {
      type: z.literal('CAR'),
      carId: z.uuid(),
      tripType: z.enum(CarTripType),
      pickupAt: utcTimestamp,
      returnAt: utcTimestamp.nullish(),
      travelTimezone: ianaTimezone,
      pickupLocation: z.string().trim().min(1).max(300),
      dropoffLocation: z.string().trim().min(1).max(300),
      passengerCount: positiveCount,
};
function validateDates(details: BookingRequestDetails | PublicBookingDetails, context: z.RefinementCtx) {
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
}

export const bookingRequestDetailsSchema = z.discriminatedUnion('type', [
  z.strictObject(packageFields), z.strictObject(hotelFields), z.strictObject(carFields),
]).superRefine(validateDates);

export const confirmedBookingDetailsSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...packageFields, version: z.literal(1) }),
  z.strictObject({ ...hotelFields, version: z.literal(1),
    roomCategoryName: z.string().trim().min(1).max(180).optional() }),
  z.strictObject({ ...carFields, version: z.literal(1) }),
]).superRefine(validateDates) satisfies z.ZodType<ConfirmedBookingDetailsV1>;

const requestFields = {
  requestNotes: z.string().trim().max(2000).optional(),
};
const slug = z.string().max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const publicBookingSchema = z.strictObject({
  ...requestFields, contact: publicBookingContactSchema,
  details: z.discriminatedUnion('type', [
    z.strictObject(packageFields).omit({ packageId: true }).extend({ slug }),
    z.strictObject(hotelFields).omit({ hotelId: true, roomCategoryId: true }).extend({ slug, roomSlug: slug.optional() }),
    z.strictObject(carFields).omit({ carId: true }).extend({ slug }),
  ]).superRefine(validateDates),
});
export const adminBookingSchema = z.strictObject({
  ...requestFields,
  details: bookingRequestDetailsSchema,
  source: z.enum(BookingSource).exclude(['WEBSITE']),
  existingCustomerId: z.uuid().optional(),
  contact: z.strictObject({ name: contactName, phone: phone.optional(), email: optionalEmail })
    .refine((contact) => Boolean(contact.phone || contact.email), 'Provide a phone number or email.'),
});

export const bookingUpdateSchema = z.strictObject({
  updatedAt: utcTimestamp, internalAdminNotes: z.string().trim().max(4000).nullable(),
});
export const bookingTransitionSchema = bookingStatusChangeSchema.safeExtend({
  updatedAt: utcTimestamp,
  toStatus: z.enum(BookingStatus).exclude(['PENDING', 'CONFIRMED']),
});
export const bookingConfirmSchema = z.strictObject({
  updatedAt: utcTimestamp,
  agreed: z.strictObject({
    amount: z.string().regex(CATALOGUE_PRICE_PATTERN),
    currencyCode: z.string().regex(/^[A-Z]{3}$/),
  }),
  details: confirmedBookingDetailsSchema,
});
export const bookingFiltersSchema = z.strictObject({
  search: z.string().trim().max(180).optional(),
  type: z.enum(BookingType).optional(),
  status: z.enum(BookingStatus).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(['createdAt', 'reference', 'status']).default('createdAt'),
  direction: z.enum(['asc', 'desc']).default('desc'),
}).refine(({ from, to }) => !from || !to || from <= to, 'End date must follow start date.');
