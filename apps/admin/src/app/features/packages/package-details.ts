import { DatePipe, LowerCasePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { PackageDetails } from '@tuktuk/shared';
import { catchError, combineLatest, map, of, startWith, Subject, switchMap } from 'rxjs';
import { apiErrorMessage } from '../../shared/ui/admin-feedback';
import { ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { StatusBadge } from '../../shared/ui/status-badge';
import { AuthService } from '../auth/services/auth.service';
import { MediaPreview } from '../media/media-preview';
import { durationLabel, priceLabel } from './package-display';
import { PackageService } from './package.service';
import { PackageStatusActions } from './package-status-actions';

@Component({
  imports: [
    DatePipe,
    LowerCasePipe,
    RouterLink,
    ErrorState,
    LoadingState,
    PageHeader,
    StatusBadge,
    MediaPreview,
    PackageStatusActions,
  ],
  styleUrl: './packages.css',
  template: `
    @let state = result();
    <app-page-header [title]="state.kind === 'ready' ? state.item.name : 'Package details'">
      <a class="admin-action" routerLink="/packages" queryParamsHandling="preserve"
        >Back to packages</a
      >
      @if (state.kind === 'ready' && admin()?.role === 'OWNER') {
        <a class="admin-action" routerLink="edit" queryParamsHandling="preserve">Edit package</a>
        <app-package-status-actions [item]="state.item" (changed)="reload.next()" />
      }
    </app-page-header>
    @switch (state.kind) {
      @case ('loading') {
        <app-loading-state label="Loading package" />
      }
      @case ('error') {
        <app-error-state [message]="state.message" [canRetry]="true" (retry)="reload.next()" />
      }
      @case ('ready') {
        @let item = state.item;
        <div class="package-panel">
          <section class="admin-panel">
            <dl class="package-fields">
              <div>
                <dt>Status</dt>
                <dd><app-status-badge [status]="item.status" /></dd>
              </div>
              <div>
                <dt>Slug</dt>
                <dd>{{ item.slug }}</dd>
              </div>
              <div>
                <dt>Category</dt>
                <dd>{{ item.category | lowercase }}</dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd>{{ durationLabel(item.durationNights) }}</dd>
              </div>
              <div>
                <dt>Indicative price</dt>
                <dd>
                  {{ priceLabel(item) }}
                  @if (item.discountedPrice !== null) {
                    <small
                      >Starting price before discount {{ item.currencyCode }}
                      {{ item.startingPrice }}</small
                    >
                  }
                </dd>
              </div>
              @if (item.minTravellers !== null || item.maxTravellers !== null) {
                <div>
                  <dt>Traveller limits</dt>
                  <dd>
                    Minimum {{ item.minTravellers ?? '—' }} · Maximum
                    {{ item.maxTravellers ?? '—' }}
                  </dd>
                </div>
              }
              <div>
                <dt>Featured</dt>
                <dd>{{ item.isFeatured ? 'Yes' : 'No' }}</dd>
              </div>
              <div>
                <dt>First published</dt>
                <dd>{{ (item.publishedAt | date: 'medium') || '—' }}</dd>
              </div>
              @if (item.summary) {
                <div class="package-wide">
                  <dt>Summary</dt>
                  <dd>{{ item.summary }}</dd>
                </div>
              }
              @if (item.description) {
                <div class="package-wide">
                  <dt>Description</dt>
                  <dd>{{ item.description }}</dd>
                </div>
              }
            </dl>
          </section>
          <section class="admin-panel">
            <h2>Destinations</h2>
            <ol>
              @for (link of item.destinations; track link.id) {
                <li>
                  <a [routerLink]="['/destinations', link.destinationId]">{{ link.name }}</a>
                  <app-status-badge [status]="link.status" />
                </li>
              } @empty {
                <li>No destinations selected.</li>
              }
            </ol>
            <h2>Itinerary</h2>
            <ol class="package-days">
              @for (day of item.itinerary; track day.id) {
                <li>
                  <strong>Day {{ day.dayNumber }} · {{ day.title }}</strong>
                  @if (day.destinationId) {
                    <div>{{ destinationName(item, day.destinationId) }}</div>
                  }
                  <p>{{ day.description }}</p>
                </li>
              } @empty {
                <li>No itinerary added.</li>
              }
            </ol>
          </section>
          @if (item.gallery?.items?.length) {
            <section class="admin-panel">
              <h2>Gallery</h2>
              <div class="package-gallery">
                @for (image of item.gallery?.items ?? []; track image.id) {
                  <div>
                    <app-media-preview
                      [asset]="image.asset"
                      [alt]="image.altTextOverride"
                      size="gallery"
                    />
                    @if ($first) {
                      <strong>Cover image</strong>
                    }
                  </div>
                }
              </div>
            </section>
          }
          <section class="admin-panel package-fields" aria-label="Terms and policies">
            <div>
              <h2>Inclusions</h2>
              <ul>
                @for (term of item.inclusions; track $index) {
                  <li>{{ term }}</li>
                } @empty {
                  <li>—</li>
                }
              </ul>
            </div>
            <div>
              <h2>Exclusions</h2>
              <ul>
                @for (term of item.exclusions; track $index) {
                  <li>{{ term }}</li>
                } @empty {
                  <li>—</li>
                }
              </ul>
            </div>
            @for (entry of content(item); track entry.label) {
              <div class="package-wide">
                <h2>{{ entry.label }}</h2>
                <p>{{ entry.text }}</p>
              </div>
            }
          </section>
        </div>
      }
    }
  `,
})
export class PackageDetailsPage {
  private readonly api = inject(PackageService);
  private readonly route = inject(ActivatedRoute);
  protected readonly admin = inject(AuthService).admin;
  protected readonly reload = new Subject<void>();
  protected readonly durationLabel = durationLabel;
  protected readonly priceLabel = priceLabel;
  protected readonly result = toSignal(
    combineLatest([this.route.paramMap, this.reload.pipe(startWith(undefined))]).pipe(
      switchMap(([params]) =>
        this.api.get(params.get('id') ?? '').pipe(
          map((item) => ({ kind: 'ready' as const, item })),
          catchError((error: unknown) =>
            of({
              kind: 'error' as const,
              message: apiErrorMessage(error, 'Could not load the package.'),
            }),
          ),
          startWith({ kind: 'loading' as const }),
        ),
      ),
    ),
    { requireSync: true },
  );

  protected destinationName(item: PackageDetails, id: string) {
    return (
      item.destinations.find(({ destinationId }) => destinationId === id)?.name ?? 'Destination'
    );
  }
  protected content(item: PackageDetails) {
    return [
      { label: 'Accommodation', text: item.accommodationDetails },
      { label: 'Transportation', text: item.transportationDetails },
      { label: 'Meals', text: item.mealDetails },
      { label: 'Important information', text: item.importantInformation },
      { label: 'Cancellation policy', text: item.cancellationPolicy },
      { label: 'SEO title', text: item.seoTitle },
      { label: 'SEO description', text: item.seoDescription },
      { label: 'YouTube URL', text: item.youtubeUrl },
    ].filter(({ text }) => text);
  }
}
