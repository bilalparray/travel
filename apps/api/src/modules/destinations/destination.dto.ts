import type { DestinationDetails, DestinationListItem } from '@tuktuk/shared';
import type { Prisma } from '../../generated/prisma/client.js';

export const listFields = {
  id: true,
  name: true,
  slug: true,
  countryCode: true,
  region: true,
  status: true,
  updatedAt: true,
} as const satisfies Prisma.DestinationSelect;

export const detailFields = {
  ...listFields,
  description: true,
  galleryId: true,
  publishedAt: true,
  createdAt: true,
} as const satisfies Prisma.DestinationSelect;

export function listItem(
  row: Prisma.DestinationGetPayload<{ select: typeof listFields }>,
): DestinationListItem {
  const { id, name, slug, countryCode, region, status, updatedAt } = row;
  return { id, name, slug, countryCode, region, status, updatedAt: updatedAt.toISOString() };
}

export function details(
  row: Prisma.DestinationGetPayload<{ select: typeof detailFields }>,
): DestinationDetails {
  return {
    ...listItem(row),
    description: row.description,
    galleryId: row.galleryId,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
