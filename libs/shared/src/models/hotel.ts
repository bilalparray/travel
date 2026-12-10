import type { HotelCategory, HotelMealPlan, PublicationStatus } from '../enums/domain.js';
import type { Money, UtcTimestamp } from './domain.js';
import type { GalleryChange, GalleryDetails, MediaAssetDetails } from './media.js';

export const HOTEL_SORT_FIELDS = ['name', 'category', 'status', 'starRating', 'updatedAt'] as const;
export const LOCAL_TIME_PATTERN = /^(?:[01][0-9]|2[0-3]):[0-5][0-9](?::[0-5][0-9])?$/;
export interface AmenityOption {
  id: string;
  code: string;
  name: string;
}
export interface HotelDestination {
  id: string;
  name: string;
  status: PublicationStatus;
}
export interface HotelCover {
  asset: MediaAssetDetails;
  altTextOverride: string | null;
}

export interface HotelListItem {
  id: string;
  name: string;
  slug: string;
  category: HotelCategory;
  destination: HotelDestination;
  starRating: number | null;
  status: PublicationStatus;
  isFeatured: boolean;
  roomCount: number;
  startingNightlyPrices: Money[];
  cover: HotelCover | null;
  updatedAt: UtcTimestamp;
}
export interface HotelContent {
  description: string | null;
  address: string | null;
  checkInTime: string | null;
  checkOutTime: string | null;
  googleMapsUrl: string | null;
  cancellationPolicy: string | null;
  youtubeUrl: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  mealPlans: HotelMealPlan[];
}
export interface HotelDetails extends HotelListItem, HotelContent {
  createdAt: UtcTimestamp;
  publishedAt: UtcTimestamp | null;
  amenities: AmenityOption[];
  gallery: GalleryDetails | null;
}
export interface RoomCategoryListItem {
  id: string;
  hotelId: string;
  name: string;
  slug: string;
  maxGuests: number;
  nightlyPrice: Money | null;
  status: PublicationStatus;
  updatedAt: UtcTimestamp;
}
export interface RoomCategoryDetails extends RoomCategoryListItem {
  description: string | null;
  createdAt: UtcTimestamp;
  publishedAt: UtcTimestamp | null;
  gallery: GalleryDetails | null;
}
export interface CreateHotelRequest extends Partial<HotelContent> {
  name: string;
  slug?: string;
  destinationId: string;
  category: HotelCategory;
  starRating?: number | null;
  isFeatured?: boolean;
  amenityIds?: string[];
  gallery?: GalleryChange;
}
export type UpdateHotelRequest = Partial<CreateHotelRequest> & { expectedUpdatedAt: UtcTimestamp };
export interface CreateRoomCategoryRequest {
  name: string;
  slug?: string;
  description?: string | null;
  maxGuests: number;
  nightlyPrice?: string | null;
  currencyCode?: string | null;
  gallery?: GalleryChange;
}
export type UpdateRoomCategoryRequest = Partial<CreateRoomCategoryRequest> & {
  expectedUpdatedAt: UtcTimestamp;
};
export interface HotelStatusRequest {
  status: PublicationStatus;
}
export interface HotelListQuery {
  page: number;
  pageSize: number;
  search?: string;
  status?: PublicationStatus;
  destinationId?: string;
  category?: HotelCategory;
  sortBy: (typeof HOTEL_SORT_FIELDS)[number];
  sortDirection: 'asc' | 'desc';
}
export interface HotelPageResult {
  items: HotelListItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
export interface RoomCategoryPage {
  items: RoomCategoryListItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
