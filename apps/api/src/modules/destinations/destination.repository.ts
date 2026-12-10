import {
  PublicationStatus,
  type DestinationGalleryInput,
  type DestinationListQuery,
} from '@tuktuk/shared';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { detailFields, listFields } from './destination.dto.js';
import { getGallery, prepareGalleryChange } from '../media/gallery.repository.js';

export function createDestinationRepository(prisma: PrismaClient) {
  function operations(db: Prisma.TransactionClient) {
    return {
      get: (id: string) => db.destination.findUnique({ where: { id }, select: detailFields }),
      create: (data: Prisma.DestinationUncheckedCreateInput) =>
        db.destination.create({ data, select: detailFields }),
      update: (id: string, data: Prisma.DestinationUncheckedUpdateInput) =>
        db.destination.update({ where: { id }, data, select: detailFields }),
      prepareGallery: (
        currentId: string | null,
        name: string,
        gallery: DestinationGalleryInput,
        actorId: string,
      ) => prepareGalleryChange(db, currentId, name, gallery, actorId),
      async hasPublishedDependents(id: string) {
        const status = PublicationStatus.PUBLISHED;
        const row = await db.destination.findFirst({
          where: {
            id,
            OR: [
              { hotels: { some: { status } } },
              { packages: { some: { package: { status } } } },
              { itineraryDays: { some: { package: { status } } } },
            ],
          },
          select: { id: true },
        });
        return row !== null;
      },
      audit: (actorAdminId: string, entityId: string, action: string) =>
        db.auditLog.create({ data: { actorAdminId, entityId, action, entityType: 'DESTINATION' } }),
    };
  }

  return {
    get: operations(prisma).get,
    getGallery: (id: string) => getGallery(prisma, id),
    async list(query: DestinationListQuery) {
      const { page, pageSize, search, status, sortBy, sortDirection } = query;
      const match = { contains: search?.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const };
      const where: Prisma.DestinationWhereInput = {
        status,
        ...(search
          ? { OR: [{ name: match }, { slug: match }, { countryCode: match }, { region: match }] }
          : {}),
      };
      const [rows, total] = await prisma.$transaction(
        [
          prisma.destination.findMany({
            where,
            select: listFields,
            skip: (page - 1) * pageSize,
            take: pageSize,
            orderBy: [{ [sortBy]: sortDirection }, { id: 'asc' }],
          }),
          prisma.destination.count({ where }),
        ],
        { isolationLevel: 'RepeatableRead' },
      );
      return { rows, total };
    },
    transaction<T>(work: (tx: ReturnType<typeof operations>) => Promise<T>) {
      return prisma.$transaction((tx) => work(operations(tx)), { isolationLevel: 'Serializable' });
    },
  };
}

export type DestinationRepository = ReturnType<typeof createDestinationRepository>;
export type DestinationTransaction = Parameters<
  Parameters<DestinationRepository['transaction']>[0]
>[0];
