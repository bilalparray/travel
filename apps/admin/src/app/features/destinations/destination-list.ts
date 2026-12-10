import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  DESTINATION_SORT_FIELDS,
  PublicationStatus,
  type DestinationListQuery,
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
import { AuthService } from '../auth/services/auth.service';
import { apiErrorMessage } from '../../shared/ui/admin-feedback';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { StatusBadge, statusPresentation } from '../../shared/ui/status-badge';
import { destinationListQuery } from './destination-list-query';
import { DestinationService } from './destination.service';
import { DestinationStatusActions } from './destination-status-actions';

const columns = [
  { field: 'name', label: 'Name' },
  { field: 'countryCode', label: 'Country' },
  { field: 'status', label: 'Status' },
  { field: 'updatedAt', label: 'Updated' },
] as const;

@Component({
  imports: [
    ReactiveFormsModule,
    RouterLink,
    DatePipe,
    TableModule,
    PaginatorModule,
    PageHeader,
    EmptyState,
    ErrorState,
    LoadingState,
    StatusBadge,
    DestinationStatusActions,
  ],
  templateUrl: './destination-list.html',
  styleUrl: './destinations.css',
})
export class DestinationList {
  private readonly api = inject(DestinationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly admin = inject(AuthService).admin;
  protected readonly columns = columns;
  protected readonly statuses = Object.values(PublicationStatus);
  protected readonly statusPresentation = statusPresentation;
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly reload = new Subject<void>();
  protected readonly query = toSignal(this.route.queryParamMap.pipe(map(destinationListQuery)), {
    requireSync: true,
  });
  protected readonly result = toSignal(
    combineLatest([
      this.route.queryParamMap.pipe(map(destinationListQuery)),
      this.reload.pipe(startWith(undefined)),
    ]).pipe(
      switchMap(([query]) =>
        this.api.list(query).pipe(
          map((data) => ({ kind: 'ready' as const, data })),
          catchError((error: unknown) =>
            of({
              kind: 'error' as const,
              message: apiErrorMessage(error, 'Could not load destinations.'),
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
        map((params) => destinationListQuery(params).search ?? ''),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((search) => this.search.setValue(search, { emitEvent: false }));
    this.search.valueChanges
      .pipe(
        map((search) => search.trim()),
        debounceTime(300),
        takeUntilDestroyed(),
      )
      .subscribe((search) => {
        if (search === this.search.value.trim() && search !== (this.query().search ?? '')) {
          this.navigate({ search: search || null, page: 1 });
        }
      });
  }

  protected filter(value: string) {
    this.navigate({ status: value || null, search: this.search.value.trim() || null, page: 1 });
  }

  protected sort(field: DestinationListQuery['sortBy']) {
    if (!DESTINATION_SORT_FIELDS.includes(field)) return;
    const { sortBy, sortDirection } = this.query();
    this.navigate({
      sortBy: field,
      sortDirection: field === sortBy && sortDirection === 'asc' ? 'desc' : 'asc',
      page: 1,
    });
  }

  protected paginate(event: PaginatorState) {
    const pageSize = event.rows ?? this.query().pageSize;
    this.navigate({ pageSize, page: Math.floor((event.first ?? 0) / pageSize) + 1 });
  }

  private navigate(queryParams: Record<string, string | number | null>) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
    });
  }
}
