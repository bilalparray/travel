import type { PublicCatalogue, PublicListQuery } from '@tuktuk/shared';
import { HttpError } from '../../errors/http-error.js';
import type { PublicRepository } from './public.repository.js';

export function createPublicService(repository: PublicRepository) {
  return {
    settings: () => repository.settings(),
    home: () => repository.home(),
    list: (kind: PublicCatalogue, query: PublicListQuery) => repository.list(kind, query),
    async details(kind: PublicCatalogue, slug: string) {
      const item = await repository.details(kind, slug);
      if (!item)
        throw new HttpError(404, 'PUBLIC_NOT_FOUND', 'This catalogue page is unavailable.');
      return item;
    },
    sitemap: (kind: PublicCatalogue, after?: string) => repository.sitemap(kind, after),
  };
}
