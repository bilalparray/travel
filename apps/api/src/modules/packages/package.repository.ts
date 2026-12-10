import type { GalleryChange, PackageItineraryInput, PackageListQuery } from '@tuktuk/shared';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { getGallery, prepareGalleryChange } from '../media/gallery.repository.js';
import { packageDetailFields, packageListFields, type PackageRow } from './package.dto.js';

function temporaryPositions(used: number[], lastTarget: number, count: number) {
  const occupied = new Set(used);
  const positions: number[] = [];
  for (let position = lastTarget + 1; positions.length < count; position++) {
    if (!occupied.has(position)) positions.push(position);
  }
  return positions;
}

function operations(db: Prisma.TransactionClient) {
  return {
    get(id: string) {
      return db.tourPackage.findUnique({ where: { id }, select: packageDetailFields });
    },
    gallery(id: string) {
      return getGallery(db, id);
    },
    prepareGallery(currentId: string | null, name: string, input: GalleryChange, actor: string) {
      return prepareGalleryChange(db, currentId, name, input, actor);
    },
    create(data: Prisma.TourPackageUncheckedCreateInput) {
      return db.tourPackage.create({ data, select: { id: true } });
    },
    update(id: string, data: Prisma.TourPackageUncheckedUpdateInput) {
      return db.tourPackage.update({ where: { id }, data, select: { id: true } });
    },
    destinations(ids: string[]) {
      return db.destination.findMany({
        where: { id: { in: ids } },
        select: { id: true, status: true },
      });
    },
    async saveDestinations(packageId: string, old: PackageRow['destinations'], ids: string[]) {
      const desired = new Map(ids.map((id, position) => [id, position]));
      const previous = new Map(old.map((link) => [link.destinationId, link]));
      const removed = old.filter((link) => !desired.has(link.destinationId)).map((link) => link.id);
      if (removed.length)
        await db.packageDestination.deleteMany({ where: { packageId, id: { in: removed } } });
      const moved = old.filter(
        (link) =>
          desired.has(link.destinationId) && desired.get(link.destinationId) !== link.position,
      );
      if (moved.length) {
        const temp = temporaryPositions(
          old.map((link) => link.position),
          ids.length - 1,
          moved.length,
        );
        await db.$executeRaw`UPDATE package_destinations AS d SET position = v.position
          FROM (VALUES ${Prisma.join(moved.map((link, i) => Prisma.sql`(${link.id}::uuid, ${temp[i]}::int)`))}) AS v(id, position)
          WHERE d.id = v.id AND d.package_id = ${packageId}::uuid`;
        await db.$executeRaw`UPDATE package_destinations AS d SET position = v.position, updated_at = now()
          FROM (VALUES ${Prisma.join(moved.map((link) => Prisma.sql`(${link.id}::uuid, ${desired.get(link.destinationId)}::int)`))}) AS v(id, position)
          WHERE d.id = v.id AND d.package_id = ${packageId}::uuid`;
      }
      const added = ids.flatMap((destinationId, position) =>
        previous.has(destinationId) ? [] : [{ packageId, destinationId, position }],
      );
      if (added.length) await db.packageDestination.createMany({ data: added });
    },
    async saveItinerary(
      packageId: string,
      old: PackageRow['itinerary'],
      days: PackageItineraryInput[],
    ) {
      const previous = new Map(old.map((day) => [day.id, day]));
      const kept = new Set(days.map((day) => day.id));
      const removed = old.filter((day) => !kept.has(day.id)).map((day) => day.id);
      if (removed.length)
        await db.packageItineraryDay.deleteMany({ where: { packageId, id: { in: removed } } });
      const desired = days.map((day, index) => ({ ...day, dayNumber: index + 1 }));
      const moved = desired.filter(
        (day) => day.id && previous.get(day.id)?.dayNumber !== day.dayNumber,
      );
      if (moved.length) {
        const temp = temporaryPositions(
          old.map((day) => day.dayNumber),
          days.length,
          moved.length,
        );
        await db.$executeRaw`UPDATE package_itinerary_days AS d SET day_number = v.day_number
          FROM (VALUES ${Prisma.join(moved.map((day, i) => Prisma.sql`(${day.id}::uuid, ${temp[i]}::int)`))}) AS v(id, day_number)
          WHERE d.id = v.id AND d.package_id = ${packageId}::uuid`;
      }
      const changed = desired.filter((day) => {
        const original = day.id && previous.get(day.id);
        return (
          original &&
          (original.dayNumber !== day.dayNumber ||
            original.title !== day.title ||
            original.description !== day.description ||
            original.destinationId !== day.destinationId)
        );
      });
      if (changed.length) {
        await db.$executeRaw`UPDATE package_itinerary_days AS d
          SET day_number = v.day_number, title = v.title, description = v.description,
            destination_id = v.destination_id, updated_at = now()
          FROM (VALUES ${Prisma.join(
            changed.map(
              (day) => Prisma.sql`(${day.id}::uuid,
            ${day.dayNumber}::int, ${day.title}::text, ${day.description}::text, ${day.destinationId}::uuid)`,
            ),
          )})
            AS v(id, day_number, title, description, destination_id)
          WHERE d.id = v.id AND d.package_id = ${packageId}::uuid`;
      }
      const added = desired
        .filter((day) => !day.id)
        .map(({ title, description, destinationId, dayNumber }) => ({
          packageId,
          title,
          description,
          destinationId,
          dayNumber,
        }));
      if (added.length) await db.packageItineraryDay.createMany({ data: added });
    },
    async saveTerms(packageId: string, kind: 'INCLUSION' | 'EXCLUSION', terms: string[]) {
      await db.packageTerm.deleteMany({ where: { packageId, kind } });
      if (terms.length) {
        await db.packageTerm.createMany({
          data: terms.map((description, position) => ({ packageId, kind, description, position })),
        });
      }
    },
    audit(entityId: string, actorAdminId: string, action: string) {
      return db.auditLog.create({
        data: { entityId, actorAdminId, entityType: 'TOUR_PACKAGE', action },
      });
    },
  };
}

export function createPackageRepository(prisma: PrismaClient) {
  return {
    async list(query: PackageListQuery) {
      const { page, pageSize, search, status, destinationId, sortBy, sortDirection } = query;
      const match = { contains: search?.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const };
      const where: Prisma.TourPackageWhereInput = {
        status,
        ...(destinationId ? { destinations: { some: { destinationId } } } : {}),
        ...(search ? { OR: [{ name: match }, { slug: match }, { summary: match }] } : {}),
      };
      const [rows, total] = await prisma.$transaction(
        [
          prisma.tourPackage.findMany({
            where,
            select: packageListFields,
            skip: (page - 1) * pageSize,
            take: pageSize,
            orderBy: [
              sortBy === 'startingPrice'
                ? { startingPrice: { sort: sortDirection, nulls: 'last' } }
                : { [sortBy]: sortDirection },
              { id: 'asc' },
            ],
          }),
          prisma.tourPackage.count({ where }),
        ],
        { isolationLevel: 'RepeatableRead' },
      );
      return { rows, total };
    },
    read<T>(run: (tx: PackageTransaction) => Promise<T>) {
      return prisma.$transaction((tx) => run(operations(tx)), { isolationLevel: 'RepeatableRead' });
    },
    write<T>(run: (tx: PackageTransaction) => Promise<T>) {
      return prisma.$transaction((tx) => run(operations(tx)), {
        isolationLevel: 'Serializable',
        timeout: 12_000,
      });
    },
  };
}

export type PackageTransaction = ReturnType<typeof operations>;
export type PackageRepository = ReturnType<typeof createPackageRepository>;
