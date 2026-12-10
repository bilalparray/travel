import type { GalleryDetails, PackageDetails, PackageListItem } from '@tuktuk/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { assetFields, mediaDetails } from '../media/media.repository.js';

export const packageListFields = {
  id: true,
  slug: true,
  name: true,
  category: true,
  pricingType: true,
  startingPrice: true,
  discountedPrice: true,
  currencyCode: true,
  durationNights: true,
  status: true,
  updatedAt: true,
  isFeatured: true,
  gallery: {
    select: {
      items: {
        orderBy: { position: 'asc' },
        take: 1,
        select: { altTextOverride: true, mediaAsset: { select: assetFields } },
      },
    },
  },
} as const satisfies Prisma.TourPackageSelect;

export const packageDetailFields = {
  ...packageListFields,
  summary: true,
  description: true,
  minTravellers: true,
  maxTravellers: true,
  accommodationDetails: true,
  transportationDetails: true,
  mealDetails: true,
  importantInformation: true,
  cancellationPolicy: true,
  youtubeUrl: true,
  seoTitle: true,
  seoDescription: true,
  galleryId: true,
  createdAt: true,
  publishedAt: true,
  destinations: {
    orderBy: { position: 'asc' },
    select: {
      id: true,
      destinationId: true,
      position: true,
      destination: { select: { name: true, status: true } },
    },
  },
  itinerary: {
    orderBy: { dayNumber: 'asc' },
    select: {
      id: true,
      dayNumber: true,
      title: true,
      description: true,
      destinationId: true,
    },
  },
  terms: {
    orderBy: [{ kind: 'asc' }, { position: 'asc' }],
    select: { kind: true, description: true },
  },
} as const satisfies Prisma.TourPackageSelect;

type ListRow = Prisma.TourPackageGetPayload<{ select: typeof packageListFields }>;
export type PackageRow = Prisma.TourPackageGetPayload<{ select: typeof packageDetailFields }>;

export function packageListItem(row: ListRow): PackageListItem {
  const cover = row.gallery?.items[0];
  const {
    id,
    name,
    slug,
    category,
    pricingType,
    currencyCode,
    durationNights,
    status,
    isFeatured,
  } = row;
  return {
    id,
    name,
    slug,
    category,
    pricingType,
    currencyCode,
    durationNights,
    status,
    isFeatured,
    startingPrice: row.startingPrice?.toFixed(2) ?? null,
    discountedPrice: row.discountedPrice?.toFixed(2) ?? null,
    updatedAt: row.updatedAt.toISOString(),
    cover: cover
      ? { asset: mediaDetails(cover.mediaAsset), altTextOverride: cover.altTextOverride }
      : null,
  };
}

export function packageDetails(row: PackageRow, gallery: GalleryDetails | null): PackageDetails {
  const {
    summary,
    description,
    minTravellers,
    maxTravellers,
    accommodationDetails,
    transportationDetails,
    mealDetails,
    importantInformation,
    cancellationPolicy,
    youtubeUrl,
    seoTitle,
    seoDescription,
    itinerary,
  } = row;
  return {
    ...packageListItem(row),
    summary,
    description,
    minTravellers,
    maxTravellers,
    accommodationDetails,
    transportationDetails,
    mealDetails,
    importantInformation,
    cancellationPolicy,
    youtubeUrl,
    seoTitle,
    seoDescription,
    createdAt: row.createdAt.toISOString(),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    gallery,
    itinerary,
    destinations: row.destinations.map(({ destination, ...link }) => ({ ...link, ...destination })),
    inclusions: row.terms
      .filter(({ kind }) => kind === 'INCLUSION')
      .map(({ description }) => description),
    exclusions: row.terms
      .filter(({ kind }) => kind === 'EXCLUSION')
      .map(({ description }) => description),
  };
}
