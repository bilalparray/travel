import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink, type ParamMap } from '@angular/router';
import {
  HOTEL_SORT_FIELDS,
  HotelCategory,
  PublicationStatus,
  type HotelListQuery,
} from '@tuktuk/shared';
import { PaginatorModule, type PaginatorState } from 'primeng/paginator';
import { TableModule } from 'primeng/table';
import {
  catchError,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  map,
  of,
  startWith,
  Subject,
  switchMap,
} from 'rxjs';
import { apiErrorMessage } from '../../shared/ui/admin-feedback';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { StatusBadge, statusPresentation } from '../../shared/ui/status-badge';
import { AuthService } from '../auth/services/auth.service';
import { DestinationPicker } from '../destinations/destination-picker';
import { MediaPreview } from '../media/media-preview';
import { HotelStatusActions } from './catalogue-status-actions';
import { hotelLabel, hotelPriceLabel } from './hotel-display';
import { HotelService } from './hotel.service';

function queryFrom(params: ParamMap): HotelListQuery {
  const integer = (key: string, fallback: number, max: number) => {
    const value = params.get(key) ?? '';
    return /^[1-9]\d*$/.test(value) && Number(value) <= max ? Number(value) : fallback;
  };
  const id = params.get('destinationId') ?? '';
  return {
    page: integer('page', 1, 10_000_000),
    pageSize: integer('pageSize', 20, 100),
    search: params.get('search')?.trim().replaceAll('\0', '').slice(0, 180),
    status: Object.values(PublicationStatus).find((value) => value === params.get('status')),
    destinationId: /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : undefined,
    category: Object.values(HotelCategory).find((value) => value === params.get('category')),
    sortBy: HOTEL_SORT_FIELDS.find((value) => value === params.get('sortBy')) ?? 'name',
    sortDirection: params.get('sortDirection') === 'desc' ? 'desc' : 'asc',
  };
}
@Component({
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TableModule,
    PaginatorModule,
    EmptyState,
    ErrorState,
    LoadingState,
    PageHeader,
    StatusBadge,
    MediaPreview,
    DestinationPicker,
    HotelStatusActions,
  ],
  templateUrl: './hotel-list.html',
  styleUrl: './hotels.css',
})
export class HotelList {
  private readonly api = inject(HotelService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly admin = inject(AuthService).admin;
  protected readonly statuses = Object.values(PublicationStatus);
  protected readonly categories = Object.values(HotelCategory);
  protected readonly statusName = statusPresentation;
  protected readonly label = hotelLabel;
  protected readonly price = hotelPriceLabel;
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly destination = signal<{ id: string; name: string } | null>(null);
  protected readonly choosingDestination = signal(false);
  protected readonly reload = new Subject<void>();
  protected readonly query = toSignal(this.route.queryParamMap.pipe(map(queryFrom)), {
    requireSync: true,
  });
  protected readonly result = toSignal(
    combineLatest([
      this.route.queryParamMap.pipe(map(queryFrom)),
      this.reload.pipe(startWith(undefined)),
    ]).pipe(
      switchMap(([query]) =>
        this.api.list(query).pipe(
          map((page) => ({ kind: 'ready' as const, page })),
          catchError((error: unknown) =>
            of({
              kind: 'error' as const,
              message: apiErrorMessage(error, 'Could not load hotels.'),
            }),
          ),
          startWith({ kind: 'loading' as const }),
        ),
      ),
    ),
    { requireSync: true },
  );

  constructor() {
    this.route.queryParamMap
      .pipe(
        map((params) => queryFrom(params).search ?? ''),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((search) => this.search.setValue(search, { emitEvent: false }));
    this.search.valueChanges
      .pipe(
        debounceTime(300),
        map((value) => value.trim()),
        takeUntilDestroyed(),
      )
      .subscribe((search) => {
        if (search === this.search.value.trim() && search !== this.query().search)
          this.filter({ search: search || null });
      });
  }
  protected filter(change: Record<string, string | null>) {
    this.navigate({ search: this.search.value.trim() || null, ...change, page: 1 });
  }
  protected sort(by: HotelListQuery['sortBy']) {
    this.filter({
      sortBy: by,
      sortDirection:
        this.query().sortBy === by && this.query().sortDirection === 'asc' ? 'desc' : 'asc',
    });
  }
  protected ariaSort(by: HotelListQuery['sortBy']) {
    return this.query().sortBy === by
      ? this.query().sortDirection === 'asc'
        ? 'ascending'
        : 'descending'
      : null;
  }
  protected paginate(event: PaginatorState) {
    this.navigate({ page: (event.page ?? 0) + 1, pageSize: event.rows ?? this.query().pageSize });
  }
  private navigate(queryParams: Record<string, string | number | null>) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
    });
  }
}
