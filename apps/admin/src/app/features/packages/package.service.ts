import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  CreatePackageRequest,
  PackageDetails,
  PackageListQuery,
  PackagePage,
  PackageStatusRequest,
  UpdatePackageRequest,
} from '@tuktuk/shared';
import { ADMIN_API } from '../../core/config/api';

@Injectable({ providedIn: 'root' })
export class PackageService {
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(ADMIN_API)}/admin/packages`;

  list({ search, status, destinationId, ...query }: PackageListQuery) {
    return this.http.get<PackagePage>(this.base, {
      params: {
        ...query,
        ...(search ? { search } : {}),
        ...(status ? { status } : {}),
        ...(destinationId ? { destinationId } : {}),
      },
    });
  }
  get(id: string) {
    return this.http.get<PackageDetails>(this.url(id));
  }
  create(body: CreatePackageRequest) {
    return this.http.post<PackageDetails>(this.base, body);
  }
  update(id: string, body: UpdatePackageRequest) {
    return this.http.patch<PackageDetails>(this.url(id), body);
  }
  status(id: string, body: PackageStatusRequest) {
    return this.http.patch<PackageDetails>(this.url(id) + '/status', body);
  }
  private url(id: string) {
    return `${this.base}/${encodeURIComponent(id)}`;
  }
}
