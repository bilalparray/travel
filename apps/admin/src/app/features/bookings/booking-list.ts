import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BookingStatus, BookingType, type BookingFilters, type BookingPage } from '@tuktuk/shared';
import { TableModule } from 'primeng/table';
import { catchError, combineLatest, debounceTime, distinctUntilChanged, map, of, startWith, Subject, switchMap, tap } from 'rxjs';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { StatusBadge } from '../../shared/ui/status-badge';
import { BookingApi } from './booking-api';

@Component({
  imports: [DatePipe, RouterLink, ReactiveFormsModule, TableModule, EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge],
  templateUrl: './booking-list.html',
})
export class BookingList {
  private readonly api = inject(BookingApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly refresh = new Subject<void>();
  protected readonly page = signal<BookingPage | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly statuses = Object.values(BookingStatus);
  protected readonly types = Object.values(BookingType);
  protected readonly form = inject(FormBuilder).nonNullable.group({ search: '', status: '', type: '', from: '', to: '', order: 'createdAt:desc' });
  protected readonly requestedPage = signal(1);

  constructor() {
    const url = this.route.queryParamMap.pipe(map((params) => {
      const status = this.statuses.find((value) => value === params.get('status'));
      const type = this.types.find((value) => value === params.get('type'));
      const from = params.get('from') || '';
      const to = params.get('to') || '';
      const order = params.get('order') || 'createdAt:desc';
      const sort: BookingFilters['sort'] = order.startsWith('reference:') ? 'reference' : order.startsWith('status:') ? 'status' : 'createdAt';
      const direction = order.endsWith(':asc') ? 'asc' : 'desc';
      const parsedPage = Number(params.get('page'));
      const page = Number.isInteger(parsedPage) && parsedPage > 0 && parsedPage <= 10000 ? parsedPage : 1;
      this.requestedPage.set(page);
      this.form.patchValue({ status: status || '', type: type || '', from, to, order: sort + ':' + direction }, { emitEvent: false });
      return { status, type, from, to, sort, direction, page } satisfies BookingFilters;
    }));
    const search = this.form.controls.search.valueChanges.pipe(
      debounceTime(300), map((value) => value.trim()), distinctUntilChanged(),
      tap(() => { if (this.requestedPage() > 1) this.navigate(1); }),
      startWith(''),
    );
    combineLatest([url, search, this.refresh.pipe(startWith(undefined))]).pipe(
      switchMap(([filters, search]) => {
        this.error.set('');
        if (filters.from && filters.to && filters.from > filters.to) {
          this.error.set('The end date must be on or after the start date.');
          this.loading.set(false);
          return of(null);
        }
        this.loading.set(true);
        return this.api.list({ ...filters, search }).pipe(catchError(() => {
          this.error.set('Could not load bookings.');
          return of(null);
        }));
      }),
      takeUntilDestroyed(this.destroy),
    ).subscribe((page) => { this.page.set(page); this.loading.set(false); });
  }

  protected navigate(page: number) {
    const { status, type, from, to, order } = this.form.getRawValue();
    void this.router.navigate([], { relativeTo: this.route, queryParams: {
      status: status || null, type: type || null, from: from || null, to: to || null,
      order: order === 'createdAt:desc' ? null : order, page: page > 1 ? page : null,
    } });
  }
  protected retry() { this.refresh.next(); }
}
