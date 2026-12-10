import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  ChangeDestinationStatusRequest,
  CreateDestinationRequest,
  DestinationDetails,
  GalleryDetails,
  DestinationListQuery,
  DestinationPage,
  UpdateDestinationRequest,
} from '@tuktuk/shared';
import { ADMIN_API } from '../../core/config/api';

@Injectable({ providedIn: 'root' })
export class DestinationService {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(ADMIN_API)}/admin/destinations`;

  list({ search, status, ...query }: DestinationListQuery) {
    return this.http.get<DestinationPage>(this.url, {
      params: { ...query, ...(search ? { search } : {}), ...(status ? { status } : {}) },
    });
  }

  get(id: string) {
    return this.http.get<DestinationDetails>(`${this.url}/${encodeURIComponent(id)}`);
  }

  gallery(id: string) {
    return this.http.get<GalleryDetails | null>(`${this.url}/${encodeURIComponent(id)}/gallery`);
  }

  create(body: CreateDestinationRequest) {
    return this.http.post<DestinationDetails>(this.url, body);
  }

  update(id: string, body: UpdateDestinationRequest) {
    return this.http.patch<DestinationDetails>(`${this.url}/${encodeURIComponent(id)}`, body);
  }

  changeStatus(id: string, body: ChangeDestinationStatusRequest) {
    return this.http.patch<DestinationDetails>(
      `${this.url}/${encodeURIComponent(id)}/status`,
      body,
    );
  }
}
