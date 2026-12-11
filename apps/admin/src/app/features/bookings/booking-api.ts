import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { AdminBookingCreate, BookingDetail, BookingFilters, BookingPage, BookingStatusUpdate,
  BookingUpdate, ConfirmBookingRequest, PublicSettings } from '@tuktuk/shared';
import { ADMIN_API } from '../../core/config/api';

@Injectable({ providedIn: 'root' })
export class BookingApi {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ADMIN_API);
  private readonly base = this.api + '/admin/bookings';
  list(filters: BookingFilters) {
    const params: Record<string, string> = {};
    for (const [key, value] of Object.entries(filters)) {
      if (value) params[key] = String(value);
    }
    return this.http.get<BookingPage>(this.base, { params });
  }
  settings() { return this.http.get<PublicSettings>(this.api + '/public/settings'); }
  get(id: string) { return this.http.get<BookingDetail>(this.base + '/' + id); }
  create(body: AdminBookingCreate) { return this.http.post<BookingDetail>(this.base, body); }
  update(id: string, body: BookingUpdate) { return this.http.patch<BookingDetail>(this.base + '/' + id, body); }
  status(id: string, body: BookingStatusUpdate) { return this.http.patch<BookingDetail>(this.base + '/' + id + '/status', body); }
  confirm(id: string, body: ConfirmBookingRequest) { return this.http.post<BookingDetail>(this.base + '/' + id + '/confirm', body); }
}
