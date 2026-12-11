import { HomepageSection, homepageCtaPath, homepageYoutubeVideo } from '@tuktuk/shared';
import { z } from 'zod';
import { timestamp, historyFilters } from '../agency/agency.validation.js';
import { galleryChangeBody } from '../media/gallery.validation.js';

const text = (size: number) => z.string().trim().min(1).max(size);
const optionalText = (size: number) => z.string().trim().max(size).nullable().transform(value => value || null);
const status = z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']);
export const contentKind = z.enum(['banners', 'videos', 'benefits', 'faqs']);
export const contentQuery = historyFilters;

export const videoUrl = z.string().trim().max(500).pipe(z.url()).transform((value, context) => {
  const match = homepageYoutubeVideo(value);
  if (!match) {
    context.addIssue({ code: 'custom', message: 'Enter an HTTPS YouTube video or Shorts URL.' });
    return z.NEVER;
  }
  return match;
});
const item = { position: z.number().int().min(0).max(9999), status, updatedAt: timestamp.optional() };
export const contentInput = z.discriminatedUnion('kind', [
  z.strictObject({ ...item, kind: z.literal('banners'), title: text(160), subtitle: optionalText(350),
    mediaAssetId: z.uuid(), ctaLabel: optionalText(60), ctaPath: optionalText(180) }),
  z.strictObject({ ...item, kind: z.literal('videos'), title: text(160), description: optionalText(600),
    youtubeUrl: videoUrl, isShort: z.boolean().optional() }),
  z.strictObject({ ...item, kind: z.literal('benefits'), title: text(120), description: text(350),
    icon: z.enum(['compass', 'map', 'calendar', 'car']) }),
  z.strictObject({ ...item, kind: z.literal('faqs'), question: text(200), answer: text(2000) }),
]).superRefine((value, context) => {
  if (value.kind === 'banners' && (Boolean(value.ctaLabel) !== Boolean(value.ctaPath)
    || (value.ctaPath && !homepageCtaPath(value.ctaPath)))) {
    context.addIssue({ code: 'custom', path: ['ctaPath'], message: 'Enter both a CTA label and a supported internal page path.' });
  }
});

export const homepageSections = z.array(z.strictObject({
  type: z.enum(HomepageSection), heading: optionalText(100), visible: z.boolean(),
})).length(Object.keys(HomepageSection).length).refine(
  sections => new Set(sections.map(({ type }) => type)).size === Object.keys(HomepageSection).length,
  'Include each homepage section exactly once.',
);
export const homepageSettingsInput = z.strictObject({
  updatedAt: timestamp, heroVisible: z.boolean(), sections: homepageSections,
});
export const homepageGalleryInput = z.strictObject({ updatedAt: timestamp, gallery: galleryChangeBody });

