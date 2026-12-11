import { z } from 'zod';
import {
  CAR_SORT_FIELDS,
  CATALOGUE_PRICE_PATTERN,
  CarPricingType,
  CarTransmission,
  DESTINATION_SLUG_PATTERN,
  PublicationStatus,
} from '@tuktuk/shared';
import { galleryChangeBody } from '../media/gallery.validation.js';

export const carId = z.uuid().transform((value) => value.toLowerCase());
const text = (limit: number) =>
  z
    .string()
    .trim()
    .max(limit)
    .refine((value) => !value.includes('\0'));
const optionalText = (limit: number) =>
  text(limit)
    .nullable()
    .transform((value) => value || null)
    .optional();
const timestamp = z.iso.datetime({ precision: 3 });
const positive = z
  .string()
  .regex(/^[1-9][0-9]*$/)
  .transform(Number);
export const carQuery = z.strictObject({
  page: positive.pipe(z.int().max(100000)).default(1),
  pageSize: positive.pipe(z.int().max(100)).default(20),
  minSeats: positive.pipe(z.int().max(32767)).optional(),
  search: text(180).optional(),
  vehicleCategoryId: carId.optional(),
  status: z.enum(PublicationStatus).optional(),
  sortBy: z.enum(CAR_SORT_FIELDS).default('updatedAt'),
  sortDirection: z.enum(['asc', 'desc']).default('desc'),
});
export const createCarBody = z.strictObject({
  name: text(180).refine(Boolean, 'Enter a name.'),
  slug: z.string().trim().toLowerCase().max(160).regex(DESTINATION_SLUG_PATTERN).optional(),
  vehicleCategoryId: carId,
  manufacturer: text(120).refine(Boolean, 'Enter a manufacturer.'),
  model: text(120).refine(Boolean, 'Enter a model.'),
  seats: z.int().min(1).max(32767),
  luggageCapacity: z.int().min(0).max(32767),
  hasAc: z.boolean(),
  transmission: z.enum(CarTransmission),
  driverIncluded: z.boolean(),
  pricingType: z.enum(CarPricingType).optional(),
  startingPrice: z.string().regex(CATALOGUE_PRICE_PATTERN).nullable().optional(),
  currencyCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/)
    .nullable()
    .optional(),
  description: optionalText(8000),
  includedCharges: optionalText(8000),
  excludedCharges: optionalText(8000),
  termsAndConditions: optionalText(8000),
  youtubeUrl: optionalText(2048).refine((value) => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password;
    } catch {
      return false;
    }
  }, 'Enter an HTTPS URL.'),
  seoTitle: optionalText(70),
  seoDescription: optionalText(180),
  isFeatured: z.boolean().optional(),
  gallery: galleryChangeBody.optional(),
});
export const updateCarBody = createCarBody
  .partial()
  .extend({ expectedUpdatedAt: timestamp })
  .refine((input) => Object.keys(input).length > 1, 'Provide a field to update.');
export const carStatusBody = z.strictObject({ status: z.enum(PublicationStatus) });
