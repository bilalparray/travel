import { BRAND_CONFIG, type Money, type PublicImage, type PublicSettings } from '@tuktuk/shared';
import type { Prisma } from '../../generated/prisma/client.js';

export const imageFields = { url: true, width: true, height: true, defaultAltText: true } as const;
const itemFields = { altTextOverride: true, mediaAsset: { select: imageFields } } as const;
export const coverFields = {
  select: { items: { orderBy: { position: 'asc' }, take: 1, select: itemFields } },
} as const;
export const galleryFields = {
  select: { items: { orderBy: { position: 'asc' }, select: itemFields } },
} as const;
export const linkFields = { name: true, slug: true } as const;
export const categoryFields = { name: true, code: true } as const;

export type ImageRow = Prisma.MediaAssetGetPayload<{ select: typeof imageFields }>;
type GalleryRow = { items: { altTextOverride: string | null; mediaAsset: ImageRow }[] };

export function httpsUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function youtubeId(value: string | null) {
  const link = httpsUrl(value);
  if (!link) return null;
  const url = new URL(link);
  const path = url.pathname.split('/').filter(Boolean);
  let id: string | null | undefined;
  if (url.hostname === 'youtu.be' && path.length === 1) id = path[0];
  if (
    ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com'].includes(
      url.hostname,
    )
  ) {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else if (path.length === 2 && ['embed', 'shorts'].includes(path[0] ?? '')) id = path[1];
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

export function mapsUrl(value: string | null) {
  const link = httpsUrl(value);
  if (!link) return null;
  const url = new URL(link);
  if (['maps.app.goo.gl', 'maps.google.com'].includes(url.hostname)) return link;
  if (
    ['google.com', 'www.google.com'].includes(url.hostname) &&
    /^\/maps(?:\/|$)/.test(url.pathname)
  )
    return link;
  if (url.hostname === 'goo.gl' && url.pathname.startsWith('/maps/')) return link;
  return null;
}

export function image(
  row: ImageRow,
  fallback: string,
  override?: string | null,
): PublicImage | null {
  const url = httpsUrl(row.url);
  return url
    ? {
        url,
        width: row.width ?? 1200,
        height: row.height ?? 800,
        alt: override || row.defaultAltText || fallback,
      }
    : null;
}

export function gallery(row: GalleryRow | null, fallback: string): PublicImage[] {
  return (
    row?.items.flatMap(({ mediaAsset, altTextOverride }) => {
      const item = image(mediaAsset, fallback, altTextOverride);
      return item ? [item] : [];
    }) ?? []
  );
}

export function cover(row: GalleryRow | null, fallback: string): PublicImage | null {
  const item = row?.items[0];
  return item ? image(item.mediaAsset, fallback, item.altTextOverride) : null;
}

export function money(amount: Prisma.Decimal | null, currencyCode: string | null): Money | null {
  return amount && currencyCode ? { amount: amount.toFixed(2), currencyCode } : null;
}

export const settingsFields = {
  name: true,
  fullName: true,
  tagline: true,
  description: true, about: true, privacyPolicy: true, termsAndConditions: true,
  businessHours: true, footerHeading: true, footerMessage: true, contactMessage: true,
  footerMedia: { select: imageFields }, planningMedia: { select: imageFields },
  logoMedia: { select: imageFields },
  logoUrl: true,
  faviconUrl: true,
  email: true,
  phone: true,
  whatsapp: true,
  address: true,
  facebookUrl: true,
  instagramUrl: true,
  youtubeUrl: true,
  defaultCurrency: true,
  defaultTimezone: true,
} as const satisfies Prisma.AgencySettingsSelect;

function phone(value: string | null | undefined) {
  return value && /^\+[1-9]\d{7,14}$/.test(value) ? value : null;
}

export function publicSettings(
  row: Prisma.AgencySettingsGetPayload<{ select: typeof settingsFields }> | null,
): PublicSettings {
  const name = row?.name || BRAND_CONFIG.name;
  return {
    name,
    fullName: row?.fullName || row?.name || BRAND_CONFIG.fullName,
    tagline: row?.tagline || BRAND_CONFIG.tagline,
    description: row?.description ?? null, about: row?.about ?? null,
    privacyPolicy: row?.privacyPolicy ?? null, termsAndConditions: row?.termsAndConditions ?? null,
    businessHours: row?.businessHours ?? null, footerHeading: row?.footerHeading ?? null,
    footerMessage: row?.footerMessage ?? null, contactMessage: row?.contactMessage ?? null,
    footerImage: row?.footerMedia ? image(row.footerMedia, '') : null,
    planningImage: row?.planningMedia ? image(row.planningMedia, '') : null,
    logo: row?.logoMedia ? image(row.logoMedia, name) : null,
    logoUrl: httpsUrl(row?.logoUrl),
    faviconUrl: httpsUrl(row?.faviconUrl),
    email:
      row?.email && /^[A-Za-z0-9.!#$&'*+/=_-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(row.email)
        ? row.email
        : null,
    phone: phone(row?.phone),
    whatsapp: phone(row?.whatsapp),
    address: row?.address || null,
    socialLinks: {
      facebook: httpsUrl(row?.facebookUrl),
      instagram: httpsUrl(row?.instagramUrl),
      youtube: httpsUrl(row?.youtubeUrl),
    },
    currency: row?.defaultCurrency ?? 'INR',
    timezone: row?.defaultTimezone ?? 'Asia/Kolkata',
  };
}
