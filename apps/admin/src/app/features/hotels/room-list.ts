import { Component, inject, input, output, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { PaginatorModule } from 'primeng/paginator';
import { catchError, combineLatest, map, of, startWith, Subject, switchMap } from 'rxjs';
import { ErrorState, LoadingState } from '../../shared/ui/states';
import { StatusBadge } from '../../shared/ui/status-badge';
import { AuthService } from '../auth/services/auth.service';
import { HotelStatusActions } from './catalogue-status-actions';
import { nightlyLabel } from './hotel-display';
import { HotelService } from './hotel.service';

@Component({
  selector: 'app-room-list',
  imports: [RouterLink, ErrorState, LoadingState, StatusBadge, PaginatorModule, HotelStatusActions],
  styleUrl: './hotels.css',
  template: `
    <section class="admin-panel hotel-panel" id="rooms" aria-label="Room categories">
      <div class="hotel-actions">
        <h2>Room categories</h2>
        @if (admin()?.role === 'OWNER') {
          <a
            class="admin-action"
            [routerLink]="['/hotels', hotelId(), 'rooms', 'new']"
            queryParamsHandling="preserve"
            >Add room category</a
          >
        }
      </div>
      @let data = result();
      @if (!data || data.kind === 'loading') {
        <app-loading-state label="Loading room categories" />
      } @else if (data.kind === 'error') {
        <app-error-state
          message="Could not load room categories."
          [canRetry]="true"
          (retry)="reload.next()"
        />
      } @else {
        <div class="room-cards">
          @for (room of data.page.items; track room.id) {
            <article>
              <h3>{{ room.name }}</h3>
              <app-status-badge [status]="room.status" />
              <p>
                Up to {{ room.maxGuests }} {{ room.maxGuests === 1 ? 'guest' : 'guests' }} per room
              </p>
              <p>{{ price(room.nightlyPrice) }}</p>
              <div class="hotel-actions">
                <a
                  class="admin-action"
                  [routerLink]="['/hotels', hotelId(), 'rooms', room.id]"
                  queryParamsHandling="preserve"
                  >View room</a
                >
                @if (admin()?.role === 'OWNER') {
                  <a
                    class="admin-action"
                    [routerLink]="['/hotels', hotelId(), 'rooms', room.id, 'edit']"
                    queryParamsHandling="preserve"
                    >Edit room</a
                  >
                  <app-hotel-status-actions
                    [item]="room"
                    [parentHotelId]="hotelId()"
                    (changed)="changed.emit()"
                  />
                }
              </div>
            </article>
          } @empty {
            <p>No room categories added.</p>
          }
        </div>
        @if (data.page.totalPages > 1) {
          <p-paginator
            [rows]="data.page.pageSize"
            [first]="(data.page.page - 1) * data.page.pageSize"
            [totalRecords]="data.page.total"
            [pageLinkSize]="3"
            (onPageChange)="page.set(($event.page ?? 0) + 1)"
          />
        }
      }
    </section>
  `,
})
export class RoomList {
  readonly hotelId = input.required<string>();
  readonly changed = output<void>();
  private readonly api = inject(HotelService);
  protected readonly admin = inject(AuthService).admin;
  protected readonly price = nightlyLabel;
  protected readonly page = signal(1);
  protected readonly reload = new Subject<void>();
  protected readonly result = toSignal(
    combineLatest([
      toObservable(this.hotelId),
      toObservable(this.page),
      this.reload.pipe(startWith(undefined)),
    ]).pipe(
      switchMap(([id, page]) =>
        this.api.rooms(id, page).pipe(
          map((data) => ({ kind: 'ready' as const, page: data })),
          catchError(() => of({ kind: 'error' as const })),
          startWith({ kind: 'loading' as const }),
        ),
      ),
    ),
  );
}
