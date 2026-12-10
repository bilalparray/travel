import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, combineLatest, map, of, startWith, Subject, switchMap } from 'rxjs';
import { apiErrorMessage } from '../../shared/ui/admin-feedback';
import { ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { StatusBadge } from '../../shared/ui/status-badge';
import { AuthService } from '../auth/services/auth.service';
import { HotelStatusActions } from './catalogue-status-actions';
import { nightlyLabel } from './hotel-display';
import { HotelGallery } from './hotel-gallery';
import { HotelService } from './hotel.service';

@Component({
  imports: [
    DatePipe,
    RouterLink,
    ErrorState,
    LoadingState,
    PageHeader,
    StatusBadge,
    HotelStatusActions,
    HotelGallery,
  ],
  styleUrl: './hotels.css',
  template: `
    @let view = result();
    <app-page-header [title]="view.kind === 'ready' ? view.room.name : 'Room category details'">
      <a class="admin-action" [routerLink]="['/hotels', hotelId]" queryParamsHandling="preserve"
        >Back to hotel</a
      >
      @if (view.kind === 'ready' && admin()?.role === 'OWNER') {
        <a class="admin-action" routerLink="edit" queryParamsHandling="preserve"
          >Edit room category</a
        >
        <app-hotel-status-actions
          [item]="view.room"
          [parentHotelId]="hotelId"
          (changed)="reload.next()"
        />
      }
    </app-page-header>
    @switch (view.kind) {
      @case ('loading') {
        <app-loading-state label="Loading room category" />
      }
      @case ('error') {
        <app-error-state [message]="view.message" [canRetry]="true" (retry)="reload.next()" />
      }
      @case ('ready') {
        @let item = view.room;
        <div class="hotel-panel">
          <section class="admin-panel">
            <dl class="hotel-fields">
              <div>
                <dt>Status</dt>
                <dd><app-status-badge [status]="item.status" /></dd>
              </div>
              <div>
                <dt>Slug</dt>
                <dd>{{ item.slug }}</dd>
              </div>
              <div>
                <dt>Maximum guests per room</dt>
                <dd>{{ item.maxGuests }}</dd>
              </div>
              <div>
                <dt>Indicative nightly price</dt>
                <dd>{{ price(item.nightlyPrice) }}</dd>
              </div>
              <div>
                <dt>First published</dt>
                <dd>{{ (item.publishedAt | date: 'medium') || '—' }}</dd>
              </div>
              @if (item.description) {
                <div class="hotel-wide">
                  <dt>Description</dt>
                  <dd>{{ item.description }}</dd>
                </div>
              }
            </dl>
          </section>
          <app-hotel-gallery [gallery]="item.gallery" />
        </div>
      }
    }
  `,
})
export class RoomDetailsPage {
  private readonly api = inject(HotelService);
  private readonly route = inject(ActivatedRoute);
  protected readonly hotelId = this.route.snapshot.paramMap.get('id') ?? '';
  protected readonly admin = inject(AuthService).admin;
  protected readonly price = nightlyLabel;
  protected readonly reload = new Subject<void>();
  protected readonly result = toSignal(
    combineLatest([this.route.paramMap, this.reload.pipe(startWith(undefined))]).pipe(
      switchMap(([params]) =>
        this.api.room(params.get('id') ?? '', params.get('roomId') ?? '').pipe(
          map((room) => ({ kind: 'ready' as const, room })),
          catchError((error: unknown) =>
            of({
              kind: 'error' as const,
              message: apiErrorMessage(error, 'Could not load the room category.'),
            }),
          ),
          startWith({ kind: 'loading' as const }),
        ),
      ),
    ),
    { requireSync: true },
  );
}
