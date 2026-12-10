import { z } from 'zod';
import {
  DESTINATION_SLUG_PATTERN,
  HOTEL_SORT_FIELDS,
  LOCAL_TIME_PATTERN,
  MEDIA_GALLERY_LIMIT,
  CATALOGUE_PRICE_PATTERN,
  HotelCategory,
  HotelMealPlan,
  PublicationStatus,
} from '@tuktuk/shared';

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((value) => !value.includes('\0'));
const optionalText = (max: number) =>
  text(max)
    .nullable()
    .transform((value) => value || null)
    .optional();
const distinct = <T>(values: T[]) => new Set(values).size === values.length;
const time = z.string().regex(LOCAL_TIME_PATTERN).nullable().optional();
const timestamp = z.iso.datetime({ precision: 3 });
export const hotelId = z.uuid().transform((id) => id.toLowerCase());
const positive = z
  .string()
  .regex(/^[1-9][0-9]*$/)
  .transform(Number);

const gallery = z.strictObject({
  expected: z.strictObject({ id: hotelId, updatedAt: timestamp }).nullable(),
  items: z
    .array(
      z.strictObject({
        mediaAssetId: hotelId,
        altTextOverride: text(500)
          .nullable()
          .transform((s) => s || null),
      }),
    )
    .max(MEDIA_GALLERY_LIMIT)
    .refine(
      (items) => distinct(items.map((item) => item.mediaAssetId)),
      'Each image can appear once.',
    ),
});
const link = optionalText(2048).refine((value) => {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}, 'Enter an HTTPS URL.');
const sharedFields = {
  name: text(180).refine(Boolean, 'Enter a name.'),
  slug: z.string().trim().toLowerCase().max(160).regex(DESTINATION_SLUG_PATTERN).optional(),
  description: optionalText(8000),
  gallery: gallery.optional(),
};

export const createHotelBody = z.strictObject({
  ...sharedFields,
  destinationId: hotelId,
  category: z.enum(HotelCategory),
  address: optionalText(8000),
  starRating: z.int().min(1).max(5).nullable().optional(),
  checkInTime: time,
  checkOutTime: time,
  googleMapsUrl: link,
  youtubeUrl: link,
  cancellationPolicy: optionalText(8000),
  seoTitle: optionalText(70),
  seoDescription: optionalText(180),
  mealPlans: z
    .array(z.enum(HotelMealPlan))
    .max(Object.keys(HotelMealPlan).length)
    .refine(distinct, 'Select each meal plan once.')
    .optional(),
  isFeatured: z.boolean().optional(),
  amenityIds: z.array(hotelId).max(100).refine(distinct, 'Select each amenity once.').optional(),
});

export const createRoomBody = z.strictObject({
  ...sharedFields,
  maxGuests: z.int().min(1).max(32767),
  nightlyPrice: z.string().regex(CATALOGUE_PRICE_PATTERN).nullable().optional(),
  currencyCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/)
    .nullable()
    .optional(),
});
const hasChange = (value: object) => Object.keys(value).some((key) => key !== 'expectedUpdatedAt');
export const updateHotelBody = createHotelBody
  .partial()
  .extend({ expectedUpdatedAt: timestamp })
  .refine(hasChange, 'Provide a field to update.');
export const updateRoomBody = createRoomBody
  .partial()
  .extend({ expectedUpdatedAt: timestamp })
  .refine(hasChange, 'Provide a field to update.');
export const hotelStatusBody = z.strictObject({ status: z.enum(PublicationStatus) });
const paging = {
  page: positive.pipe(z.int().max(10_000_000)).default(1),
  pageSize: positive.pipe(z.int().max(100)).default(20),
};
export const roomQuery = z.strictObject(paging);
export const amenityQuery = z.strictObject({ search: text(120).optional() });
export const hotelListQuery = z.strictObject({
  ...paging,
  search: text(180).optional(),
  status: z.enum(PublicationStatus).optional(),
  destinationId: hotelId.optional(),
  category: z.enum(HotelCategory).optional(),
  sortBy: z.enum(HOTEL_SORT_FIELDS).default('name'),
  sortDirection: z.enum(['asc', 'desc']).default('asc'),
});
