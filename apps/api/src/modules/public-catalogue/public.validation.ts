import {
  DESTINATION_SLUG_PATTERN,
  HotelCategory,
  PackageCategory,
  PUBLIC_CATALOGUES,
  VehicleCategory,
  type PublicCatalogue,
} from '@tuktuk/shared';
import { z } from 'zod';

export const kindSchema = z.enum(PUBLIC_CATALOGUES);
export const slugSchema = z.string().max(160).regex(DESTINATION_SLUG_PATTERN);
const integer = z
  .string()
  .regex(/^(0|[1-9]\d*)$/)
  .transform(Number);
const base = z.strictObject({
  search: z
    .string()
    .trim()
    .max(120)
    .refine((value) => !value.includes('\0'))
    .optional(),
  sort: z.enum(['featured', 'name', 'newest']).default('featured'),
  page: integer.pipe(z.int().min(1).max(10000)).default(1),
  pageSize: integer.pipe(z.int().min(1).max(24)).default(12),
});
export const listSchema = {
  destinations: base,
  packages: base.extend({
    destination: slugSchema.optional(),
    category: z.enum(PackageCategory).optional(),
    maxNights: integer.pipe(z.int().min(0).max(32767)).optional(),
  }),
  hotels: base.extend({
    destination: slugSchema.optional(),
    category: z.enum(HotelCategory).optional(),
  }),
  cars: base.extend({
    category: z.enum(VehicleCategory).optional(),
    minSeats: integer.pipe(z.int().min(1).max(32767)).optional(),
  }),
} satisfies Record<PublicCatalogue, z.ZodType>;
export const sitemapSchema = z.strictObject({ kind: kindSchema, after: slugSchema.optional() });
export const emptyQuery = z.strictObject({});
