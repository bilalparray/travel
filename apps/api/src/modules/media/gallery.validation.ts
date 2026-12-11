import { MEDIA_GALLERY_LIMIT } from '@tuktuk/shared';
import { z } from 'zod';

const uuid = z.uuid().transform((id) => id.toLowerCase());

export const galleryChangeBody = z.strictObject({
  expected: z.strictObject({ id: uuid, updatedAt: z.iso.datetime({ precision: 3 }) }).nullable(),
  items: z
    .array(
      z.strictObject({
        mediaAssetId: uuid,
        altTextOverride: z
          .string()
          .trim()
          .max(500)
          .refine((value) => !value.includes('\0'))
          .nullable()
          .transform((value) => value || null),
      }),
    )
    .max(MEDIA_GALLERY_LIMIT)
    .refine(
      (items) => new Set(items.map(({ mediaAssetId }) => mediaAssetId)).size === items.length,
      'Each image can appear once.',
    ),
});
