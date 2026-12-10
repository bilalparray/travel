import { Component, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import type { DestinationListItem } from '@tuktuk/shared';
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
  scan,
} from 'rxjs';
import { ErrorState, LoadingState } from '../../shared/ui/states';
import { StatusBadge } from '../../shared/ui/status-badge';
import { DestinationService } from './destination.service';

@Component({
  selector: 'app-destination-picker',
  imports: [ReactiveFormsModule, LoadingState, ErrorState, StatusBadge],
  styles: [
    `
      :host > label {
        display: grid;
        gap: 0.35rem;
      }
      input {
        width: 100%;
        min-width: 0;
        border: 1px solid var(--admin-border);
        border-radius: 0.5rem;
        padding: 0.65rem;
        background: var(--admin-surface);
        color: inherit;
      }
      ul {
        list-style: none;
        padding: 0;
        display: grid;
        gap: 0.5rem;
      }
      li,
      .package-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.5rem;
      }
    `,
  ],
  template: `
    <label>{{ label() }} <input type="search" maxlength="180" [formControl]="search" /></label>
    @let data = result();
    @if (data.kind === 'loading') {
      <app-loading-state mode="inline" label="Searching destinations" />
    }
    @if (data.kind === 'error') {
      <app-error-state
        message="Could not search destinations."
        [canRetry]="true"
        (retry)="retry.next()"
      />
    }
    @if (data.kind === 'ready') {
      <ul class="package-picker">
        @for (row of data.page.items; track row.id) {
          <li>
            <button
              type="button"
              class="admin-action"
              [disabled]="exclude().includes(row.id)"
              (click)="picked.emit(row)"
            >
              {{ row.name }} ({{ row.countryCode }})
            </button>
            <app-status-badge [status]="row.status" />
          </li>
        } @empty {
          <li>No destinations found.</li>
        }
      </ul>
      @if (data.page.totalPages > 1) {
        <div class="package-actions">
          <button
            type="button"
            class="admin-action"
            [disabled]="data.page.page <= 1"
            (click)="page.next(data.page.page - 1)"
          >
            Previous destinations
          </button>
          <button
            type="button"
            class="admin-action"
            [disabled]="data.page.page >= data.page.totalPages"
            (click)="page.next(data.page.page + 1)"
          >
            More destinations
          </button>
        </div>
      }
    }
  `,
})
export class DestinationPicker {
  readonly label = input('Search destinations');
  readonly exclude = input<readonly string[]>([]);
  readonly picked = output<DestinationListItem>();
  private readonly api = inject(DestinationService);
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly page = new Subject<number>();
  protected readonly retry = new Subject<void>();
  protected readonly result = toSignal(
    this.search.valueChanges.pipe(
      debounceTime(250),
      map((value) => value.trim()),
      startWith(''),
      distinctUntilChanged(),
      switchMap((search) =>
        combineLatest([
          this.page.pipe(startWith(1)),
          this.retry.pipe(
            scan((n) => n + 1, 0),
            startWith(0),
          ),
        ]).pipe(
          switchMap(([page]) =>
            this.api.list({ page, pageSize: 5, search, sortBy: 'name', sortDirection: 'asc' }).pipe(
              map((response) => ({ kind: 'ready' as const, page: response })),
              catchError(() => of({ kind: 'error' as const })),
              startWith({ kind: 'loading' as const }),
            ),
          ),
        ),
      ),
    ),
    { requireSync: true },
  );
}
