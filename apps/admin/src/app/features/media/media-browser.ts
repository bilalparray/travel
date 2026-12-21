import { Component, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PaginatorModule, type PaginatorState } from 'primeng/paginator';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  map,
  of,
  startWith,
  switchMap,
} from 'rxjs';
import type { MediaAssetDetails } from '@tuktuk/shared';
import { apiErrorMessage } from '../../shared/ui/admin-feedback';
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/states';
import { MediaPreview } from './media-preview';
import { MediaService } from './media.service';

@Component({
  selector: 'app-media-browser',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    PaginatorModule,
    MediaPreview,
    ErrorState,
    EmptyState,
    LoadingState,
  ],
  styleUrl: './media.css',
  template: `
    <div class="media-fields">
      <label>Search images <input type="search" maxlength="180" [formControl]="search" /></label>
      <label
        >Usage
        <select #usage (change)="setUsage(usage.value)">
          <option value="">All images</option>
          <option value="used">Used</option>
          <option value="unused">Unused</option>
        </select>
      </label>
      <label
        >Sort
        <select #sort (change)="setSort(sort.value)">
          <option value="desc">Newest first</option>
          <option value="asc">Oldest first</option>
        </select>
      </label>
    </div>
    @let state = result();
    @if (!state || state.kind === 'loading') {
      <app-loading-state mode="table" label="Loading images" />
    } @else if (state.kind === 'error') {
      <app-error-state [message]="state.message" [canRetry]="true" (retry)="retry()" />
    } @else {
      @if (!state.page.items.length) {
        <app-empty-state
          title="No images found"
          description="Upload an image or change the filters."
        />
      } @else {
        <div class="media-grid">
          @for (asset of state.page.items; track asset.id) {
            <article class="media-card">
              <app-media-preview [asset]="asset" />
              <strong>{{ asset.defaultAltText || 'Image without alt text' }}</strong>
              <small>{{ asset.deletionPendingAt ? 'Deletion pending' : asset.used ? 'Used' : 'Unused' }} · {{ asset.source === 'EXTERNAL' ? 'External link' : 'ImageKit' }}</small>
              @if (picker()) {
                <button
                  type="button"
                  class="admin-action"
                  [disabled]="excluded().includes(asset.id) || !!asset.deletionPendingAt"
                  (click)="picked.emit(asset)"
                >
                  {{ asset.deletionPendingAt ? 'Deletion pending' : excluded().includes(asset.id) ? 'Selected' : 'Select image' }}
                </button>
              } @else {
                <a class="admin-action" [routerLink]="['/media', asset.id]">View image</a>
              }
            </article>
          }
        </div>
      }
      @if (state.page.total > state.page.pageSize) {
        <p-paginator
          [rows]="state.page.pageSize"
          [first]="(state.page.page - 1) * state.page.pageSize"
          [pageLinkSize]="3"
          [totalRecords]="state.page.total"
          (onPageChange)="paginate($event)"
        />
      }
    }
  `,
})
export class MediaBrowser {
  readonly picker = input(false);
  readonly excluded = input<readonly string[]>([]);
  readonly picked = output<MediaAssetDetails>();
  private readonly api = inject(MediaService);
  private readonly query = signal({
    page: 1,
    search: '',
    usage: '',
    direction: 'desc' as 'asc' | 'desc',
  });
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly result = toSignal(
    toObservable(this.query).pipe(
      switchMap(({ page, search, usage, direction }) =>
        this.api.list(page, search, usage, direction).pipe(
          map((data) => ({ kind: 'ready' as const, page: data })),
          catchError((error: unknown) =>
            of({
              kind: 'error' as const,
              message: apiErrorMessage(error, 'Could not load images.'),
            }),
          ),
          startWith({ kind: 'loading' as const }),
        ),
      ),
    ),
  );

  constructor() {
    this.search.valueChanges
      .pipe(
        map((value) => value.trim()),
        debounceTime(300),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((search) => this.query.update((query) => ({ ...query, search, page: 1 })));
  }
  retry() {
    this.query.update((query) => ({ ...query }));
  }
  protected setUsage(usage: string) {
    this.query.update((query) => ({ ...query, usage, page: 1 }));
  }
  protected setSort(value: string) {
    this.query.update((query) => ({
      ...query,
      direction: value === 'asc' ? 'asc' : 'desc',
      page: 1,
    }));
  }
  protected paginate(event: PaginatorState) {
    this.query.update((query) => ({ ...query, page: (event.page ?? 0) + 1 }));
  }
}
