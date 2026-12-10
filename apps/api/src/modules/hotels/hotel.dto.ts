import type {
  GalleryDetails,
  HotelDetails,
  HotelListItem,
  Money,
  RoomCategoryDetails,
  RoomCategoryListItem,
} from '@tuktuk/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { assetFields, mediaDetails } from '../media/media.repository.js';

export const amenityFields = { id: true, code: true, name: true } as const;
export const hotelListFields = {
  id: true,
  name: true,
  slug: true,
  category: true,
  starRating: true,
  status: true,
  isFeatured: true,
  updatedAt: true,
  destination: { select: { id: true, name: true, status: true } },
  _count: { select: { rooms: true } },
  gallery: {
    select: {
      items: {
        orderBy: { position: 'asc' },
        take: 1,
        select: { altTextOverride: true, mediaAsset: { select: assetFields } },
      },
    },
  },
} as const satisfies Prisma.HotelSelect;
export const hotelDetailFields = {
  ...hotelListFields,
  description: true,
  address: true,
  checkInTime: true,
  checkOutTime: true,
  googleMapsUrl: true,
  youtubeUrl: true,
  cancellationPolicy: true,
  seoTitle: true,
  seoDescription: true,
  mealPlans: true,
  createdAt: true,
  publishedAt: true,
  galleryId: true,
  amenities: {
    orderBy: [{ amenity: { name: 'asc' } }, { amenityId: 'asc' }],
    select: { amenity: { select: amenityFields } },
  },
} as const satisfies Prisma.HotelSelect;
export const roomListFields = {
  id: true,
  hotelId: true,
  name: true,
  slug: true,
  maxGuests: true,
  nightlyPrice: true,
  currencyCode: true,
  status: true,
  updatedAt: true,
} as const satisfies Prisma.HotelRoomCategorySelect;
export const roomDetailFields = {
  ...roomListFields,
  description: true,
  createdAt: true,
  publishedAt: true,
  galleryId: true,
} as const satisfies Prisma.HotelRoomCategorySelect;

export type HotelRow = Prisma.HotelGetPayload<{ select: typeof hotelDetailFields }>;
export type RoomRow = Prisma.HotelRoomCategoryGetPayload<{ select: typeof roomDetailFields }>;

export function hotelItem(
  row: Prisma.HotelGetPayload<{ select: typeof hotelListFields }>,
  startingNightlyPrices: Money[],
): HotelListItem {
  const { id, name, slug, category, starRating, destination, status, isFeatured, updatedAt } = row;
  const cover = row.gallery?.items[0];
  return {
    id,
    name,
    slug,
    category,
    starRating,
    destination,
    status,
    isFeatured,
    updatedAt: updatedAt.toISOString(),
    roomCount: row._count.rooms,
    startingNightlyPrices,
    cover: cover
      ? { asset: mediaDetails(cover.mediaAsset), altTextOverride: cover.altTextOverride }
      : null,
  };
}
export function hotelDetails(
  row: HotelRow,
  prices: Money[],
  gallery: GalleryDetails | null,
): HotelDetails {
  const {
    description,
    address,
    checkInTime,
    checkOutTime,
    googleMapsUrl,
    youtubeUrl,
    cancellationPolicy,
    seoTitle,
    seoDescription,
    mealPlans,
  } = row;
  return {
    ...hotelItem(row, prices),
    description,
    address,
    googleMapsUrl,
    youtubeUrl,
    cancellationPolicy,
    seoTitle,
    seoDescription,
    mealPlans,
    checkInTime: checkInTime?.toISOString().slice(11, 19) ?? null,
    checkOutTime: checkOutTime?.toISOString().slice(11, 19) ?? null,
    createdAt: row.createdAt.toISOString(),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    amenities: row.amenities.map(({ amenity }) => amenity),
    gallery,
  };
}
export function roomItem(
  row: Prisma.HotelRoomCategoryGetPayload<{ select: typeof roomListFields }>,
): RoomCategoryListItem {
  const { id, hotelId, name, slug, maxGuests, currencyCode, nightlyPrice, status, updatedAt } = row;
  return {
    id,
    hotelId,
    name,
    slug,
    maxGuests,
    status,
    updatedAt: updatedAt.toISOString(),
    nightlyPrice:
      nightlyPrice !== null && currencyCode
        ? { amount: nightlyPrice.toFixed(2), currencyCode }
        : null,
  };
}
export function roomDetails(row: RoomRow, gallery: GalleryDetails | null): RoomCategoryDetails {
  return {
    ...roomItem(row),
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    gallery,
  };
}
