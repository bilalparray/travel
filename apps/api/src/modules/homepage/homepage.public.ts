import { defaultHomepageSections, type BenefitIcon, type HomepageContent } from '@tuktuk/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { gallery, galleryFields, image, imageFields } from '../public-catalogue/public.dto.js';
import { homepageSections } from './homepage.validation.js';

const orderBy = [{ position: 'asc' as const }, { id: 'asc' as const }];
const where = { status: 'PUBLISHED' as const };

export function visibleHomepageSections(value: unknown) {
  const parsed = homepageSections.safeParse(value);
  return (parsed.success ? parsed.data : defaultHomepageSections())
    .filter(section => section.visible).map(({ type, heading }) => ({ type, heading }));
}

export async function publicHomepage(
  db: Prisma.TransactionClient, visibleCta: (path: string) => Promise<boolean>,
): Promise<HomepageContent> {
  const settings = await db.homepageSettings.findUnique({
    where: { singleton: true }, select: { heroVisible: true, sections: true, gallery: galleryFields },
  });
  const sections = visibleHomepageSections(settings?.sections);
  const visible = (type: string) => sections.some(section => section.type === type);
  const banners: HomepageContent['banners'] = [];
  if (settings?.heroVisible) {
    const rows = await db.homepageBanner.findMany({
      where, orderBy, take: 8,
      select: { id: true, title: true, subtitle: true, ctaLabel: true, ctaPath: true, mediaAsset: { select: imageFields } },
    });
    for (const row of rows) {
      const photo = row.mediaAsset ? image(row.mediaAsset, row.title) : null;
      if (!photo) continue;
      const ctaPath = row.ctaPath && await visibleCta(row.ctaPath) ? row.ctaPath : null;
      banners.push({ id: row.id, title: row.title, subtitle: row.subtitle, image: photo,
        ctaPath, ctaLabel: ctaPath ? row.ctaLabel : null });
    }
  }
  const videos = visible('videos') ? await db.homepageVideo.findMany({
    where, orderBy, take: 12, select: { youtubeId: true, title: true, description: true, isShort: true },
  }) : [];
  const benefits = visible('benefits') ? await db.homepageBenefit.findMany({
    where, orderBy, take: 12, select: { title: true, description: true, icon: true },
  }) : [];
  const faqs = visible('faqs') ? await db.homepageFaq.findMany({
    where, orderBy, take: 24, select: { question: true, answer: true },
  }) : [];
  return {
    sections, banners, faqs,
    gallery: visible('gallery') ? gallery(settings?.gallery ?? null, 'Travel photo') : [],
    videos: videos.map(({ isShort, ...video }) => ({ ...video, format: isShort ? 'SHORT' : 'LANDSCAPE' })),
    benefits: benefits.map(benefit => ({ ...benefit, icon: benefit.icon as BenefitIcon })),
  };
}
