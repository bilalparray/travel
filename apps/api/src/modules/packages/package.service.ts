import {
  generateDestinationSlug,
  PACKAGE_TRANSITIONS,
  PublicationStatus,
  type CreatePackageRequest,
  type PackageItineraryInput,
  type PackageListQuery,
  type PackagePage,
  type UpdatePackageRequest,
} from '@tuktuk/shared';
import { HttpError } from '../../errors/http-error.js';
import { Prisma } from '../../generated/prisma/client.js';
import { packageDetails, packageListItem, type PackageRow } from './package.dto.js';
import type { PackageRepository, PackageTransaction } from './package.repository.js';

const missing = () => new HttpError(404, 'PACKAGE_NOT_FOUND', 'Package not found.');
const invalid = (message: string) => new HttpError(400, 'PACKAGE_INVALID', message);
const conflict = (code: string, message: string) => new HttpError(409, code, message);

async function detail(tx: PackageTransaction, id: string) {
  const row = await tx.get(id);
  if (!row) throw missing();
  return packageDetails(row, row.galleryId ? await tx.gallery(row.galleryId) : null);
}

function priceAndLimits(fields: Partial<CreatePackageRequest>, previous?: PackageRow) {
  const startingPrice =
    fields.startingPrice === undefined
      ? (previous?.startingPrice?.toString() ?? null)
      : fields.startingPrice;
  const discountedPrice =
    fields.discountedPrice === undefined
      ? (previous?.discountedPrice?.toString() ?? null)
      : fields.discountedPrice;
  if (startingPrice === null && fields.currencyCode)
    throw invalid('A currency requires a starting price.');
  const currencyCode =
    startingPrice === null ? null : (fields.currencyCode ?? previous?.currencyCode ?? 'INR');
  if (
    discountedPrice !== null &&
    (startingPrice === null || new Prisma.Decimal(discountedPrice).gt(startingPrice))
  ) {
    throw invalid('A discounted price requires a starting price and cannot exceed it.');
  }
  const min = fields.minTravellers === undefined ? previous?.minTravellers : fields.minTravellers;
  const max = fields.maxTravellers === undefined ? previous?.maxTravellers : fields.maxTravellers;
  if (min != null && max != null && min > max)
    throw invalid('Minimum travellers cannot exceed maximum travellers.');
  return { startingPrice, discountedPrice, currencyCode };
}

async function validateSchedule(
  tx: PackageTransaction,
  data: {
    destinationIds: string[];
    days: PackageItineraryInput[];
    nights: number;
    published: boolean;
  },
  previous?: PackageRow,
) {
  const { destinationIds, days, nights, published } = data;
  const ids = new Set(destinationIds);
  const oldIds = new Set(previous?.itinerary.map(({ id }) => id));
  if (days.some((day) => day.id && !oldIds.has(day.id)))
    throw invalid('An itinerary day belongs to another package or no longer exists.');
  if (days.some(({ destinationId }) => destinationId && !ids.has(destinationId))) {
    throw invalid('Each itinerary destination must also be selected for the package.');
  }
  if (days.length > nights + 1)
    throw invalid('The itinerary cannot have more days than duration in nights plus one.');
  if (
    published &&
    (!destinationIds.length ||
      days.length !== nights + 1 ||
      days.some((day) => !day.title.trim() || !day.description.trim()))
  ) {
    throw conflict(
      'PACKAGE_NOT_READY',
      'Select a destination and complete one itinerary day per night plus the final day.',
    );
  }
  const destinations = destinationIds.length ? await tx.destinations(destinationIds) : [];
  if (destinations.length !== ids.size)
    throw invalid('One or more package destinations do not exist.');
  if (published && destinations.some(({ status }) => status !== PublicationStatus.PUBLISHED)) {
    throw conflict(
      'PACKAGE_DESTINATION_UNAVAILABLE',
      'Publish all selected destinations before publishing this package.',
    );
  }
}

export function createPackageService(repository: PackageRepository) {
  async function write<T>(operation: (tx: PackageTransaction) => Promise<T>) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await repository.write(operation);
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error;
        if (error.code === 'P2002')
          throw conflict(
            'PACKAGE_CONFLICT',
            'The package slug or a relationship is already in use.',
          );
        if (error.code === 'P2003')
          throw conflict(
            'PACKAGE_RELATION_CONFLICT',
            'A related record changed. Reload and try again.',
          );
        if (error.code === 'P2025') throw missing();
        if (error.code !== 'P2034') throw error;
        if (attempt >= 2)
          throw conflict('PACKAGE_CONCURRENT_CHANGE', 'The package changed. Reload and try again.');
      }
    }
  }

  return {
    async list(query: PackageListQuery): Promise<PackagePage> {
      const { rows, total } = await repository.list(query);
      return {
        items: rows.map(packageListItem),
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      };
    },
    get(id: string) {
      return repository.read((tx) => detail(tx, id));
    },
    create(input: CreatePackageRequest, actor: string) {
      return write(async (tx) => {
        const {
          destinationIds = [],
          itinerary = [],
          inclusions,
          exclusions,
          gallery,
          ...fields
        } = input;
        const slug = fields.slug ?? generateDestinationSlug(fields.name);
        if (!slug) throw invalid('Enter a slug using letters and numbers.');
        const pricing = priceAndLimits(fields);
        await validateSchedule(tx, {
          destinationIds,
          days: itinerary,
          nights: fields.durationNights,
          published: false,
        });
        const change = gallery && (await tx.prepareGallery(null, fields.name, gallery, actor));
        const { id } = await tx.create({
          ...fields,
          ...pricing,
          slug,
          galleryId: change?.galleryId,
        });
        await tx.saveDestinations(id, [], destinationIds);
        await tx.saveItinerary(id, [], itinerary);
        if (inclusions?.length) await tx.saveTerms(id, 'INCLUSION', inclusions);
        if (exclusions?.length) await tx.saveTerms(id, 'EXCLUSION', exclusions);
        await tx.audit(id, actor, 'CREATE');
        return detail(tx, id);
      });
    },
    update(id: string, input: UpdatePackageRequest, actor: string) {
      return write(async (tx) => {
        const current = await tx.get(id);
        if (!current) throw missing();
        const {
          expectedUpdatedAt,
          destinationIds,
          itinerary,
          inclusions,
          exclusions,
          gallery,
          ...fields
        } = input;
        if (current.updatedAt.toISOString() !== expectedUpdatedAt)
          throw conflict('PACKAGE_STALE', 'The package changed. Reload before saving.');
        if (current.publishedAt && fields.slug !== undefined && fields.slug !== current.slug) {
          throw conflict('PACKAGE_SLUG_LOCKED', 'The slug is fixed after first publication.');
        }
        const pricing = priceAndLimits(fields, current);
        const published = current.status === PublicationStatus.PUBLISHED;
        if (published || destinationIds || itinerary || fields.durationNights !== undefined) {
          await validateSchedule(
            tx,
            {
              destinationIds:
                destinationIds ?? current.destinations.map((link) => link.destinationId),
              days: itinerary ?? current.itinerary,
              nights: fields.durationNights ?? current.durationNights,
              published,
            },
            current,
          );
          if (
            published &&
            itinerary === undefined &&
            current.itinerary.some((day, i) => day.dayNumber !== i + 1)
          ) {
            throw conflict('PACKAGE_NOT_READY', 'The itinerary day numbers must be contiguous.');
          }
        }
        const change =
          gallery &&
          (await tx.prepareGallery(current.galleryId, fields.name ?? current.name, gallery, actor));
        await tx.update(id, {
          ...fields,
          ...pricing,
          ...(change ? { galleryId: change.galleryId } : {}),
          updatedAt: new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1)),
        });
        if (destinationIds) await tx.saveDestinations(id, current.destinations, destinationIds);
        if (itinerary) {
          await tx.saveItinerary(id, current.itinerary, itinerary);
        }
        if (inclusions) await tx.saveTerms(id, 'INCLUSION', inclusions);
        if (exclusions) await tx.saveTerms(id, 'EXCLUSION', exclusions);
        await change?.afterLink?.();
        await tx.audit(id, actor, 'UPDATE');
        return detail(tx, id);
      });
    },
    status(id: string, status: PublicationStatus, actor: string) {
      return write(async (tx) => {
        const current = await tx.get(id);
        if (!current) throw missing();
        if (!PACKAGE_TRANSITIONS[current.status].includes(status)) {
          throw conflict(
            'PACKAGE_INVALID_TRANSITION',
            'This publication transition is unavailable.',
          );
        }
        if (status === PublicationStatus.PUBLISHED) {
          priceAndLimits({}, current);
          if (!current.name.trim() || current.itinerary.some((day, i) => day.dayNumber !== i + 1)) {
            throw conflict(
              'PACKAGE_NOT_READY',
              'Enter a package name and use contiguous itinerary days.',
            );
          }
          await validateSchedule(
            tx,
            {
              destinationIds: current.destinations.map((link) => link.destinationId),
              days: current.itinerary,
              nights: current.durationNights,
              published: true,
            },
            current,
          );
        }
        await tx.update(id, {
          status,
          publishedAt:
            current.publishedAt ?? (status === PublicationStatus.PUBLISHED ? new Date() : null),
          updatedAt: new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1)),
        });
        await tx.audit(
          id,
          actor,
          { PUBLISHED: 'PUBLISH', DRAFT: 'STATUS_CHANGE', ARCHIVED: 'ARCHIVE' }[status],
        );
        return detail(tx, id);
      });
    },
  };
}
