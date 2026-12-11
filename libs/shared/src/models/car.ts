import type {
  CarPricingType,
  CarTransmission,
  PublicationStatus,
  VehicleCategory,
} from '../enums/domain.js';
import type { Money } from './domain.js';
import type { GalleryChange, GalleryDetails, MediaAssetDetails } from './media.js';

export const CAR_SORT_FIELDS = ['name', 'seats', 'status', 'updatedAt'] as const;

export interface CarCategoryOption {
  id: string;
  code: VehicleCategory;
  name: string;
  status: PublicationStatus;
}

export interface CarListQuery {
  search?: string;
  vehicleCategoryId?: string;
  status?: PublicationStatus;
  minSeats?: number;
  sortBy: (typeof CAR_SORT_FIELDS)[number];
  sortDirection: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

export interface CarListItem {
  id: string;
  name: string;
  slug: string;
  vehicleCategory: CarCategoryOption;
  manufacturer: string;
  model: string;
  seats: number;
  luggageCapacity: number;
  hasAc: boolean;
  transmission: CarTransmission;
  driverIncluded: boolean;
  pricingType: CarPricingType;
  price: Money | null;
  status: PublicationStatus;
  isFeatured: boolean;
  updatedAt: string;
  cover: { asset: MediaAssetDetails; altTextOverride: string | null } | null;
}

export interface CarDetails extends CarListItem {
  description: string | null;
  includedCharges: string | null;
  excludedCharges: string | null;
  termsAndConditions: string | null;
  youtubeUrl: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  createdAt: string;
  publishedAt: string | null;
  gallery: GalleryDetails | null;
}

export interface CreateCarRequest {
  name: string;
  slug?: string;
  vehicleCategoryId: string;
  manufacturer: string;
  model: string;
  seats: number;
  luggageCapacity: number;
  hasAc: boolean;
  transmission: CarTransmission;
  driverIncluded: boolean;
  pricingType?: CarPricingType;
  startingPrice?: string | null;
  currencyCode?: string | null;
  description?: string | null;
  includedCharges?: string | null;
  excludedCharges?: string | null;
  termsAndConditions?: string | null;
  youtubeUrl?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  isFeatured?: boolean;
  gallery?: GalleryChange;
}

export type UpdateCarRequest = Partial<CreateCarRequest> & { expectedUpdatedAt: string };
export interface ChangeCarStatusRequest {
  status: PublicationStatus;
}
export interface CarPage {
  items: CarListItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
