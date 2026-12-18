import { defaultHomepageSections } from '@tuktuk/shared';
import type { z } from 'zod';
import { HttpError } from '../../errors/http-error.js';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { getGallery, prepareGalleryChange } from '../media/gallery.repository.js';
import { image } from '../public-catalogue/public.dto.js';
import { catalogueCtaAvailable } from '../public-catalogue/public.repository.js';
import { homepageSections, type contentInput, type contentKind, type contentQuery,
  type homepageGalleryInput, type homepageSettingsInput } from './homepage.validation.js';

const orderBy = [{ position: 'asc' as const }, { id: 'asc' as const }];
const stale = () => new HttpError(409, 'STALE_UPDATE', 'This homepage record changed. Reload and try again.');
const invalid = (message: string) => new HttpError(400, 'INVALID_INPUT', message);
const timestamp = (previous?: string) => new Date(Math.max(Date.now(), previous ? Date.parse(previous) + 1 : 0));

const entities = {
  banners: 'HOMEPAGE_BANNER', videos: 'HOMEPAGE_VIDEO', benefits: 'HOMEPAGE_BENEFIT', faqs: 'HOMEPAGE_FAQ',
};
type ContentKind = z.output<typeof contentKind>;

function audit(tx: Prisma.TransactionClient, actorAdminId: string, entityType: string, entityId: string, action: string) {
  return tx.auditLog.create({ data: { actorAdminId, entityType, entityId, action } });
}

async function readSettings(tx: Prisma.TransactionClient) {
  const row = await tx.homepageSettings.findUniqueOrThrow({ where: { singleton: true } });
  const sections = homepageSections.safeParse(row.sections);
  return {
    heroVisible: row.heroVisible,
    sections: sections.success ? sections.data : defaultHomepageSections(),
    gallery: row.galleryId ? await getGallery(tx, row.galleryId) : null,
    updatedAt: row.updatedAt,
  };
}

export function createHomepageService(db: PrismaClient) {
  async function write<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    try {
      return await db.$transaction(work, { isolationLevel: 'Serializable' });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025' || error.code === 'P2034') throw stale();
        if (error.code === 'P2002') throw new HttpError(409, 'DUPLICATE_VIDEO', 'This YouTube video already exists.');
      }
      throw error;
    }
  }

  return {
    settings: () => db.$transaction(readSettings, { isolationLevel: 'RepeatableRead' }),
    async updateSettings(input: z.output<typeof homepageSettingsInput>, actor: string) {
      return write(async tx => {
        const row = await tx.homepageSettings.update({
          where: { singleton: true, updatedAt: new Date(input.updatedAt) },
          data: { heroVisible: input.heroVisible, sections: input.sections, updatedAt: timestamp(input.updatedAt) },
        });
        await audit(tx, actor, 'HOMEPAGE_SETTINGS', row.id, 'UPDATE');
        return readSettings(tx);
      });
    },
    async updateGallery(input: z.output<typeof homepageGalleryInput>, actor: string) {
      return write(async tx => {
        const current = await tx.homepageSettings.findUniqueOrThrow({ where: { singleton: true } });
        if (input.updatedAt !== current.updatedAt.toISOString()) throw stale();
        const gallery = await prepareGalleryChange(tx, current.galleryId, 'Homepage gallery', input.gallery, actor);
        await tx.homepageSettings.update({
          where: { id: current.id, updatedAt: current.updatedAt },
          data: { galleryId: gallery.galleryId, updatedAt: timestamp(input.updatedAt) },
        });
        await gallery.afterLink?.();
        await audit(tx, actor, 'HOMEPAGE_SETTINGS', current.id, 'UPDATE');
        return readSettings(tx);
      });
    },
    async list(kind: ContentKind, query: z.output<typeof contentQuery>) {
      const { page, pageSize } = query;
      const paging = { skip: (page - 1) * pageSize, take: pageSize, orderBy };
      return db.$transaction(async tx => {
        const models = {
          banners: () => tx.homepageBanner.count(),
          videos: () => tx.homepageVideo.count(),
          benefits: () => tx.homepageBenefit.count(),
          faqs: () => tx.homepageFaq.count(),
        };
        const total = await models[kind]();
        const items = kind === 'banners' ? await tx.homepageBanner.findMany({
          ...paging, include: { mediaAsset: { select: { url: true } } },
        }) : kind === 'videos' ? await tx.homepageVideo.findMany(paging)
          : kind === 'benefits' ? await tx.homepageBenefit.findMany(paging) : await tx.homepageFaq.findMany(paging);
        return { items, total, page, pageSize };
      }, { isolationLevel: 'RepeatableRead' });
    },
    async save(input: z.output<typeof contentInput>, actor: string, id?: string) {
      if (Boolean(id) !== Boolean(input.updatedAt)) throw invalid('Supply the current record version when editing.');
      if (!id && input.status === 'ARCHIVED') throw invalid('Create the record before archiving it.');
      return write(async tx => {
        const version = input.updatedAt;
        const where = { id: id ?? '', updatedAt: version ? new Date(version) : undefined, status: { not: 'ARCHIVED' as const } };
        const fields = { position: input.position, status: input.status, updatedAt: timestamp(version) };
        let row: { id: string };
        switch (input.kind) {
          case 'banners': {
            const asset = await tx.mediaAsset.findUnique({ where: { id: input.mediaAssetId } });
            if (!asset || asset.deletionPendingAt || !/^image\/(jpeg|png|webp|avif|gif)$/.test(asset.mimeType) || !image(asset, input.title))
              throw invalid('Select an image from the media library.');
            if (input.status === 'PUBLISHED' && input.ctaPath && !await catalogueCtaAvailable(tx, input.ctaPath))
              throw invalid('Select a published catalogue page or a supported listing.');
            const data = { ...fields, title: input.title, subtitle: input.subtitle, ctaLabel: input.ctaLabel,
              ctaPath: input.ctaPath, mediaAssetId: input.mediaAssetId };
            const include = { mediaAsset: { select: { url: true } } } as const;
            row = id ? await tx.homepageBanner.update({ where, data, include })
              : await tx.homepageBanner.create({ data, include });
            break;
          }
          case 'videos': {
            const data = { ...fields, title: input.title, description: input.description,
              youtubeId: input.youtubeUrl.youtubeId, isShort: input.isShort ?? input.youtubeUrl.isShort };
            row = id ? await tx.homepageVideo.update({ where, data }) : await tx.homepageVideo.create({ data });
            break;
          }
          case 'benefits': {
            const data = { ...fields, title: input.title, description: input.description, icon: input.icon };
            row = id ? await tx.homepageBenefit.update({ where, data }) : await tx.homepageBenefit.create({ data });
            break;
          }
          case 'faqs': {
            const data = { ...fields, question: input.question, answer: input.answer };
            row = id ? await tx.homepageFaq.update({ where, data }) : await tx.homepageFaq.create({ data });
            break;
          }
        }
        const action = input.status === 'ARCHIVED' ? 'ARCHIVE' : input.status === 'PUBLISHED' ? 'PUBLISH'
          : id ? 'UPDATE' : 'CREATE';
        await audit(tx, actor, entities[input.kind], row.id, action);
        return row;
      });
    },
  };
}

export type HomepageService = ReturnType<typeof createHomepageService>;
