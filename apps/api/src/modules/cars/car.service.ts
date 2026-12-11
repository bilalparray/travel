import {
  CATALOGUE_TRANSITIONS,
  CarPricingType,
  PublicationStatus,
  generateDestinationSlug,
  type CarListQuery,
  type CarPage,
  type CreateCarRequest,
  type UpdateCarRequest,
} from '@tuktuk/shared';
import { HttpError } from '../../errors/http-error.js';
import { Prisma } from '../../generated/prisma/client.js';
import { carDetails, carItem, type CarRow } from './car.dto.js';
import type { CarRepository, CarTransaction } from './car.repository.js';

const missing = () => new HttpError(404, 'CAR_NOT_FOUND', 'Vehicle not found.');
const invalid = (message: string) => new HttpError(400, 'CAR_INVALID', message);
const conflict = (code: string, message: string) => new HttpError(409, code, message);
const revision = (row: CarRow) => new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1));
const actions = { PUBLISHED: 'PUBLISH', DRAFT: 'STATUS_CHANGE', ARCHIVED: 'ARCHIVE' } as const;

function priceFor(fields: Partial<CreateCarRequest>, status: PublicationStatus, current?: CarRow) {
  const pricingType = fields.pricingType ?? current?.pricingType ?? CarPricingType.ON_REQUEST;
  const onRequest = pricingType === CarPricingType.ON_REQUEST;
  const startingPrice =
    fields.startingPrice === undefined
      ? onRequest
        ? null
        : (current?.startingPrice?.toString() ?? null)
      : fields.startingPrice;
  if (onRequest && startingPrice !== null)
    throw invalid('Price on request cannot include a starting price.');
  if (startingPrice === null && fields.currencyCode)
    throw invalid('A currency requires a starting price.');
  if (!onRequest && status === PublicationStatus.PUBLISHED && startingPrice === null)
    throw conflict(
      'CAR_PRICE_REQUIRED',
      'Enter a starting price or choose Price on request before publishing.',
    );
  return {
    pricingType,
    startingPrice,
    currencyCode:
      startingPrice === null ? null : (fields.currencyCode ?? current?.currencyCode ?? 'INR'),
  };
}

async function validateCategory(tx: CarTransaction, id: string, publishing: boolean) {
  const category = await tx.category(id);
  if (!category) throw invalid('Choose an existing vehicle category.');
  if (publishing && category.status !== PublicationStatus.PUBLISHED)
    throw conflict(
      'CAR_CATEGORY_UNAVAILABLE',
      'Choose a published vehicle category before publishing.',
    );
}

async function currentCar(tx: CarTransaction, id: string) {
  const row = await tx.car(id);
  if (!row) throw missing();
  return row;
}

async function detail(tx: CarTransaction, id: string) {
  const row = await currentCar(tx, id);
  return carDetails(row, row.galleryId ? await tx.gallery(row.galleryId) : null);
}

export function createCarService(repository: CarRepository) {
  async function write<T>(work: (tx: CarTransaction) => Promise<T>) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await repository.write(work);
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error;
        if (error.code === 'P2002')
          throw conflict('CATALOGUE_DUPLICATE', 'This vehicle slug is already in use.');
        if (error.code === 'P2003')
          throw conflict(
            'CATALOGUE_RELATION_CONFLICT',
            'A related record changed. Reload and try again.',
          );
        if (error.code === 'P2025') throw missing();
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
    categories: () => repository.categories(),
    async list(query: CarListQuery): Promise<CarPage> {
      const { rows, total } = await repository.list(query);
      return {
        items: rows.map(carItem),
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      };
    },
    get: (id: string) => repository.read((tx) => detail(tx, id)),
    create(input: CreateCarRequest, actor: string) {
      return write(async (tx) => {
        const { gallery, ...fields } = input;
        const status = PublicationStatus.DRAFT;
        const slug = fields.slug ?? generateDestinationSlug(fields.name);
        if (!slug) throw invalid('Enter a slug using lowercase letters and numbers.');
        const price = priceFor(fields, status);
        await validateCategory(tx, fields.vehicleCategoryId, false);
        const change = gallery && (await tx.prepareGallery(null, fields.name, gallery, actor));
        const { id } = await tx.create({
          ...fields,
          ...price,
          slug,
          status,
          galleryId: change?.galleryId,
        });
        await change?.afterLink?.();
        await tx.audit(id, actor, 'CREATE');
        return detail(tx, id);
      });
    },
    update(id: string, input: UpdateCarRequest, actor: string) {
      return write(async (tx) => {
        const row = await currentCar(tx, id);
        const { expectedUpdatedAt, gallery, ...fields } = input;
        if (row.updatedAt.toISOString() !== expectedUpdatedAt)
          throw conflict('CATALOGUE_STALE', 'This record changed. Reload before saving.');
        if (row.publishedAt && fields.slug !== undefined && fields.slug !== row.slug)
          throw conflict('CATALOGUE_SLUG_LOCKED', 'The slug is fixed after first publication.');
        const price = priceFor(fields, row.status, row);
        if (fields.vehicleCategoryId || row.status === PublicationStatus.PUBLISHED)
          await validateCategory(
            tx,
            fields.vehicleCategoryId ?? row.vehicleCategory.id,
            row.status === PublicationStatus.PUBLISHED,
          );
        const change =
          gallery &&
          (await tx.prepareGallery(row.galleryId, fields.name ?? row.name, gallery, actor));
        await tx.update(id, {
          ...fields,
          ...price,
          ...(change && { galleryId: change.galleryId }),
          updatedAt: revision(row),
        });
        await change?.afterLink?.();
        await tx.audit(id, actor, 'UPDATE');
        return detail(tx, id);
      });
    },
    status(id: string, status: PublicationStatus, actor: string) {
      return write(async (tx) => {
        const row = await currentCar(tx, id);
        if (!CATALOGUE_TRANSITIONS[row.status].includes(status))
          throw conflict(
            'CATALOGUE_INVALID_TRANSITION',
            'This publication transition is unavailable.',
          );
        if (status === PublicationStatus.PUBLISHED) {
          await validateCategory(tx, row.vehicleCategory.id, true);
          if (![row.name, row.manufacturer, row.model].every((value) => value.trim()))
            throw invalid('Enter a vehicle name, manufacturer and model before publishing.');
          priceFor({}, status, row);
        }
        await tx.update(id, {
          status,
          publishedAt:
            row.publishedAt ?? (status === PublicationStatus.PUBLISHED ? new Date() : null),
          updatedAt: revision(row),
        });
        await tx.audit(id, actor, actions[status]);
        return detail(tx, id);
      });
    },
  };
}
