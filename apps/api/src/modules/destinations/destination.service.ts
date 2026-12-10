import {
  DESTINATION_TRANSITIONS,
  generateDestinationSlug,
  PublicationStatus,
  type CreateDestinationRequest,
  type DestinationListQuery,
  type DestinationPage,
  type UpdateDestinationRequest,
} from '@tuktuk/shared';
import { HttpError } from '../../errors/http-error.js';
import { Prisma } from '../../generated/prisma/client.js';
import { details, listItem } from './destination.dto.js';
import type { DestinationRepository, DestinationTransaction } from './destination.repository.js';

const missing = () => new HttpError(404, 'DESTINATION_NOT_FOUND', 'Destination not found.');
const conflict = (code: string, message: string) => new HttpError(409, code, message);

export function createDestinationService(repository: DestinationRepository) {
  async function mutate<T>(work: (tx: DestinationTransaction) => Promise<T>) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await repository.transaction<T>(work);
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error;
        if (error.code === 'P2002')
          throw conflict('DESTINATION_SLUG_TAKEN', 'This destination slug is already in use.');
        if (error.code === 'P2025') throw missing();
        if (error.code === 'P2003')
          throw conflict('DESTINATION_RELATION_CONFLICT', 'A related record prevents this change.');
        if (error.code !== 'P2034') throw error;
        if (attempt >= 2)
          throw conflict('DESTINATION_CONCURRENT_CHANGE', 'The destination changed. Try again.');
      }
    }
  }

  return {
    async list(query: DestinationListQuery): Promise<DestinationPage> {
      const { rows, total } = await repository.list(query);
      return {
        items: rows.map(listItem),
        total,
        page: query.page,
        pageSize: query.pageSize,
        totalPages: Math.ceil(total / query.pageSize),
      };
    },
    async get(id: string) {
      const row = await repository.get(id);
      if (!row) throw missing();
      return details(row);
    },
    async gallery(id: string) {
      const row = await repository.get(id);
      if (!row) throw missing();
      return row.galleryId ? repository.getGallery(row.galleryId) : null;
    },
    create(input: CreateDestinationRequest, actor: string) {
      const slug = input.slug ?? generateDestinationSlug(input.name);
      if (!slug)
        throw new HttpError(
          400,
          'INVALID_INPUT',
          'Enter a slug using lowercase letters and numbers.',
        );
      return mutate(async (tx) => {
        const { gallery, ...fields } = input;
        const attachment = gallery && (await tx.prepareGallery(null, fields.name, gallery, actor));
        const row = await tx.create({
          ...fields,
          slug,
          ...(attachment ? { galleryId: attachment.galleryId } : {}),
        });
        await tx.audit(actor, row.id, 'CREATE');
        return details(row);
      });
    },
    update(id: string, input: UpdateDestinationRequest, actor: string) {
      return mutate(async (tx) => {
        const current = await tx.get(id);
        if (!current) throw missing();
        if (current.publishedAt && input.slug !== undefined && input.slug !== current.slug) {
          throw conflict('DESTINATION_SLUG_LOCKED', 'The slug is fixed after first publication.');
        }
        const { gallery, ...fields } = input;
        const attachment =
          gallery &&
          (await tx.prepareGallery(current.galleryId, fields.name ?? current.name, gallery, actor));
        const row = await tx.update(id, {
          ...fields,
          ...(attachment ? { galleryId: attachment.galleryId } : {}),
        });
        await attachment?.afterLink?.();
        await tx.audit(actor, id, 'UPDATE');
        return details(row);
      });
    },
    changeStatus(id: string, status: PublicationStatus, actor: string) {
      return mutate(async (tx) => {
        const current = await tx.get(id);
        if (!current) throw missing();
        if (!DESTINATION_TRANSITIONS[current.status].includes(status)) {
          throw conflict(
            'DESTINATION_INVALID_TRANSITION',
            'This publication transition is unavailable.',
          );
        }
        if (status === PublicationStatus.PUBLISHED) {
          if (!current.name.trim() || !/^[A-Z]{2}$/.test(current.countryCode)) {
            throw new HttpError(
              400,
              'DESTINATION_NOT_READY',
              'Enter a name and a valid country code before publishing.',
            );
          }
        } else if (await tx.hasPublishedDependents(id)) {
          throw conflict(
            'DESTINATION_IN_USE',
            'Unpublish related packages and hotels before changing this status.',
          );
        }
        const row = await tx.update(id, {
          status,
          publishedAt:
            current.publishedAt ?? (status === PublicationStatus.PUBLISHED ? new Date() : null),
        });
        const action = { PUBLISHED: 'PUBLISH', DRAFT: 'STATUS_CHANGE', ARCHIVED: 'ARCHIVE' }[
          status
        ];
        await tx.audit(actor, id, action);
        return details(row);
      });
    },
  };
}
