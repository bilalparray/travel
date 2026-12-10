import { CATALOGUE_TRANSITIONS, type PublicationStatus } from '../enums/domain.js';
import type { UtcTimestamp } from './domain.js';
import type { DestinationGalleryInput } from './media.js';

export interface DestinationListItem {
  id: string;
  name: string;
  slug: string;
  countryCode: string;
  region: string | null;
  status: PublicationStatus;
  updatedAt: UtcTimestamp;
}

export interface DestinationDetails extends DestinationListItem {
  description: string | null;
  galleryId: string | null;
  publishedAt: UtcTimestamp | null;
  createdAt: UtcTimestamp;
}

export interface CreateDestinationRequest {
  name: string;
  slug?: string;
  countryCode: string;
  region?: string | null;
  description?: string | null;
  gallery?: DestinationGalleryInput;
}

export type UpdateDestinationRequest = Partial<CreateDestinationRequest>;

export interface ChangeDestinationStatusRequest {
  status: PublicationStatus;
}

export const DESTINATION_SORT_FIELDS = ['name', 'countryCode', 'status', 'updatedAt'] as const;
export interface DestinationListQuery {
  page: number;
  pageSize: number;
  search?: string;
  status?: PublicationStatus;
  sortBy: (typeof DESTINATION_SORT_FIELDS)[number];
  sortDirection: 'asc' | 'desc';
}

export interface DestinationPage {
  items: DestinationListItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export const DESTINATION_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function generateDestinationSlug(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160)
    .replace(/-+$/, '');
}

export const DESTINATION_TRANSITIONS = CATALOGUE_TRANSITIONS;
