import type { MediaAssetDetails, MediaPage } from '@tuktuk/shared';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';

export const assetFields = {
  id: true,
  url: true,
  mimeType: true,
  width: true,
  height: true,
  defaultAltText: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { galleryItems: true, agencySettings: true, homepageBanners: true } },
} as const satisfies Prisma.MediaAssetSelect;

export function mediaDetails({
  _count,
  createdAt,
  updatedAt,
  id,
  url,
  mimeType,
  width,
  height,
  defaultAltText,
}: Prisma.MediaAssetGetPayload<{ select: typeof assetFields }>): MediaAssetDetails {
  return {
    id,
    url,
    mimeType,
    width,
    height,
    defaultAltText,
    used: _count.galleryItems > 0 || _count.agencySettings > 0 || _count.homepageBanners > 0,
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
            ? [{ OR: [{ galleryItems: { some: {} } }, { agencySettings: { some: {} } }, { homepageBanners: { some: {} } }] }]
            : []),
          ...(usage === 'unused'
            ? [{ galleryItems: { none: {} }, agencySettings: { none: {} }, homepageBanners: { none: {} } }]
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
