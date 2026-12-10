import { z } from 'zod';
import {
  DESTINATION_SLUG_PATTERN,
  DESTINATION_SORT_FIELDS,
  MEDIA_GALLERY_LIMIT,
  PublicationStatus,
} from '@tuktuk/shared';

const text = z
  .string()
  .trim()
  .refine((value) => !value.includes('\0'), 'Text contains an invalid character.');
const optionalText = (length: number) =>
  z
    .string()
    .trim()
    .max(length)
    .pipe(text)
    .nullable()
    .optional()
    .transform((value) => (value === '' ? null : value));

export const destinationId = z.uuid();
const gallery = z.strictObject({
  expected: z
    .strictObject({ id: z.uuid(), updatedAt: z.iso.datetime({ precision: 3 }) })
    .nullable(),
  items: z
    .array(
      z.strictObject({
        mediaAssetId: z.uuid(),
        altTextOverride: z
          .string()
          .trim()
          .max(500)
          .pipe(text)
          .nullable()
          .transform((value) => value || null),
      }),
    )
    .max(MEDIA_GALLERY_LIMIT)
    .refine(
      (items) =>
        new Set(items.map(({ mediaAssetId }) => mediaAssetId.toLowerCase())).size === items.length,
      'A gallery can include each image only once.',
    ),
});
export const createBody = z.strictObject({
  name: z.string().trim().min(1).max(180).pipe(text),
  slug: z.string().trim().toLowerCase().max(160).regex(DESTINATION_SLUG_PATTERN).optional(),
  countryCode: z
    .string()
    .trim()
    .regex(/^[a-zA-Z]{2}$/)
    .transform((value) => value.toUpperCase()),
  region: optionalText(120),
  description: optionalText(8000),
  gallery: gallery.optional(),
});
export const updateBody = createBody
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    'Supply at least one editable field.',
  );
export const statusBody = z.strictObject({ status: z.enum(PublicationStatus) });

const positiveInteger = z
  .string()
  .regex(/^[1-9][0-9]*$/)
  .transform(Number);
export const listQuery = z.strictObject({
  page: positiveInteger.pipe(z.int().max(10_000_000)).default(1),
  pageSize: positiveInteger.pipe(z.int().max(100)).default(20),
  search: z.string().trim().max(180).pipe(text).optional(),
  status: z.enum(PublicationStatus).optional(),
  sortBy: z.enum(DESTINATION_SORT_FIELDS).default('name'),
  sortDirection: z.enum(['asc', 'desc']).default('asc'),
});
