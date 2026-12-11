import type { CarListQuery, GalleryChange } from '@tuktuk/shared';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { getGallery, prepareGalleryChange } from '../media/gallery.repository.js';
import { carDetailFields, carListFields, categoryFields } from './car.dto.js';

function operations(db: Prisma.TransactionClient) {
  return {
    car: (id: string) => db.car.findUnique({ where: { id }, select: carDetailFields }),
    category: (id: string) =>
      db.vehicleCategoryRecord.findUnique({ where: { id }, select: categoryFields }),
    create: (data: Prisma.CarUncheckedCreateInput) => db.car.create({ data, select: { id: true } }),
    update: (id: string, data: Prisma.CarUncheckedUpdateInput) =>
      db.car.update({ where: { id }, data, select: { id: true } }),
    gallery: (id: string) => getGallery(db, id),
    prepareGallery: (id: string | null, name: string, change: GalleryChange, actor: string) =>
      prepareGalleryChange(db, id, name, change, actor),
    audit: (
      entityId: string,
      actorAdminId: string,
      action: 'CREATE' | 'UPDATE' | 'PUBLISH' | 'STATUS_CHANGE' | 'ARCHIVE',
    ) => db.auditLog.create({ data: { entityType: 'CAR', entityId, actorAdminId, action } }),
  };
}
export type CarTransaction = ReturnType<typeof operations>;

export function createCarRepository(prisma: PrismaClient) {
  return {
    categories: () =>
      prisma.vehicleCategoryRecord.findMany({
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: categoryFields,
      }),
    async list(query: CarListQuery) {
      const { search, status, minSeats, vehicleCategoryId, page, pageSize, sortBy, sortDirection } =
        query;
      const filter = { contains: search?.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const };
      const where: Prisma.CarWhereInput = {
        status,
        vehicleCategoryId,
        seats: minSeats === undefined ? undefined : { gte: minSeats },
        OR: search
          ? [
              { name: filter },
              { slug: filter },
              { manufacturer: filter },
              { model: filter },
              { vehicleCategory: { name: filter } },
            ]
          : undefined,
      };
      const [rows, total] = await prisma.$transaction(
        [
          prisma.car.findMany({
            where,
            select: carListFields,
            skip: (page - 1) * pageSize,
            take: pageSize,
            orderBy: [{ [sortBy]: sortDirection }, { id: 'asc' }],
          }),
          prisma.car.count({ where }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
      return { rows, total };
    },
    read: <T>(work: (tx: CarTransaction) => Promise<T>) =>
      prisma.$transaction((tx) => work(operations(tx)), {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      }),
    write: <T>(work: (tx: CarTransaction) => Promise<T>) =>
      prisma.$transaction((tx) => work(operations(tx)), {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }),
  };
}
export type CarRepository = ReturnType<typeof createCarRepository>;
