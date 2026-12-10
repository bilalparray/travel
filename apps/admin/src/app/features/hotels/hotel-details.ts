import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { HotelDetails } from '@tuktuk/shared';
import { catchError, combineLatest, map, of, startWith, Subject, switchMap } from 'rxjs';
import { apiErrorMessage } from '../../shared/ui/admin-feedback';
import { ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { StatusBadge } from '../../shared/ui/status-badge';
import { AuthService } from '../auth/services/auth.service';
import { HotelStatusActions } from './catalogue-status-actions';
import { hotelLabel, hotelPriceLabel } from './hotel-display';
import { HotelGallery } from './hotel-gallery';
import { HotelService } from './hotel.service';
import { RoomList } from './room-list';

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
    RoomList,
  ],
  styleUrl: './hotels.css',
  template: `
    @let view = result();
    <app-page-header [title]="view.kind === 'ready' ? view.hotel.name : 'Hotel details'">
      <a class="admin-action" routerLink="/hotels" queryParamsHandling="preserve">Back to hotels</a>
      @if (view.kind === 'ready' && admin()?.role === 'OWNER') {
        <a class="admin-action" routerLink="edit" queryParamsHandling="preserve">Edit hotel</a>
        <app-hotel-status-actions [item]="view.hotel" (changed)="reload.next()" />
      }
    </app-page-header>
    @switch (view.kind) {
      @case ('loading') {
        <app-loading-state label="Loading hotel" />
      }
      @case ('error') {
        <app-error-state [message]="view.message" [canRetry]="true" (retry)="reload.next()" />
      }
      @case ('ready') {
        @let item = view.hotel;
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
                <dt>Destination</dt>
                <dd>
                  <a [routerLink]="['/destinations', item.destination.id]">{{
                    item.destination.name
                  }}</a>
                  <app-status-badge [status]="item.destination.status" />
                </dd>
              </div>
              <div>
                <dt>Classification</dt>
                <dd>
                  {{ label(item.category) }}
                  @if (item.starRating) {
                    · {{ item.starRating }} stars
                  }
                </dd>
              </div>
              <div>
                <dt>Catalogue price</dt>
                <dd>{{ price(item.startingNightlyPrices) }}</dd>
              </div>
              <div>
                <dt>Room categories</dt>
                <dd>{{ item.roomCount }}</dd>
              </div>
              <div>
                <dt>Check-in (local)</dt>
                <dd>{{ item.checkInTime || '—' }}</dd>
              </div>
              <div>
                <dt>Check-out (local)</dt>
                <dd>{{ item.checkOutTime || '—' }}</dd>
              </div>
              <div>
                <dt>Featured</dt>
                <dd>{{ item.isFeatured ? 'Yes' : 'No' }}</dd>
              </div>
              <div>
                <dt>First published</dt>
                <dd>{{ (item.publishedAt | date: 'medium') || '—' }}</dd>
              </div>
              @for (entry of content(item); track entry.label) {
                <div class="hotel-wide">
                  <dt>{{ entry.label }}</dt>
                  <dd>{{ entry.value }}</dd>
                </div>
              }
              @if (item.mealPlans.length) {
                <div>
                  <dt>Meal plans</dt>
                  <dd>
                    @for (plan of item.mealPlans; track plan; let last = $last) {
                      {{ label(plan) }}{{ last ? '' : ', ' }}
                    }
                  </dd>
                </div>
              }
              <div>
                <dt>Amenities</dt>
                <dd>
                  @for (amenity of item.amenities; track amenity.id; let last = $last) {
                    {{ amenity.name }}{{ last ? '' : ', ' }}
                  } @empty {
                    —
                  }
                </dd>
              </div>
            </dl>
          </section>
          <app-hotel-gallery [gallery]="item.gallery" />
          <app-room-list [hotelId]="item.id" (changed)="reload.next()" />
        </div>
      }
    }
  `,
})
export class HotelDetailsPage {
  private readonly api = inject(HotelService);
  private readonly route = inject(ActivatedRoute);
  protected readonly admin = inject(AuthService).admin;
  protected readonly price = hotelPriceLabel;
  protected readonly label = hotelLabel;
  protected readonly reload = new Subject<void>();
  protected readonly result = toSignal(
    combineLatest([this.route.paramMap, this.reload.pipe(startWith(undefined))]).pipe(
      switchMap(([params]) =>
        this.api.hotel(params.get('id') ?? '').pipe(
          map((hotel) => ({ kind: 'ready' as const, hotel })),
          catchError((error: unknown) =>
            of({
              kind: 'error' as const,
              message: apiErrorMessage(error, 'Could not load the hotel.'),
            }),
          ),
          startWith({ kind: 'loading' as const }),
        ),
      ),
    ),
    { requireSync: true },
  );

  protected content(item: HotelDetails) {
    return [
      { label: 'Description', value: item.description },
      { label: 'Address', value: item.address },
      { label: 'Cancellation policy', value: item.cancellationPolicy },
      { label: 'Google Maps URL', value: item.googleMapsUrl },
      { label: 'YouTube URL', value: item.youtubeUrl },
      { label: 'SEO title', value: item.seoTitle },
      { label: 'SEO description', value: item.seoDescription },
    ].filter(({ value }) => value);
  }
}
