import { Component, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink, type ParamMap } from '@angular/router';
import { CAR_SORT_FIELDS, PublicationStatus, type CarListQuery } from '@tuktuk/shared';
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
import { MediaPreview } from '../media/media-preview';
import { CarStatusActions } from './car-status-actions';
import { CarService, carPrice } from './car.service';

function queryFrom(params: ParamMap): CarListQuery {
  const integer = (key: string, max: number) => {
    const value = params.get(key) ?? '';
    return /^[1-9]\d*$/.test(value) && Number(value) <= max ? Number(value) : undefined;
  };
  const id = params.get('vehicleCategoryId') ?? '';
  return {
    page: integer('page', 100000) ?? 1,
    pageSize: integer('pageSize', 100) ?? 20,
    minSeats: integer('minSeats', 32767),
    vehicleCategoryId: /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : undefined,
    status: Object.values(PublicationStatus).find((value) => value === params.get('status')),
    search: params.get('search')?.replaceAll('\0', '').trim().slice(0, 180),
    sortBy: CAR_SORT_FIELDS.find((value) => value === params.get('sortBy')) ?? 'name',
    sortDirection: params.get('sortDirection') === 'desc' ? 'desc' : 'asc',
  };
}

@Component({
  imports: [
    ReactiveFormsModule,
    RouterLink,
    PaginatorModule,
    TableModule,
    EmptyState,
    ErrorState,
    LoadingState,
    PageHeader,
    StatusBadge,
    MediaPreview,
    CarStatusActions,
  ],
  templateUrl: './car-list.html',
  styleUrl: '../hotels/hotels.css',
})
export class CarList {
  private readonly api = inject(CarService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly admin = inject(AuthService).admin;
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly reload = new Subject<void>();
  protected readonly reloadCategories = new Subject<void>();
  protected readonly statuses = Object.values(PublicationStatus);
  protected readonly statusName = statusPresentation;
  protected readonly price = carPrice;
  protected readonly query = toSignal(this.route.queryParamMap.pipe(map(queryFrom)), {
    requireSync: true,
  });
  protected readonly categories = toSignal(
    this.reloadCategories.pipe(
      startWith(undefined),
      switchMap(() =>
        this.api.categories().pipe(
          map((items) => ({ items, error: '' })),
          catchError((error: unknown) =>
            of({ items: [], error: apiErrorMessage(error, 'Could not load categories.') }),
          ),
        ),
      ),
    ),
    { initialValue: { items: [], error: '' } },
  );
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
              message: apiErrorMessage(error, 'Could not load vehicles.'),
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
      .subscribe((value) => this.search.setValue(value, { emitEvent: false }));
    this.search.valueChanges
      .pipe(
        debounceTime(300),
        map((value) => value.trim()),
        takeUntilDestroyed(),
      )
      .subscribe((value) => this.filter({ search: value || null }, true));
  }
  protected filter(params: Record<string, string | number | null>, replaceUrl = false) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page: null, ...params },
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }
  protected sort(field: CarListQuery['sortBy']) {
    const query = this.query();
    this.filter({
      sortBy: field,
      sortDirection: query.sortBy === field && query.sortDirection === 'asc' ? 'desc' : 'asc',
    });
  }
  protected ariaSort(field: CarListQuery['sortBy']) {
    const query = this.query();
    return query.sortBy === field
      ? query.sortDirection === 'asc'
        ? 'ascending'
        : 'descending'
      : 'none';
  }
  protected paginate(event: PaginatorState) {
    this.filter({ page: (event.page ?? 0) + 1, pageSize: event.rows ?? this.query().pageSize });
  }
}
