import {
  PublicationStatus,
  type GalleryChange,
  type HotelListQuery,
  type Money,
} from '@tuktuk/shared';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { getGallery, prepareGalleryChange } from '../media/gallery.repository.js';
import {
  amenityFields,
  hotelDetailFields,
  hotelListFields,
  roomDetailFields,
  roomListFields,
} from './hotel.dto.js';

async function startingPrices(db: Prisma.TransactionClient, ids: string[]) {
  const prices = new Map<string, Money[]>();
  if (!ids.length) return prices;
  const groups = await db.hotelRoomCategory.groupBy({
    by: ['hotelId', 'currencyCode'],
    where: {
      hotelId: { in: ids },
      status: PublicationStatus.PUBLISHED,
      hotel: { status: PublicationStatus.PUBLISHED },
      nightlyPrice: { not: null },
      currencyCode: { not: null },
    },
    _min: { nightlyPrice: true },
    orderBy: { currencyCode: 'asc' },
  });
  for (const { hotelId, currencyCode, _min } of groups) {
    if (!currencyCode || !_min.nightlyPrice) continue;
    const group = prices.get(hotelId) ?? [];
    group.push({ currencyCode, amount: _min.nightlyPrice.toFixed(2) });
    prices.set(hotelId, group);
  }
  return prices;
}

function operations(db: Prisma.TransactionClient) {
  return {
    hotel: (id: string) => db.hotel.findUnique({ where: { id }, select: hotelDetailFields }),
    hotelIdentity: (id: string) =>
      db.hotel.findUnique({
        where: { id },
        select: { id: true, status: true, destinationId: true },
      }),
    room: (hotelId: string, id: string) =>
      db.hotelRoomCategory.findUnique({
        where: { hotelId_id: { hotelId, id } },
        select: roomDetailFields,
      }),
    destination: (id: string) =>
      db.destination.findUnique({ where: { id }, select: { status: true } }),
    async rooms(hotelId: string, page: number, pageSize: number) {
      const where = { hotelId };
      const rows = await db.hotelRoomCategory.findMany({
        where,
        select: roomListFields,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      const total = await db.hotelRoomCategory.count({ where });
      return { rows, total };
    },
    publishedRoom: (hotelId: string) =>
      db.hotelRoomCategory.findFirst({
        where: { hotelId, status: PublicationStatus.PUBLISHED },
        select: { id: true },
      }),
    createHotel: (data: Prisma.HotelUncheckedCreateInput) =>
      db.hotel.create({ data, select: { id: true } }),
    updateHotel: (id: string, data: Prisma.HotelUncheckedUpdateInput) =>
      db.hotel.update({ where: { id }, data, select: { id: true } }),
    createRoom: (data: Prisma.HotelRoomCategoryUncheckedCreateInput) =>
      db.hotelRoomCategory.create({ data, select: { id: true } }),
    updateRoom: (hotelId: string, id: string, data: Prisma.HotelRoomCategoryUncheckedUpdateInput) =>
      db.hotelRoomCategory.update({
        where: { hotelId_id: { hotelId, id } },
        data,
        select: { id: true },
      }),
    async saveAmenities(hotelId: string, previous: string[], ids: string[]) {
      const removed = previous.filter((id) => !ids.includes(id));
      const added = ids.filter((id) => !previous.includes(id));
      if (removed.length)
        await db.hotelAmenity.deleteMany({ where: { hotelId, amenityId: { in: removed } } });
      if (added.length)
        await db.hotelAmenity.createMany({
          data: added.map((amenityId) => ({ hotelId, amenityId })),
        });
    },
    amenityCount: (ids: string[]) => db.amenity.count({ where: { id: { in: ids } } }),
    gallery: (id: string) => getGallery(db, id),
    prepareGallery: (id: string | null, name: string, input: GalleryChange, actor: string) =>
      prepareGalleryChange(db, id, name, input, actor),
    prices: (ids: string[]) => startingPrices(db, ids),
    audit(
      entityType: 'HOTEL' | 'ROOM_CATEGORY',
      entityId: string,
      actorAdminId: string,
      action: 'CREATE' | 'UPDATE' | 'PUBLISH' | 'STATUS_CHANGE' | 'ARCHIVE',
    ) {
      return db.auditLog.create({ data: { entityType, entityId, actorAdminId, action } });
    },
  };
}

function match(search: string) {
  return { contains: search.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const };
}

export function createHotelRepository(prisma: PrismaClient) {
  return {
    amenities(search = '') {
      const filter = match(search);
      return prisma.amenity.findMany({
        where: search ? { OR: [{ name: filter }, { code: filter }] } : undefined,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: amenityFields,
        take: 100,
      });
    },
    list(query: HotelListQuery) {
      const { page, pageSize, destinationId, status, category, search, sortBy, sortDirection } =
        query;
      const filter = match(search ?? '');
      const where: Prisma.HotelWhereInput = {
        destinationId,
        status,
        category,
        ...(search
          ? {
              OR: [
                { name: filter },
                { slug: filter },
                { address: filter },
                { destination: { name: filter } },
              ],
            }
          : {}),
      };
      return prisma.$transaction(
        async (tx) => {
          const rows = await tx.hotel.findMany({
            where,
            select: hotelListFields,
            take: pageSize,
            skip: (page - 1) * pageSize,
            orderBy: [
              sortBy === 'starRating'
                ? { starRating: { sort: sortDirection, nulls: 'last' } }
                : { [sortBy]: sortDirection },
              { id: 'asc' },
            ],
          });
          const total = await tx.hotel.count({ where });
          const prices = await startingPrices(
            tx,
            rows.map(({ id }) => id),
          );
          return { rows, total, prices };
        },
        { isolationLevel: 'RepeatableRead' },
      );
    },
    read<T>(work: (tx: HotelTransaction) => Promise<T>) {
      return prisma.$transaction((tx) => work(operations(tx)), {
        isolationLevel: 'RepeatableRead',
      });
    },
    write<T>(work: (tx: HotelTransaction) => Promise<T>) {
      return prisma.$transaction((tx) => work(operations(tx)), {
        isolationLevel: 'Serializable',
        timeout: 12_000,
      });
    },
  };
}
export type HotelTransaction = ReturnType<typeof operations>;
export type HotelRepository = ReturnType<typeof createHotelRepository>;
