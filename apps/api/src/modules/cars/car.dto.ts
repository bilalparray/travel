import type { CarDetails, CarListItem, GalleryDetails } from '@tuktuk/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { assetFields, mediaDetails } from '../media/media.repository.js';

export const categoryFields = { id: true, code: true, name: true, status: true } as const;
export const carListFields = {
  id: true,
  name: true,
  slug: true,
  manufacturer: true,
  model: true,
  seats: true,
  luggageCapacity: true,
  hasAc: true,
  transmission: true,
  driverIncluded: true,
  pricingType: true,
  startingPrice: true,
  currencyCode: true,
  status: true,
  isFeatured: true,
  updatedAt: true,
  vehicleCategory: { select: categoryFields },
  gallery: {
    select: {
      items: {
        orderBy: { position: 'asc' },
        take: 1,
        select: { altTextOverride: true, mediaAsset: { select: assetFields } },
      },
    },
  },
} as const satisfies Prisma.CarSelect;

export const carDetailFields = {
  ...carListFields,
  description: true,
  includedCharges: true,
  excludedCharges: true,
  termsAndConditions: true,
  youtubeUrl: true,
  seoTitle: true,
  seoDescription: true,
  createdAt: true,
  publishedAt: true,
  galleryId: true,
} as const satisfies Prisma.CarSelect;

export type CarRow = Prisma.CarGetPayload<{ select: typeof carDetailFields }>;

export function carItem(row: Prisma.CarGetPayload<{ select: typeof carListFields }>): CarListItem {
  const {
    id,
    name,
    slug,
    manufacturer,
    model,
    seats,
    luggageCapacity,
    hasAc,
    transmission,
    driverIncluded,
    pricingType,
    startingPrice,
    currencyCode,
    status,
    isFeatured,
    vehicleCategory,
  } = row;
  const cover = row.gallery?.items[0];
  return {
    id,
    name,
    slug,
    manufacturer,
    model,
    seats,
    luggageCapacity,
    hasAc,
    transmission,
    driverIncluded,
    pricingType,
    status,
    isFeatured,
    vehicleCategory,
    updatedAt: row.updatedAt.toISOString(),
    price:
      startingPrice && currencyCode ? { amount: startingPrice.toFixed(2), currencyCode } : null,
    cover: cover
      ? { asset: mediaDetails(cover.mediaAsset), altTextOverride: cover.altTextOverride }
      : null,
  };
}

export function carDetails(row: CarRow, gallery: GalleryDetails | null): CarDetails {
  const {
    description,
    includedCharges,
    excludedCharges,
    termsAndConditions,
    youtubeUrl,
    seoTitle,
    seoDescription,
  } = row;
  return {
    ...carItem(row),
    description,
    includedCharges,
    excludedCharges,
    termsAndConditions,
    youtubeUrl,
    seoTitle,
    seoDescription,
    gallery,
    createdAt: row.createdAt.toISOString(),
    publishedAt: row.publishedAt?.toISOString() ?? null,
  };
}
