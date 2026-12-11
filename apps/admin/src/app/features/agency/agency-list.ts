import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { type CustomerProfile, type InquirySummary, type RecordPage } from '@tuktuk/shared';
import { PaginatorModule, type PaginatorState } from 'primeng/paginator';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { ADMIN_API } from '../../core/config/api';
import { apiErrorMessage } from '../../shared/ui/admin-feedback';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { StatusBadge } from '../../shared/ui/status-badge';

@Component({
  imports: [RouterLink, DatePipe, ReactiveFormsModule, PaginatorModule, EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge],
  templateUrl: './agency-list.html',
  styleUrl: './agency.css',
})
export class AgencyList {
  private readonly http = inject(HttpClient);
  protected readonly kind = inject(ActivatedRoute).parent!.snapshot.routeConfig!.path as 'inquiries' | 'customers';
  protected readonly isInquiry = this.kind === 'inquiries';
  protected readonly title = this.isInquiry ? 'Inquiries' : 'Customers';
  protected readonly filters = inject(FormBuilder).nonNullable.group({
    search: '', status: '', from: '', to: '', sort: 'createdAt', direction: 'desc',
  });
  private readonly endpoint = inject(ADMIN_API) + '/admin/' + this.kind;
  private readonly request = signal({ page: 1, params: {} as Record<string, string> });
  protected readonly result = toSignal(toObservable(this.request).pipe(
    switchMap(({ page, params }) => this.http.get<RecordPage<InquirySummary | CustomerProfile>>(
      this.endpoint, { params: { ...params, page } },
    ).pipe(
      map(data => ({ kind: 'ready' as const, data })),
      catchError(error => of({ kind: 'error' as const, message: apiErrorMessage(error) })),
      startWith({ kind: 'loading' as const }),
    )),
  ), { initialValue: { kind: 'loading' as const } });

  protected apply() {
    const { search, status, from, to, sort, direction } = this.filters.getRawValue();
    const params: Record<string, string> = { sort, direction };
    if (search.trim()) params['search'] = search.trim();
    if (this.isInquiry) {
      if (status) params['status'] = status;
      if (from) params['from'] = from;
      if (to) params['to'] = to;
    }
    this.request.set({ page: 1, params });
  }

  protected paginate(event: PaginatorState) {
    this.request.update(value => ({ ...value, page: (event.page ?? 0) + 1 }));
  }

  protected retry() { this.request.update(value => ({ ...value })); }
}
