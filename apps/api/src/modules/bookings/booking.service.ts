import { randomBytes } from 'node:crypto';
import { BOOKING_STATUS_TRANSITIONS, bookingCalendarDate, type AdminBookingCreate, type BookingDetail,
  type BookingHistoryItem, type BookingListItem, type BookingPage, type BookingStatus,
  type BookingStatusUpdate, type BookingUpdate, type ConfirmBookingRequest,
  type PublicBookingRequest, type PublicBookingReceipt } from '@tuktuk/shared';
import { HttpError } from '../../errors/http-error.js';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import type { z } from 'zod';
import { bookingCatalogue, bookingInvalid, resolveBookingSlugs } from './booking.catalogue.js';
import type { bookingFiltersSchema } from './booking.validation.js';

const serviceRelations = { packageDetails: true, hotelDetails: true, carDetails: true } as const;
const historyInclude = { changedByAdmin: { select: { displayName: true } } } as const;
const detailRelations = {
  ...serviceRelations,
  confirmedBy: { select: { displayName: true } },
  statusHistory: { orderBy: { sequence: 'asc' }, include: historyInclude },
} as const;
type Row = Prisma.BookingGetPayload<{ include: typeof serviceRelations }>;
type FullRow = Prisma.BookingGetPayload<{ include: typeof detailRelations }>;

const missing = () => new HttpError(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
const changed = () => new HttpError(409, 'BOOKING_CONFLICT', 'Booking changed or this action is unavailable. Reload before continuing.');
const date = (value: Date) => value.toISOString().slice(0, 10);
const instant = (value: Date | null) => value?.toISOString() ?? null;
const day = (value: string) => new Date(value + 'T00:00:00Z');

function original(row: Row): { original: BookingDetail['original']; catalogue: BookingDetail['catalogue'] } {
  const { packageDetails: tour, hotelDetails: hotel, carDetails: car } = row;
  if (tour) return {
    original: { type: 'PACKAGE', packageId: tour.packageId, departureDate: date(tour.departureDate),
      adultCount: tour.adultCount, childCount: tour.childCount },
    catalogue: tour.catalogueSnapshot as unknown as BookingDetail['catalogue'],
  };
  if (hotel) return {
    original: { type: 'HOTEL', hotelId: hotel.hotelId, roomCategoryId: hotel.roomCategoryId ?? undefined,
      checkInDate: date(hotel.checkInDate), checkOutDate: date(hotel.checkOutDate), roomCount: hotel.roomCount,
      adultCount: hotel.adultCount, childCount: hotel.childCount },
    catalogue: hotel.catalogueSnapshot as unknown as BookingDetail['catalogue'],
  };
  if (car) return {
    original: { type: 'CAR', carId: car.carId, tripType: car.tripType, pickupAt: car.pickupAt.toISOString(),
      returnAt: instant(car.returnAt), travelTimezone: car.travelTimezone, pickupLocation: car.pickupLocation,
      dropoffLocation: car.dropoffLocation, passengerCount: car.passengerCount },
    catalogue: car.catalogueSnapshot as unknown as BookingDetail['catalogue'],
  };
  throw new Error('Booking detail is missing.');
}

function summary(row: Row): BookingListItem {
  const { original: travel, catalogue } = original(row);
  return {
    id: row.id, reference: row.reference, type: row.type, status: row.status, source: row.source,
    createdAt: row.createdAt.toISOString(), confirmedAt: instant(row.confirmedAt),
    estimatedAmount: row.estimatedAmount?.toFixed(2) ?? null, agreedAmount: row.agreedAmount?.toFixed(2) ?? null,
    currencyCode: row.currencyCode, customerName: row.contactName, serviceName: catalogue.name,
    travelStart: travel.type === 'PACKAGE' ? travel.departureDate : travel.type === 'HOTEL' ? travel.checkInDate
      : bookingCalendarDate(travel.travelTimezone, new Date(travel.pickupAt)),
    travelEnd: travel.type === 'HOTEL' ? travel.checkOutDate : travel.type === 'CAR' && travel.returnAt
      ? bookingCalendarDate(travel.travelTimezone, new Date(travel.returnAt)) : null,
  };
}

function historyItem(event: FullRow['statusHistory'][number]): BookingHistoryItem {
  return { sequence: event.sequence, fromStatus: event.fromStatus, toStatus: event.toStatus,
    actor: event.changedByAdmin?.displayName ?? null, reason: event.reason, createdAt: event.createdAt.toISOString() };
}

async function detail(db: Prisma.TransactionClient, id: string): Promise<BookingDetail> {
  const row = await db.booking.findUnique({ where: { id }, include: detailRelations });
  if (!row) throw missing();
  return {
    ...summary(row), ...original(row), updatedAt: row.updatedAt.toISOString(),
    contact: { name: row.contactName, email: row.contactEmail, phone: row.contactPhone },
    requestNotes: row.requestNotes, internalAdminNotes: row.internalAdminNotes,
    confirmedBy: row.confirmedBy?.displayName ?? null, anonymizedAt: instant(row.anonymizedAt),
    confirmedDetails: row.confirmedDetails as BookingDetail['confirmedDetails'],
    history: row.statusHistory.map(historyItem),
  };
}

export function createBookingService(db: PrismaClient) {
  async function transaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>, creating = false): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await db.$transaction(async (tx) => {
          await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
          return work(tx);
        }, { isolationLevel: 'ReadCommitted' });
      } catch (error) {
        const retry = error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === 'P2034' || (creating && error.code === 'P2002') ||
            (error.code === 'P2010' && ['40001', '40P01'].includes(String(error.meta?.['code']))));
        if (!retry) throw error;
        if (attempt >= 3) throw changed();
      }
    }
  }

  async function audit(tx: Prisma.TransactionClient, id: string, action: 'CREATE' | 'UPDATE' | 'STATUS_CHANGE', actor?: string) {
    await tx.auditLog.create({ data: { action, entityType: 'BOOKING', entityId: id, actorAdminId: actor } });
  }

  async function create(input: PublicBookingRequest | AdminBookingCreate, actor?: string) {
    return transaction(async (tx) => {
      const assisted = 'source' in input ? input : undefined;
      const settings = await tx.agencySettings.findUnique({ where: { singleton: true } });
      const timezone = settings?.defaultTimezone ?? 'Asia/Kolkata';
      const { contact } = input;
      const details = 'source' in input ? input.details : await resolveBookingSlugs(tx, input.details);
      const today = bookingCalendarDate(timezone);
      if (details.type === 'CAR') {
        if (details.travelTimezone !== timezone || Date.parse(details.pickupAt) < Date.now())
          throw bookingInvalid('Choose a future pickup time in the agency timezone.');
      } else if ((details.type === 'HOTEL' ? details.checkInDate : details.departureDate) < today) {
        throw bookingInvalid('Choose today or a future travel date.');
      }
      const { snapshot, estimated } = await bookingCatalogue(tx, details);
      const catalogueSnapshot = { ...snapshot,
        cataloguePrice: snapshot.cataloguePrice ? { ...snapshot.cataloguePrice } : null,
      } satisfies Prisma.InputJsonObject;
      let customerId = assisted?.existingCustomerId;
      if (customerId) {
        await tx.$queryRaw`SELECT id FROM customers WHERE id = ${customerId}::uuid FOR SHARE`;
        const customer = await tx.customer.findFirst({ where: { id: customerId, archivedAt: null, anonymizedAt: null } });
        if (!customer) throw bookingInvalid('Select an active customer record.');
      } else {
        const customer = await tx.customer.create({ data: { fullName: contact.name, phone: contact.phone, email: contact.email } });
        customerId = customer.id;
      }
      const detailData: Prisma.BookingCreateInput = {
        reference: 'TT-' + randomBytes(10).toString('hex').toUpperCase(),
        type: details.type,
        source: assisted?.source ?? 'WEBSITE',
        customer: { connect: { id: customerId } },
        ...(actor ? { createdByAdmin: { connect: { id: actor } } } : {}),
        contactName: contact.name, contactPhone: contact.phone, contactEmail: contact.email,
        requestNotes: input.requestNotes || null, estimatedAmount: estimated,
        currencyCode: estimated ? snapshot.cataloguePrice?.currencyCode : null,
      };
      if (details.type === 'PACKAGE') {
        const { packageId, departureDate, adultCount, childCount } = details;
        detailData.packageDetails = { create: { packageId, departureDate: day(departureDate), adultCount, childCount, catalogueSnapshot } };
      } else if (details.type === 'HOTEL') {
        const { hotelId, roomCategoryId, checkInDate, checkOutDate, roomCount, adultCount, childCount } = details;
        detailData.hotelDetails = { create: { hotelId, roomCategoryId, checkInDate: day(checkInDate), checkOutDate: day(checkOutDate),
          roomCount, adultCount, childCount, catalogueSnapshot } };
      } else {
        const { carId, tripType, pickupAt, returnAt, travelTimezone, pickupLocation, dropoffLocation, passengerCount } = details;
        detailData.carDetails = { create: { carId, tripType, pickupAt: new Date(pickupAt), returnAt: returnAt ? new Date(returnAt) : null,
          travelTimezone, pickupLocation, dropoffLocation, passengerCount, catalogueSnapshot } };
      }
      const booking = await tx.booking.create({ data: detailData, select: { id: true, reference: true, type: true } });
      await audit(tx, booking.id, 'CREATE', actor);
      return booking;
    }, true);
  }

  async function lock(tx: Prisma.TransactionClient, id: string, updatedAt: string) {
    await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.booking.findUnique({ where: { id }, include: serviceRelations });
    if (!row) throw missing();
    if (row.anonymizedAt || row.updatedAt.getTime() !== Date.parse(updatedAt)) throw changed();
    return row;
  }

  async function transition(tx: Prisma.TransactionClient, row: Row, status: BookingStatus, actor: string, reason?: string) {
    const history = await tx.bookingStatusHistory.findFirst({
      where: { bookingId: row.id }, orderBy: { sequence: 'desc' }, select: { sequence: true },
    });
    if (!history) throw changed();
    await tx.bookingStatusHistory.create({ data: { bookingId: row.id, sequence: history.sequence + 1,
      fromStatus: row.status, toStatus: status, changedByAdminId: actor, reason } });
    await tx.$executeRaw`UPDATE bookings SET updated_at = GREATEST(updated_at, ${row.updatedAt}::timestamptz + interval '1 millisecond')
      WHERE id = ${row.id}::uuid`;
    await audit(tx, row.id, 'STATUS_CHANGE', actor);
    return detail(tx, row.id);
  }

  function verifyTransition(row: Row, toStatus: BookingStatus) {
    const allowed: readonly BookingStatus[] = BOOKING_STATUS_TRANSITIONS[row.status];
    if (!allowed.includes(toStatus)) throw changed();
  }

  return {
    async track(reference: string, phone: string) {
      const booking = await db.booking.findFirst({
        where: { reference, contactPhone: phone, anonymizedAt: null },
        select: { status: true },
      });
      if (!booking) throw new HttpError(404, 'BOOKING_TRACKING_NO_MATCH', 'No booking matches that reference and mobile number.');
      return booking;
    },
    async submit(input: PublicBookingRequest): Promise<PublicBookingReceipt> {
      const { reference, type } = await create(input);
      return { reference, type, status: 'PENDING', message: 'Request received. The agency will review availability and pricing.' };
    },
    async create(input: AdminBookingCreate, actor: string) {
      const booking = await create(input, actor);
      return transaction((tx) => detail(tx, booking.id));
    },
    detail: (id: string) => transaction((tx) => detail(tx, id)),
    history(id: string) {
      return transaction(async (tx) => {
        const row = await tx.booking.findUnique({ where: { id }, select: { statusHistory: detailRelations.statusHistory } });
        if (!row) throw missing();
        return row.statusHistory.map(historyItem);
      });
    },
    async list(filters: z.output<typeof bookingFiltersSchema>): Promise<BookingPage> {
      const { page, pageSize, search, type, status, from, to, sort, direction } = filters;
      const end = to ? day(to) : undefined;
      if (end) end.setUTCDate(end.getUTCDate() + 1);
      const literal = search?.replace(/[\\%_]/g, '\\$&');
      const where: Prisma.BookingWhereInput = {
        type, status, createdAt: { gte: from ? day(from) : undefined, lt: end },
        ...(literal ? { OR: [
          { reference: { contains: literal, mode: 'insensitive' } },
          { contactName: { contains: literal, mode: 'insensitive' } },
          { contactEmail: { contains: literal, mode: 'insensitive' } },
          { contactPhone: { contains: literal } },
        ] } : {}),
      };
      const { total, rows } = await db.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
        const total = await tx.booking.count({ where });
        const rows = await tx.booking.findMany({ where, include: serviceRelations, skip: (page - 1) * pageSize,
          take: pageSize, orderBy: [{ [sort]: direction }, { id: 'asc' }] });
        return { total, rows };
      }, { isolationLevel: 'RepeatableRead' });
      return { total, items: rows.map(summary), page, pageSize };
    },
    update(id: string, input: BookingUpdate, actor: string) {
      return transaction(async (tx) => {
        const row = await lock(tx, id, input.updatedAt);
        if (BOOKING_STATUS_TRANSITIONS[row.status].length === 0) throw changed();
        await tx.booking.update({ where: { id }, data: { internalAdminNotes: input.internalAdminNotes || null,
          updatedAt: new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1)) } });
        await audit(tx, id, 'UPDATE', actor);
        return detail(tx, id);
      });
    },
    status(id: string, input: BookingStatusUpdate, actor: string) {
      return transaction(async (tx) => {
        const row = await lock(tx, id, input.updatedAt);
        verifyTransition(row, input.toStatus);
        const operationalReasons = ['Availability', 'Customer withdrew', 'Agency decision', 'Unable to reach customer'];
        if (input.reason && !operationalReasons.includes(input.reason)) throw bookingInvalid('Select an operational reason.');
        return transition(tx, row, input.toStatus, actor, input.reason);
      });
    },
    confirm(id: string, input: ConfirmBookingRequest, actor: string) {
      return transaction(async (tx) => {
        const row = await lock(tx, id, input.updatedAt);
        verifyTransition(row, 'CONFIRMED');
        const details = { ...input.details };
        if (details.type === 'PACKAGE' && details.packageId !== row.packageDetails?.packageId ||
            details.type === 'HOTEL' && details.hotelId !== row.hotelDetails?.hotelId ||
            details.type === 'CAR' && details.carId !== row.carDetails?.carId)
          throw bookingInvalid('Confirmation must retain the original service.');
        if (details.type === 'HOTEL' && row.hotelDetails?.roomCategoryId && !details.roomCategoryId)
          throw bookingInvalid('Select the final room category.');
        const catalogue = await bookingCatalogue(tx, details, true);
        if (details.type === 'HOTEL') {
          delete details.roomCategoryName;
          if (catalogue.snapshot.room) details.roomCategoryName = catalogue.snapshot.room.name;
        }
        const settings = await tx.agencySettings.findUnique({ where: { singleton: true } });
        const currency = row.currencyCode ?? original(row).catalogue.cataloguePrice?.currencyCode ?? settings?.defaultCurrency ?? 'INR';
        if (input.agreed.currencyCode !== currency) throw bookingInvalid('Use the booking currency.');
        await tx.booking.update({ where: { id }, data: { confirmedDetails: details,
          agreedAmount: new Prisma.Decimal(input.agreed.amount), currencyCode: currency } });
        return transition(tx, row, 'CONFIRMED', actor);
      });
    },
  };
}

export type BookingService = ReturnType<typeof createBookingService>;
