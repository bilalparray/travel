import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, combineLatest, map, of, startWith, Subject, switchMap } from 'rxjs';
import { apiErrorMessage } from '../../shared/ui/admin-feedback';
import { ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { StatusBadge } from '../../shared/ui/status-badge';
import { AuthService } from '../auth/services/auth.service';
import { HotelGallery } from '../hotels/hotel-gallery';
import { CarStatusActions } from './car-status-actions';
import { CarService, carPrice } from './car.service';

@Component({
  imports: [
    RouterLink,
    ErrorState,
    LoadingState,
    PageHeader,
    StatusBadge,
    HotelGallery,
    CarStatusActions,
  ],
  styleUrl: '../hotels/hotels.css',
  template: `
    @let view = result();
    @if (view.kind === 'loading') {
      <app-loading-state label="Loading vehicle" />
    } @else if (view.kind === 'error') {
      <app-error-state [message]="view.message" [canRetry]="true" (retry)="reload.next()" />
    } @else {
      @let car = view.car;
      <app-page-header [title]="car.name">
        <a class="admin-action" routerLink="/cars" queryParamsHandling="preserve"
          >Back to vehicles</a
        >
        @if (admin()?.role === 'OWNER') {
          <a class="admin-action" routerLink="edit" queryParamsHandling="preserve">Edit vehicle</a>
          <app-car-status-actions [car]="car" (changed)="reload.next()" />
        }
      </app-page-header>
      <section class="admin-panel hotel-panel" aria-label="Vehicle overview">
        <div class="hotel-actions">
          <app-status-badge [status]="car.status" />
          @if (car.isFeatured) {
            <span>Featured</span>
          }
        </div>
        @if (car.description) {
          <p>{{ car.description }}</p>
        }
        <dl class="hotel-fields">
          <div>
            <dt>Category</dt>
            <dd>{{ car.vehicleCategory.name }}</dd>
          </div>
          <div>
            <dt>Manufacturer and model</dt>
            <dd>{{ car.manufacturer }} {{ car.model }}</dd>
          </div>
          <div>
            <dt>Passenger seats</dt>
            <dd>{{ car.seats }}</dd>
          </div>
          <div>
            <dt>Luggage capacity</dt>
            <dd>{{ car.luggageCapacity }}</dd>
          </div>
          <div>
            <dt>Transmission</dt>
            <dd>{{ car.transmission === 'MANUAL' ? 'Manual' : 'Automatic' }}</dd>
          </div>
          <div>
            <dt>Air conditioning</dt>
            <dd>{{ car.hasAc ? 'Yes' : 'No' }}</dd>
          </div>
          <div>
            <dt>Driver included</dt>
            <dd>{{ car.driverIncluded ? 'Yes' : 'No' }}</dd>
          </div>
          <div>
            <dt>Catalogue rate</dt>
            <dd>{{ price(car) }}</dd>
          </div>
          @if (car.includedCharges) {
            <div>
              <dt>Included charges</dt>
              <dd>{{ car.includedCharges }}</dd>
            </div>
          }
          @if (car.excludedCharges) {
            <div>
              <dt>Excluded charges</dt>
              <dd>{{ car.excludedCharges }}</dd>
            </div>
          }
          @if (car.termsAndConditions) {
            <div>
              <dt>Terms and conditions</dt>
              <dd>{{ car.termsAndConditions }}</dd>
            </div>
          }
          <div>
            <dt>Slug</dt>
            <dd>{{ car.slug }}</dd>
          </div>
          @if (car.youtubeUrl) {
            <div>
              <dt>Video</dt>
              <dd><a [href]="car.youtubeUrl">Open video</a></dd>
            </div>
          }
          @if (car.seoTitle) {
            <div>
              <dt>SEO title</dt>
              <dd>{{ car.seoTitle }}</dd>
            </div>
          }
          @if (car.seoDescription) {
            <div>
              <dt>SEO description</dt>
              <dd>{{ car.seoDescription }}</dd>
            </div>
          }
        </dl>
      </section>
      <app-hotel-gallery [gallery]="car.gallery" />
    }
  `,
})
export class CarDetailsPage {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(CarService);
  protected readonly admin = inject(AuthService).admin;
  protected readonly price = carPrice;
  protected readonly reload = new Subject<void>();
  protected readonly result = toSignal(
    combineLatest([this.route.paramMap, this.reload.pipe(startWith(undefined))]).pipe(
      switchMap(([params]) =>
        this.api.get(params.get('id') ?? '').pipe(
          map((car) => ({ kind: 'ready' as const, car })),
          catchError((error: unknown) =>
            of({
              kind: 'error' as const,
              message: apiErrorMessage(error, 'Could not load the vehicle.'),
            }),
          ),
          startWith({ kind: 'loading' as const }),
        ),
      ),
    ),
    { requireSync: true },
  );
}
