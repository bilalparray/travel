import {
  CATALOGUE_TRANSITIONS,
  type PublicationStatus,
  type PackageCategory,
  type PricingType,
} from '../enums/domain.js';
import { CATALOGUE_PRICE_PATTERN } from './domain.js';
import type { DecimalAmount, UtcTimestamp } from './domain.js';
import type { GalleryChange, GalleryDetails, MediaAssetDetails } from './media.js';

export const PACKAGE_SORT_FIELDS = [
  'name',
  'durationNights',
  'startingPrice',
  'status',
  'updatedAt',
] as const;
export const PACKAGE_TRANSITIONS = CATALOGUE_TRANSITIONS;
export const PACKAGE_COLLECTION_LIMIT = 100;
export const PACKAGE_PRICE_PATTERN = CATALOGUE_PRICE_PATTERN;

export interface PackagePricing {
  pricingType: PricingType;
  startingPrice: DecimalAmount | null;
  discountedPrice: DecimalAmount | null;
  currencyCode: string | null;
}

export interface PackageDestinationAssociation {
  id: string;
  destinationId: string;
  name: string;
  status: PublicationStatus;
  position: number;
}

export interface PackageItineraryInput {
  id?: string;
  title: string;
  description: string;
  destinationId: string | null;
}

export interface PackageItineraryDay extends PackageItineraryInput {
  id: string;
  dayNumber: number;
}

export interface PackageListItem extends PackagePricing {
  id: string;
  name: string;
  slug: string;
  category: PackageCategory;
  durationNights: number;
  status: PublicationStatus;
  updatedAt: UtcTimestamp;
  isFeatured: boolean;
  cover: { asset: MediaAssetDetails; altTextOverride: string | null } | null;
}

export interface PackageContent {
  summary: string | null;
  description: string | null;
  minTravellers: number | null;
  maxTravellers: number | null;
  accommodationDetails: string | null;
  transportationDetails: string | null;
  mealDetails: string | null;
  importantInformation: string | null;
  cancellationPolicy: string | null;
  youtubeUrl: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
}

export interface PackageDetails extends PackageListItem, PackageContent {
  createdAt: UtcTimestamp;
  publishedAt: UtcTimestamp | null;
  destinations: PackageDestinationAssociation[];
  itinerary: PackageItineraryDay[];
  inclusions: string[];
  exclusions: string[];
  gallery: GalleryDetails | null;
}

export interface CreatePackageRequest extends Partial<PackagePricing>, Partial<PackageContent> {
  name: string;
  slug?: string;
  category: PackageCategory;
  pricingType: PricingType;
  durationNights: number;
  isFeatured?: boolean;
  destinationIds?: string[];
  itinerary?: PackageItineraryInput[];
  inclusions?: string[];
  exclusions?: string[];
  gallery?: GalleryChange;
}

export type UpdatePackageRequest = Partial<CreatePackageRequest> & {
  expectedUpdatedAt: UtcTimestamp;
};
export interface PackageStatusRequest {
  status: PublicationStatus;
}
export interface PackageListQuery {
  page: number;
  pageSize: number;
  search?: string;
  status?: PublicationStatus;
  destinationId?: string;
  sortBy: (typeof PACKAGE_SORT_FIELDS)[number];
  sortDirection: 'asc' | 'desc';
}
export interface PackagePage {
  items: PackageListItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
