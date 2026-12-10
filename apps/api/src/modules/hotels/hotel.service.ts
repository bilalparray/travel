import {
  generateDestinationSlug,
  CATALOGUE_TRANSITIONS,
  PublicationStatus,
  type CreateHotelRequest,
  type CreateRoomCategoryRequest,
  type HotelListQuery,
  type HotelPageResult,
  type RoomCategoryPage,
  type UpdateHotelRequest,
  type UpdateRoomCategoryRequest,
} from '@tuktuk/shared';
import { HttpError } from '../../errors/http-error.js';
import { Prisma } from '../../generated/prisma/client.js';
import { hotelDetails, hotelItem, roomDetails, roomItem, type RoomRow } from './hotel.dto.js';
import type { HotelRepository, HotelTransaction } from './hotel.repository.js';

const missing = (room = false) =>
  new HttpError(
    404,
    room ? 'ROOM_NOT_FOUND' : 'HOTEL_NOT_FOUND',
    room ? 'Room category not found for this hotel.' : 'Hotel not found.',
  );
const conflict = (code: string, message: string) => new HttpError(409, code, message);
const invalid = (message: string) => new HttpError(400, 'HOTEL_INVALID', message);
const actions = { PUBLISHED: 'PUBLISH', DRAFT: 'STATUS_CHANGE', ARCHIVED: 'ARCHIVE' } as const;
const revision = (date: Date) => new Date(Math.max(Date.now(), date.getTime() + 1));

function slugFor(name: string, slug?: string) {
  const value = slug ?? generateDestinationSlug(name);
  if (!value) throw invalid('Enter a slug using lowercase letters and numbers.');
  return value;
}

function time(value: string | null | undefined) {
  return value ? new Date(`1970-01-01T${value.length === 5 ? value + ':00' : value}Z`) : value;
}

function nightlyPrice(fields: Partial<CreateRoomCategoryRequest>, current?: RoomRow) {
  const price =
    fields.nightlyPrice === undefined
      ? (current?.nightlyPrice?.toString() ?? null)
      : fields.nightlyPrice;
  if (price === null && fields.currencyCode) throw invalid('A currency requires a nightly price.');
  return {
    nightlyPrice: price,
    currencyCode: price === null ? null : (fields.currencyCode ?? current?.currencyCode ?? 'INR'),
  };
}

function editable(
  current: { updatedAt: Date; publishedAt: Date | null; slug: string },
  expected: string,
  slug?: string,
) {
  if (current.updatedAt.toISOString() !== expected)
    throw conflict('CATALOGUE_STALE', 'This record changed. Reload before saving.');
  if (current.publishedAt && slug !== undefined && slug !== current.slug)
    throw conflict('CATALOGUE_SLUG_LOCKED', 'The slug is fixed after first publication.');
}
function allowedTransition(current: PublicationStatus, next: PublicationStatus) {
  if (!CATALOGUE_TRANSITIONS[current].includes(next))
    throw conflict('CATALOGUE_INVALID_TRANSITION', 'This publication transition is unavailable.');
}

async function validateDestination(tx: HotelTransaction, id: string, publishing: boolean) {
  const destination = await tx.destination(id);
  if (!destination) throw invalid('Choose an existing destination.');
  if (publishing && destination.status !== PublicationStatus.PUBLISHED) {
    throw conflict(
      'HOTEL_DESTINATION_UNAVAILABLE',
      'Publish the destination before publishing this hotel.',
    );
  }
}
async function validateAmenities(tx: HotelTransaction, ids: string[]) {
  if (ids.length && (await tx.amenityCount(ids)) !== ids.length)
    throw invalid('One or more selected amenities do not exist.');
}
async function hotelDetail(tx: HotelTransaction, id: string) {
  const row = await tx.hotel(id);
  if (!row) throw missing();
  const prices = await tx.prices([id]);
  return hotelDetails(
    row,
    prices.get(id) ?? [],
    row.galleryId ? await tx.gallery(row.galleryId) : null,
  );
}
async function roomDetail(tx: HotelTransaction, hotelId: string, id: string) {
  const row = await tx.room(hotelId, id);
  if (!row) throw missing(true);
  return roomDetails(row, row.galleryId ? await tx.gallery(row.galleryId) : null);
}

export function createHotelService(repository: HotelRepository) {
  async function write<T>(work: (tx: HotelTransaction) => Promise<T>, room = false) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await repository.write(work);
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error;
        if (error.code === 'P2002')
          throw conflict(
            'CATALOGUE_DUPLICATE',
            room
              ? 'This room slug is already used by the hotel.'
              : 'This hotel slug is already in use.',
          );
        if (error.code === 'P2003')
          throw conflict(
            'CATALOGUE_RELATION_CONFLICT',
            'A related record changed. Reload and try again.',
          );
        if (error.code === 'P2025') throw missing(room);
        if (error.code !== 'P2034') throw error;
        if (attempt >= 2)
          throw conflict(
            'CATALOGUE_CONCURRENT_CHANGE',
            'The catalogue changed. Reload and try again.',
          );
      }
    }
  }

  return {
    amenities: (search?: string) => repository.amenities(search),
    async list(query: HotelListQuery): Promise<HotelPageResult> {
      const { rows, total, prices } = await repository.list(query);
      return {
        items: rows.map((row) => hotelItem(row, prices.get(row.id) ?? [])),
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      };
    },
    get: (id: string) => repository.read((tx) => hotelDetail(tx, id)),
    create(input: CreateHotelRequest, actor: string) {
      return write(async (tx) => {
        const { amenityIds = [], gallery, checkInTime, checkOutTime, ...fields } = input;
        const slug = slugFor(fields.name, fields.slug);
        await validateDestination(tx, fields.destinationId, false);
        await validateAmenities(tx, amenityIds);
        const change = gallery && (await tx.prepareGallery(null, fields.name, gallery, actor));
        const { id } = await tx.createHotel({
          ...fields,
          slug,
          checkInTime: time(checkInTime),
          checkOutTime: time(checkOutTime),
          galleryId: change?.galleryId,
        });
        await tx.saveAmenities(id, [], amenityIds);
        await tx.audit('HOTEL', id, actor, 'CREATE');
        return hotelDetail(tx, id);
      });
    },
    update(id: string, input: UpdateHotelRequest, actor: string) {
      return write(async (tx) => {
        const row = await tx.hotel(id);
        if (!row) throw missing();
        const { expectedUpdatedAt, amenityIds, gallery, checkInTime, checkOutTime, ...fields } =
          input;
        editable(row, expectedUpdatedAt, fields.slug);
        if (fields.destinationId || row.status === PublicationStatus.PUBLISHED) {
          await validateDestination(
            tx,
            fields.destinationId ?? row.destination.id,
            row.status === PublicationStatus.PUBLISHED,
          );
        }
        if (amenityIds) await validateAmenities(tx, amenityIds);
        const change =
          gallery &&
          (await tx.prepareGallery(row.galleryId, fields.name ?? row.name, gallery, actor));
        await tx.updateHotel(id, {
          ...fields,
          checkInTime: time(checkInTime),
          checkOutTime: time(checkOutTime),
          ...(change ? { galleryId: change.galleryId } : {}),
          updatedAt: revision(row.updatedAt),
        });
        if (amenityIds)
          await tx.saveAmenities(
            id,
            row.amenities.map(({ amenity }) => amenity.id),
            amenityIds,
          );
        await change?.afterLink?.();
        await tx.audit('HOTEL', id, actor, 'UPDATE');
        return hotelDetail(tx, id);
      });
    },
    status(id: string, status: PublicationStatus, actor: string) {
      return write(async (tx) => {
        const row = await tx.hotel(id);
        if (!row) throw missing();
        allowedTransition(row.status, status);
        if (status === PublicationStatus.PUBLISHED) {
          if (!row.name.trim())
            throw conflict('HOTEL_NOT_READY', 'Enter a hotel name before publishing.');
          await validateDestination(tx, row.destination.id, true);
        } else if (await tx.publishedRoom(id)) {
          throw conflict(
            'HOTEL_PUBLISHED_ROOMS',
            'Unpublish or archive the published room categories first.',
          );
        }
        await tx.updateHotel(id, {
          status,
          updatedAt: revision(row.updatedAt),
          publishedAt:
            row.publishedAt ?? (status === PublicationStatus.PUBLISHED ? new Date() : null),
        });
        await tx.audit('HOTEL', id, actor, actions[status]);
        return hotelDetail(tx, id);
      });
    },
    rooms(hotelId: string, page: number, pageSize: number): Promise<RoomCategoryPage> {
      return repository.read(async (tx) => {
        if (!(await tx.hotelIdentity(hotelId))) throw missing();
        const { rows, total } = await tx.rooms(hotelId, page, pageSize);
        return {
          items: rows.map(roomItem),
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
        };
      });
    },
    getRoom: (hotelId: string, id: string) => repository.read((tx) => roomDetail(tx, hotelId, id)),
    createRoom(hotelId: string, input: CreateRoomCategoryRequest, actor: string) {
      return write(async (tx) => {
        if (!(await tx.hotelIdentity(hotelId))) throw missing();
        const { gallery, ...fields } = input;
        const pricing = nightlyPrice(fields);
        const slug = slugFor(fields.name, fields.slug);
        const change = gallery && (await tx.prepareGallery(null, fields.name, gallery, actor));
        const { id } = await tx.createRoom({
          ...fields,
          ...pricing,
          hotelId,
          slug,
          galleryId: change?.galleryId,
        });
        await tx.audit('ROOM_CATEGORY', id, actor, 'CREATE');
        return roomDetail(tx, hotelId, id);
      }, true);
    },
    updateRoom(hotelId: string, id: string, input: UpdateRoomCategoryRequest, actor: string) {
      return write(async (tx) => {
        const row = await tx.room(hotelId, id);
        if (!row) throw missing(true);
        const { expectedUpdatedAt, gallery, ...fields } = input;
        editable(row, expectedUpdatedAt, fields.slug);
        const pricing = nightlyPrice(fields, row);
        const change =
          gallery &&
          (await tx.prepareGallery(row.galleryId, fields.name ?? row.name, gallery, actor));
        await tx.updateRoom(hotelId, id, {
          ...fields,
          ...pricing,
          ...(change ? { galleryId: change.galleryId } : {}),
          updatedAt: revision(row.updatedAt),
        });
        await change?.afterLink?.();
        await tx.audit('ROOM_CATEGORY', id, actor, 'UPDATE');
        return roomDetail(tx, hotelId, id);
      }, true);
    },
    roomStatus(hotelId: string, id: string, status: PublicationStatus, actor: string) {
      return write(async (tx) => {
        const row = await tx.room(hotelId, id);
        if (!row) throw missing(true);
        allowedTransition(row.status, status);
        if (status === PublicationStatus.PUBLISHED) {
          if (!row.name.trim())
            throw conflict('ROOM_NOT_READY', 'Enter a room category name before publishing.');
          const hotel = await tx.hotelIdentity(hotelId);
          if (!hotel || hotel.status !== PublicationStatus.PUBLISHED) {
            throw conflict(
              'ROOM_HOTEL_UNAVAILABLE',
              'Publish the hotel before publishing a room category.',
            );
          }
          await validateDestination(tx, hotel.destinationId, true);
        }
        await tx.updateRoom(hotelId, id, {
          status,
          updatedAt: revision(row.updatedAt),
          publishedAt:
            row.publishedAt ?? (status === PublicationStatus.PUBLISHED ? new Date() : null),
        });
        await tx.audit('ROOM_CATEGORY', id, actor, actions[status]);
        return roomDetail(tx, hotelId, id);
      }, true);
    },
  };
}
