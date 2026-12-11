import type { BookingRequestDetails, CatalogueSnapshotV1, PublicBookingDetails } from '@tuktuk/shared';
import { HttpError } from '../../errors/http-error.js';
import { Prisma } from '../../generated/prisma/client.js';
import { packageVisible, hotelVisible, carVisible } from '../public-catalogue/public.repository.js';

export const bookingInvalid = (message: string) => new HttpError(400, 'BOOKING_INVALID', message);
const unavailable = () => new HttpError(409, 'SERVICE_UNAVAILABLE', 'The selected service is unavailable.');

export async function resolveBookingSlugs(
  tx: Prisma.TransactionClient, { slug, ...details }: PublicBookingDetails,
): Promise<BookingRequestDetails> {
  if (details.type === 'PACKAGE') {
    const service = await tx.tourPackage.findUnique({ where: { slug }, select: { id: true } });
    if (!service) throw unavailable();
    return { ...details, packageId: service.id };
  }
  if (details.type === 'HOTEL') {
    const { roomSlug, ...stay } = details;
    const hotel = await tx.hotel.findUnique({ where: { slug }, select: { id: true } });
    if (!hotel) throw unavailable();
    const room = roomSlug ? await tx.hotelRoomCategory.findUnique({
      where: { hotelId_slug: { hotelId: hotel.id, slug: roomSlug } }, select: { id: true },
    }) : null;
    if (roomSlug && !room) throw bookingInvalid('Select a published room category at this hotel.');
    return { ...stay, hotelId: hotel.id, roomCategoryId: room?.id };
  }
  const service = await tx.car.findUnique({ where: { slug }, select: { id: true } });
  if (!service) throw unavailable();
  return { ...details, carId: service.id };
}

type Price = CatalogueSnapshotV1['cataloguePrice'];
function price(amount: Prisma.Decimal | null, currencyCode: string | null, basis: NonNullable<Price>['basis']): Price {
  return amount && currencyCode ? { amount: amount.toFixed(2), currencyCode, basis } : null;
}

function checkTravellers(total: number, min: number | null, max: number | null) {
  if ((min !== null && total < min) || (max !== null && total > max))
    throw bookingInvalid('Traveller count is outside the package limits.');
}

type CatalogueResult = {
  snapshot: CatalogueSnapshotV1;
  estimated: Prisma.Decimal | null;
};

export async function bookingCatalogue(
  tx: Prisma.TransactionClient, details: BookingRequestDetails, confirmation = false,
): Promise<CatalogueResult> {
  if (details.type === 'PACKAGE') {
    await tx.$queryRaw`SELECT id FROM tour_packages WHERE id = ${details.packageId}::uuid FOR SHARE`;
    if (!confirmation) {
      await tx.$queryRaw`
        SELECT d.id FROM destinations d
        WHERE d.id IN (SELECT destination_id FROM package_destinations WHERE package_id = ${details.packageId}::uuid
          UNION SELECT destination_id FROM package_itinerary_days WHERE package_id = ${details.packageId}::uuid)
        ORDER BY d.id FOR SHARE`;
    }
    const row = await tx.tourPackage.findFirst({
      where: { id: details.packageId, ...(confirmation ? {} : packageVisible) },
    });
    if (!row) throw unavailable();
    checkTravellers(details.adultCount + details.childCount, row.minTravellers, row.maxTravellers);
    const cataloguePrice = price(row.startingPrice, row.currencyCode, row.pricingType);
    return {
      snapshot: { version: 1, name: row.name, slug: row.slug, cataloguePrice,
        durationNights: row.durationNights, minTravellers: row.minTravellers, maxTravellers: row.maxTravellers,
        description: row.summary || row.description,
        ...(row.discountedPrice ? { catalogueDiscountedPrice: row.discountedPrice.toFixed(2) } : {}) },
      estimated: cataloguePrice && row.pricingType === 'PER_GROUP' ? row.discountedPrice ?? row.startingPrice : null,
    };
  }
  if (details.type === 'HOTEL') {
    await tx.$queryRaw`SELECT id FROM hotels WHERE id = ${details.hotelId}::uuid FOR SHARE`;
    if (!confirmation)
      await tx.$queryRaw`SELECT d.id FROM destinations d JOIN hotels h ON h.destination_id = d.id
        WHERE h.id = ${details.hotelId}::uuid FOR SHARE OF d`;
    const row = await tx.hotel.findFirst({
      where: { id: details.hotelId, ...(confirmation ? {} : hotelVisible) },
    });
    if (!row) throw unavailable();
    const roomId = details.roomCategoryId;
    if (roomId)
      await tx.$queryRaw`SELECT id FROM hotel_room_categories WHERE id = ${roomId}::uuid FOR SHARE`;
    const room = roomId ? await tx.hotelRoomCategory.findFirst({
      where: { id: roomId, hotelId: row.id, status: 'PUBLISHED' },
    }) : null;
    if (roomId && !room) throw bookingInvalid('Select a published room category at this hotel.');
    if (room && details.adultCount + details.childCount > room.maxGuests * details.roomCount)
      throw bookingInvalid('Guest count exceeds room capacity.');
    const cataloguePrice = room ? price(room.nightlyPrice, room.currencyCode, 'PER_NIGHT') : null;
    const nights = (Date.parse(details.checkOutDate) - Date.parse(details.checkInDate)) / 86400000;
    const total = cataloguePrice ? new Prisma.Decimal(cataloguePrice.amount).mul(nights).mul(details.roomCount) : null;
    return {
      snapshot: { version: 1, name: row.name, slug: row.slug, cataloguePrice,
        description: row.description,
        ...(room ? { room: { name: room.name, maxGuests: room.maxGuests } } : {}) },
      estimated: total?.lt('1000000000000') ? total : null,
    };
  }

  await tx.$queryRaw`SELECT id FROM cars WHERE id = ${details.carId}::uuid FOR SHARE`;
  if (!confirmation)
    await tx.$queryRaw`SELECT c.id FROM vehicle_categories c JOIN cars v ON v.vehicle_category_id = c.id
      WHERE v.id = ${details.carId}::uuid FOR SHARE OF c`;
  const row = await tx.car.findFirst({ where: { id: details.carId, ...(confirmation ? {} : carVisible) } });
  if (!row) throw unavailable();
  if (details.passengerCount > row.seats) throw bookingInvalid('Passenger count exceeds vehicle capacity.');
  const cataloguePrice = row.pricingType === 'ON_REQUEST' ? null : price(row.startingPrice, row.currencyCode, row.pricingType);
  return {
    snapshot: { version: 1, name: row.name, slug: row.slug, cataloguePrice, seats: row.seats, description: row.description },
    estimated: null,
  };
}
