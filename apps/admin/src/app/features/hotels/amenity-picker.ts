import { Component, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import type { AmenityOption } from '@tuktuk/shared';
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
import { ErrorState, LoadingState } from '../../shared/ui/states';
import { HotelService } from './hotel.service';

@Component({
  selector: 'app-amenity-picker',
  imports: [ReactiveFormsModule, ErrorState, LoadingState],
  styleUrl: './hotels.css',
  template: `
    @if (selected().length) {
      <ul class="hotel-options" aria-label="Selected amenities">
        @for (item of selected(); track item.id) {
          <li>
            <button type="button" class="admin-action" (click)="toggle(item)">
              Remove {{ item.name }}
            </button>
          </li>
        }
      </ul>
    }
    <div class="hotel-filter">
      <label>Search amenities <input type="search" maxlength="120" [formControl]="search" /></label>
    </div>
    @let view = result();
    @switch (view.kind) {
      @case ('loading') {
        <app-loading-state mode="inline" label="Loading amenities" />
      }
      @case ('error') {
        <app-error-state
          message="Could not load amenities."
          [canRetry]="true"
          (retry)="reload.next()"
        />
      }
      @case ('ready') {
        @if (view.items.length) {
          <div class="hotel-options">
            @for (item of view.items; track item.id) {
              <label
                ><input
                  type="checkbox"
                  [checked]="has(item.id)"
                  [disabled]="selected().length >= 100 && !has(item.id)"
                  (change)="toggle(item)"
                />
                {{ item.name }}</label
              >
            }
          </div>
        } @else {
          <p>No amenities found.</p>
        }
      }
    }
  `,
})
export class AmenityPicker {
  readonly selected = input.required<AmenityOption[]>();
  readonly changed = output<AmenityOption[]>();
  private readonly api = inject(HotelService);
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly reload = new Subject<void>();
  protected readonly result = toSignal(
    combineLatest([
      this.search.valueChanges.pipe(
        debounceTime(250),
        map((value) => value.trim()),
        startWith(''),
        distinctUntilChanged(),
      ),
      this.reload.pipe(startWith(undefined)),
    ]).pipe(
      switchMap(([query]) =>
        this.api.amenities(query).pipe(
          map((items) => ({ kind: 'ready' as const, items })),
          catchError(() => of({ kind: 'error' as const })),
          startWith({ kind: 'loading' as const }),
        ),
      ),
    ),
    { requireSync: true },
  );

  protected has(id: string) {
    return this.selected().some((item) => item.id === id);
  }
  protected toggle(item: AmenityOption) {
    const previous = this.selected();
    if (this.has(item.id)) this.changed.emit(previous.filter(({ id }) => id !== item.id));
    else if (previous.length < 100) this.changed.emit([...previous, item]);
  }
}
