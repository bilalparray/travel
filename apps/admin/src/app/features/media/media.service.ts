import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { MediaAssetDetails, MediaPage } from '@tuktuk/shared';
import { ADMIN_API } from '../../core/config/api';

@Injectable({ providedIn: 'root' })
export class MediaService {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(ADMIN_API)}/admin/media`;

  list(page: number, search: string, usage: string, sortDirection: 'asc' | 'desc') {
    return this.http.get<MediaPage>(this.url, {
      params: { page, sortDirection, ...(search ? { search } : {}), ...(usage ? { usage } : {}) },
    });
  }

  get(id: string) {
    return this.http.get<MediaAssetDetails>(`${this.url}/${encodeURIComponent(id)}`);
  }

  update(id: string, defaultAltText: string | null) {
    return this.http.patch<MediaAssetDetails>(`${this.url}/${encodeURIComponent(id)}`, {
      defaultAltText,
    });
  }

  remove(id: string, detach: boolean) {
    return this.http.delete<void>(`${this.url}/${encodeURIComponent(id)}`, {
      params: detach ? { detach: 'true' } : {},
    });
  }

  limits() {
    return this.http.get<{ maxFileBytes: number; maxBatchSize: number }>(this.url + '/limits');
  }

  upload(file: File) {
    const data = new FormData();
    data.set('image', file);
    return this.http.post<MediaAssetDetails>(this.url + '/upload', data, {
      observe: 'events',
      reportProgress: true,
    });
  }
  external(input: {url: string; mimeType: string; defaultAltText: string | null; width: number; height: number}) {
    return this.http.post<MediaAssetDetails>(this.url + '/external', input);
  }
}
