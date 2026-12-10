import { LowerCasePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink, type ParamMap } from '@angular/router';
import { PACKAGE_SORT_FIELDS, PublicationStatus, type PackageListQuery } from '@tuktuk/shared';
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
import { DestinationPicker } from '../destinations/destination-picker';
import { durationLabel, priceLabel } from './package-display';
import { PackageService } from './package.service';
import { PackageStatusActions } from './package-status-actions';

function queryFrom(params: ParamMap): PackageListQuery {
  const numeric = (key: string, fallback: number, max: number) => {
    const value = params.get(key) ?? '';
    return /^[1-9]\d*$/.test(value) && Number(value) <= max ? Number(value) : fallback;
  };
  const id = params.get('destinationId') ?? '';
  return {
    page: numeric('page', 1, 10000000),
    pageSize: numeric('pageSize', 20, 100),
    search: params.get('search')?.trim().replaceAll('\0', '').slice(0, 180),
    status: Object.values(PublicationStatus).find((status) => status === params.get('status')),
    destinationId: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
      ? id
      : undefined,
    sortBy: PACKAGE_SORT_FIELDS.find((sort) => sort === params.get('sortBy')) ?? 'name',
    sortDirection: params.get('sortDirection') === 'desc' ? 'desc' : 'asc',
  };
}

@Component({
  imports: [
    LowerCasePipe,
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
    PackageStatusActions,
  ],
  templateUrl: './package-list.html',
  styleUrl: './packages.css',
})
export class PackageList {
  private readonly api = inject(PackageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly admin = inject(AuthService).admin;
  protected readonly displayStatus = statusPresentation;
  protected readonly statuses = Object.values(PublicationStatus);
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly destinationName = signal('');
  protected readonly durationLabel = durationLabel;
  protected readonly priceLabel = priceLabel;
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
              message: apiErrorMessage(error, 'Could not load packages.'),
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
        if (this.search.value.trim() === search && search !== this.query().search)
          this.filter({ search: search || null });
      });
  }

  protected filter(values: Record<string, string | null>) {
    this.navigate({ search: this.search.value.trim() || null, ...values, page: 1 });
  }
  protected sort(by: PackageListQuery['sortBy']) {
    const direction =
      this.query().sortBy === by && this.query().sortDirection === 'asc' ? 'desc' : 'asc';
    this.filter({ sortBy: by, sortDirection: direction });
  }
  protected ariaSort(by: PackageListQuery['sortBy']) {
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
