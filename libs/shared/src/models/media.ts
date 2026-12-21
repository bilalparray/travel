import type { UtcTimestamp } from './domain.js';

export const MEDIA_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MEDIA_DEFAULT_FILE_MB = 5;
export const MEDIA_DEFAULT_BATCH_SIZE = 10;
export const MEDIA_UPLOAD_CONCURRENCY = 2;
export const MEDIA_GALLERY_LIMIT = 100;

export interface MediaAssetDetails {
  id: string;
  url: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  defaultAltText: string | null;
  used: boolean;
  source?: 'IMAGEKIT' | 'EXTERNAL';
  deletionPendingAt?: UtcTimestamp | null;
  references?: { label: string; count: number }[];
  createdAt: UtcTimestamp;
  updatedAt: UtcTimestamp;
}

export interface MediaPage {
  items: MediaAssetDetails[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface GalleryItemInput {
  mediaAssetId: string;
  altTextOverride: string | null;
}

export interface GalleryItemDetails extends GalleryItemInput {
  id: string;
  position: number;
  asset: MediaAssetDetails;
}

export interface GalleryDetails {
  id: string;
  name: string;
  updatedAt: UtcTimestamp;
  items: GalleryItemDetails[];
}

export interface GalleryChange {
  expected: { id: string; updatedAt: UtcTimestamp } | null;
  items: GalleryItemInput[];
}

export type DestinationGalleryInput = GalleryChange;

export const IMAGE_WIDTH = { thumbnail: 320, gallery: 640, card: 800, hero: 1920 } as const;

export function externalImageUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !host.includes('.') || !/[a-z]/.test(host) || host.endsWith('.local') ||
        host.endsWith('.localhost') || host.endsWith('.internal') || host.startsWith('[')) return null;
    return url.href;
  } catch { return null; }
}

export function imageKitVariant(url: string, size: keyof typeof IMAGE_WIDTH): string {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password)
    throw new Error('Invalid media URL');
  parsed.searchParams.set('tr', `w-${IMAGE_WIDTH[size]},q-80,f-auto,c-at_max`);
  return parsed.href;
}
