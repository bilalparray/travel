import { z } from 'zod';
import {
  DESTINATION_SLUG_PATTERN,
  MEDIA_GALLERY_LIMIT,
  PACKAGE_COLLECTION_LIMIT,
  PACKAGE_PRICE_PATTERN,
  PACKAGE_SORT_FIELDS,
  PackageCategory,
  PricingType,
  PublicationStatus,
} from '@tuktuk/shared';

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((s) => !s.includes('\0'));
const requiredText = (max: number) => text(max).refine(Boolean, 'Enter text.');
const nullableText = (max: number) =>
  text(max)
    .nullable()
    .transform((s) => s || null)
    .optional();
const uuid = z.uuid().transform((id) => id.toLowerCase());
const distinct = <T>(items: T[]) => new Set(items).size === items.length;
const date = z.iso.datetime({ precision: 3 });
const positive = z
  .string()
  .regex(/^[1-9][0-9]*$/)
  .transform(Number);

export const packageListQuery = z.strictObject({
  page: positive.pipe(z.int().max(10_000_000)).default(1),
  pageSize: positive.pipe(z.int().max(100)).default(20),
  search: text(180).optional(),
  status: z.enum(PublicationStatus).optional(),
  destinationId: uuid.optional(),
  sortBy: z.enum(PACKAGE_SORT_FIELDS).default('name'),
  sortDirection: z.enum(['asc', 'desc']).default('asc'),
});
export const packageId = uuid;
const gallery = z.strictObject({
  expected: z.strictObject({ id: uuid, updatedAt: date }).nullable(),
  items: z
    .array(
      z.strictObject({
        mediaAssetId: uuid,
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
const itinerary = z
  .array(
    z.strictObject({
      id: uuid.optional(),
      title: requiredText(180),
      description: requiredText(4000),
      destinationId: uuid.nullable(),
    }),
  )
  .max(PACKAGE_COLLECTION_LIMIT)
  .refine(
    (days) => distinct(days.flatMap(({ id }) => (id ? [id] : []))),
    'Each itinerary ID can appear once.',
  );

const createFields = z.strictObject({
  name: requiredText(180),
  slug: z.string().trim().toLowerCase().max(160).regex(DESTINATION_SLUG_PATTERN).optional(),
  category: z.enum(PackageCategory),
  pricingType: z.enum(PricingType),
  durationNights: z.int().min(0).max(32767),
  minTravellers: z.int().min(1).max(32767).nullable().optional(),
  maxTravellers: z.int().min(1).max(32767).nullable().optional(),
  startingPrice: z.string().regex(PACKAGE_PRICE_PATTERN).nullable().optional(),
  discountedPrice: z.string().regex(PACKAGE_PRICE_PATTERN).nullable().optional(),
  currencyCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/)
    .nullable()
    .optional(),
  summary: nullableText(8000),
  description: nullableText(8000),
  accommodationDetails: nullableText(8000),
  transportationDetails: nullableText(8000),
  mealDetails: nullableText(8000),
  importantInformation: nullableText(8000),
  cancellationPolicy: nullableText(8000),
  youtubeUrl: nullableText(2048).refine((value) => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return (
        url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        !url.port &&
        ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(url.hostname)
      );
    } catch {
      return false;
    }
  }, 'Enter a valid HTTPS YouTube URL.'),
  seoTitle: nullableText(70),
  seoDescription: nullableText(180),
  isFeatured: z.boolean().optional(),
  destinationIds: z
    .array(uuid)
    .max(PACKAGE_COLLECTION_LIMIT)
    .refine(distinct, 'Select each destination only once.')
    .optional(),
  itinerary: itinerary.optional(),
  inclusions: z.array(requiredText(500)).max(PACKAGE_COLLECTION_LIMIT).optional(),
  exclusions: z.array(requiredText(500)).max(PACKAGE_COLLECTION_LIMIT).optional(),
  gallery: gallery.optional(),
});
export const createPackageBody = createFields;
export const updatePackageBody = createFields
  .partial()
  .extend({ expectedUpdatedAt: date })
  .refine(
    (value) => Object.keys(value).some((key) => key !== 'expectedUpdatedAt'),
    'Provide a field to update.',
  );
export const packageStatusBody = z.strictObject({ status: z.enum(PublicationStatus) });
