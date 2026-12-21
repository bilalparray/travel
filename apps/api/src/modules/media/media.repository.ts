import type { MediaAssetDetails, MediaPage } from '@tuktuk/shared';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { HttpError } from '../../errors/http-error.js';

export const assetFields = {
  id: true,
  imagekitFileId: true,
  url: true,
  mimeType: true,
  width: true,
  height: true,
  defaultAltText: true,
  deletionPendingAt: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { galleryItems: true, agencySettings: true, homepageBanners: true, footerSettings: true, planningSettings: true } },
} as const satisfies Prisma.MediaAssetSelect;

export function mediaDetails({
  _count,
  createdAt,
  updatedAt,
  id,
  imagekitFileId,
  url,
  mimeType,
  width,
  height,
  defaultAltText,
  deletionPendingAt,
}: Prisma.MediaAssetGetPayload<{ select: typeof assetFields }>): MediaAssetDetails {
  return {
    id,
    source: imagekitFileId === null ? 'EXTERNAL' : 'IMAGEKIT',
    url,
    mimeType,
    width,
    height,
    defaultAltText,
    deletionPendingAt: deletionPendingAt?.toISOString() ?? null,
    used: _count.galleryItems > 0 || _count.agencySettings > 0 || _count.homepageBanners > 0 || _count.footerSettings > 0 || _count.planningSettings > 0,
    references: [
      { label: 'Gallery images', count: _count.galleryItems },
      { label: 'Agency logo', count: _count.agencySettings },
      { label: 'Hero banners', count: _count.homepageBanners },
      { label: 'Footer images', count: _count.footerSettings },
      { label: 'Homepage planning images', count: _count.planningSettings },
    ].filter(reference => reference.count > 0),
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export const mediaSort = ['createdAt', 'updatedAt', 'mimeType'] as const;

export class MediaPersistenceRejected extends Error {}

export function createMediaRepository(prisma: PrismaClient) {
  return {
    async list(query: {
      page: number;
      pageSize: number;
      search?: string;
      usage?: 'used' | 'unused';
      sortBy: (typeof mediaSort)[number];
      sortDirection: 'asc' | 'desc';
    }): Promise<MediaPage> {
      const { page, pageSize, search, usage, sortBy, sortDirection } = query;
      const term = search?.replace(/[\\%_]/g, '\\$&');
      const where: Prisma.MediaAssetWhereInput = {
        AND: [
          ...(term
            ? [
                {
                  OR: [
                    { url: { contains: term, mode: 'insensitive' as const } },
                    { defaultAltText: { contains: term, mode: 'insensitive' as const } },
                  ],
                },
              ]
            : []),
          ...(usage === 'used'
            ? [{ OR: [{ galleryItems: { some: {} } }, { agencySettings: { some: {} } }, { homepageBanners: { some: {} } }, { footerSettings: { some: {} } }, { planningSettings: { some: {} } }] }]
            : []),
          ...(usage === 'unused'
            ? [{ galleryItems: { none: {} }, agencySettings: { none: {} }, homepageBanners: { none: {} }, footerSettings: { none: {} }, planningSettings: { none: {} } }]
            : []),
        ],
      };
      const [rows, total] = await prisma.$transaction(
        [
          prisma.mediaAsset.findMany({
            where,
            select: assetFields,
            skip: (page - 1) * pageSize,
            take: pageSize,
            orderBy: [{ [sortBy]: sortDirection }, { id: 'asc' }],
          }),
          prisma.mediaAsset.count({ where }),
        ],
        { isolationLevel: 'RepeatableRead' },
      );
      return {
        items: rows.map(mediaDetails),
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      };
    },
    async get(id: string) {
      const row = await prisma.mediaAsset.findUnique({ where: { id }, select: assetFields });
      return row && mediaDetails(row);
    },
    async providerFileExists(imagekitFileId: string) {
      return !!(await prisma.mediaAsset.findUnique({
        where: { imagekitFileId },
        select: { id: true },
      }));
    },
    beginDelete(id: string, actorAdminId: string, detach = false) {
      return prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${id}::uuid FOR UPDATE`;
        const row = await tx.mediaAsset.findUnique({ where: { id }, select: { ...assetFields, imagekitFileId: true } });
        if (!row) return null;
        if (mediaDetails(row).used) {
          if (!detach) throw new HttpError(409, 'MEDIA_IN_USE', 'This image is associated with website content. Confirm removal of all associations before deleting.');
          await detachMedia(tx, id, actorAdminId);
        }
        if (!row.deletionPendingAt) {
          await tx.mediaAsset.update({ where: { id }, data: { deletionPendingAt: new Date() } });
          await tx.auditLog.create({ data: { entityType: 'MEDIA_ASSET', action: 'STATUS_CHANGE', entityId: id, actorAdminId } });
        }
        return { id, imagekitFileId: row.imagekitFileId, url: row.url };
      });
    },
    finishDelete(id: string, actorAdminId: string) {
      return prisma.$transaction(async tx => {
        const result = await tx.mediaAsset.deleteMany({ where: { id, deletionPendingAt: { not: null } } });
        if (result.count) {
          await tx.auditLog.create({ data: { entityType: 'MEDIA_ASSET', action: 'DELETE', entityId: id, actorAdminId } });
        }
      });
    },
    create(data: Prisma.MediaAssetCreateInput, actorAdminId: string) {
      return prisma.$transaction(async (tx) => {
        try {
          const row = await tx.mediaAsset.create({ data, select: assetFields });
          await tx.auditLog.create({
            data: { entityType: 'MEDIA_ASSET', action: 'CREATE', entityId: row.id, actorAdminId },
          });
          return mediaDetails(row);
        } catch (error) {
          throw new MediaPersistenceRejected('Media transaction did not reach commit.', {
            cause: error,
          });
        }
      });
    },
    update(id: string, defaultAltText: string | null, actorAdminId: string) {
      return prisma.$transaction(async (tx) => {
        const row = await tx.mediaAsset.update({
          where: { id },
          data: { defaultAltText },
          select: assetFields,
        });
        await tx.auditLog.create({
          data: { entityType: 'MEDIA_ASSET', action: 'UPDATE', entityId: id, actorAdminId },
        });
        return mediaDetails(row);
      });
    },
  };
}

export type MediaRepository = ReturnType<typeof createMediaRepository>;

async function detachMedia(tx: Prisma.TransactionClient, id: string, actorAdminId: string) {
  const audit = (entityType: string, entityId: string, action = 'UPDATE') =>
    tx.auditLog.create({ data: { entityType, entityId, actorAdminId, action } });
  const galleries = await tx.gallery.findMany({ where: { items: { some: { mediaAssetId: id } } }, select: { id: true } });
  for (const gallery of galleries) {
    await tx.$queryRaw`SELECT id FROM galleries WHERE id = ${gallery.id}::uuid FOR UPDATE`;
    const current = await tx.gallery.findUnique({ where: { id: gallery.id }, select: { updatedAt: true } });
    if (!current) continue;
    await tx.galleryItem.deleteMany({ where: { galleryId: gallery.id, mediaAssetId: id } });
    const remaining = await tx.galleryItem.findMany({ where: { galleryId: gallery.id }, orderBy: { position: 'asc' }, select: { id: true, position: true } });
    for (const [position, item] of remaining.entries()) {
      if (item.position !== position) await tx.galleryItem.update({ where: { id: item.id }, data: { position } });
    }
    await tx.gallery.update({ where: { id: gallery.id }, data: { updatedAt: new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1)) } });
    await audit('GALLERY', gallery.id);
  }
  const agencies = await tx.agencySettings.findMany({
    where: { OR: [{ logoMediaId: id }, { footerMediaId: id }, { planningMediaId: id }] },
    select: { id: true, logoMediaId: true, footerMediaId: true, planningMediaId: true, updatedAt: true },
  });
  for (const agency of agencies) {
    await tx.agencySettings.update({ where: { id: agency.id, updatedAt: agency.updatedAt }, data: {
      ...(agency.logoMediaId === id ? { logoMediaId: null, logoUrl: null } : {}),
      ...(agency.footerMediaId === id ? { footerMediaId: null } : {}),
      ...(agency.planningMediaId === id ? { planningMediaId: null } : {}),
      updatedByAdminId: actorAdminId,
      updatedAt: new Date(Math.max(Date.now(), agency.updatedAt.getTime() + 1)),
    } });
    await audit('AGENCY_SETTINGS', agency.id);
  }
  const banners = await tx.homepageBanner.findMany({ where: { mediaAssetId: id }, select: { id: true, status: true, updatedAt: true } });
  for (const banner of banners) {
    await tx.homepageBanner.update({ where: { id: banner.id, updatedAt: banner.updatedAt }, data: {
      mediaAssetId: null, status: banner.status === 'PUBLISHED' ? 'DRAFT' : banner.status,
      updatedAt: new Date(Math.max(Date.now(), banner.updatedAt.getTime() + 1)),
    } });
    await audit('HOMEPAGE_BANNER', banner.id, banner.status === 'PUBLISHED' ? 'STATUS_CHANGE' : 'UPDATE');
  }
}
