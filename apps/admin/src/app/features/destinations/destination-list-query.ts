import type { ParamMap } from '@angular/router';
import {
  DESTINATION_SORT_FIELDS,
  PublicationStatus,
  type DestinationListQuery,
} from '@tuktuk/shared';

function integer(value: string | null, max: number, fallback: number) {
  return value && /^[1-9][0-9]*$/.test(value) && Number(value) <= max ? Number(value) : fallback;
}

export function destinationListQuery(params: ParamMap): DestinationListQuery {
  return {
    page: integer(params.get('page'), 10_000_000, 1),
    pageSize: integer(params.get('pageSize'), 100, 20),
    search: params.get('search')?.trim().replaceAll('\0', '').slice(0, 180) || undefined,
    status: Object.values(PublicationStatus).find((value) => value === params.get('status')),
    sortBy: DESTINATION_SORT_FIELDS.find((value) => value === params.get('sortBy')) ?? 'name',
    sortDirection: params.get('sortDirection') === 'desc' ? 'desc' : 'asc',
  };
}
