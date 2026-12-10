import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, combineLatest, map, of, startWith, Subject, switchMap } from 'rxjs';
import { AuthService } from '../auth/services/auth.service';
import { apiErrorMessage } from '../../shared/ui/admin-feedback';
import { ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { StatusBadge } from '../../shared/ui/status-badge';
import { DestinationService } from './destination.service';
import { DestinationStatusActions } from './destination-status-actions';
import { DestinationGallery } from './destination-gallery';

@Component({
  imports: [
    DatePipe,
    RouterLink,
    ErrorState,
    LoadingState,
    PageHeader,
    StatusBadge,
    DestinationStatusActions,
    DestinationGallery,
  ],
  styleUrl: './destinations.css',
  template: `
    @let state = result();
    <app-page-header [title]="state.kind === 'ready' ? state.data.name : 'Destination details'">
      <a class="admin-action" routerLink="/destinations" queryParamsHandling="preserve"
        >Back to destinations</a
      >
      @if (state.kind === 'ready' && admin()?.role === 'OWNER') {
        <a class="admin-action" routerLink="edit" queryParamsHandling="preserve"
          >Edit destination</a
        >
        <app-destination-status-actions [destination]="state.data" (changed)="reload.next()" />
      }
    </app-page-header>
    @if (state.kind === 'loading') {
      <app-loading-state label="Loading destination" />
    } @else if (state.kind === 'error') {
      <app-error-state [message]="state.message" [canRetry]="true" (retry)="reload.next()" />
    } @else {
      @let row = state.data;
      <section class="admin-panel destination-panel">
        <dl class="destination-fields destination-details">
          <div>
            <dt>Slug</dt>
            <dd>{{ row.slug }}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd><app-status-badge [status]="row.status" /></dd>
          </div>
          <div>
            <dt>Country code</dt>
            <dd>{{ row.countryCode }}</dd>
          </div>
          <div>
            <dt>Region</dt>
            <dd>{{ row.region || '—' }}</dd>
          </div>
          <div>
            <dt>Created</dt>
            <dd>{{ row.createdAt | date: 'medium' }}</dd>
          </div>
          <div>
            <dt>Updated</dt>
            <dd>{{ row.updatedAt | date: 'medium' }}</dd>
          </div>
          <div>
            <dt>First published</dt>
            <dd>{{ (row.publishedAt | date: 'medium') || '—' }}</dd>
          </div>
          <div>
            <dt>Gallery</dt>
            <dd>{{ row.galleryId || '—' }}</dd>
          </div>
          <div class="destination-wide">
            <dt>Description</dt>
            <dd class="destination-description">{{ row.description || '—' }}</dd>
          </div>
        </dl>
      </section>
      @if (row.galleryId) {
        <app-destination-gallery [destinationId]="row.id" />
      }
    }
  `,
})
export class DestinationDetailsPage {
  private readonly api = inject(DestinationService);
  private readonly route = inject(ActivatedRoute);
  protected readonly admin = inject(AuthService).admin;
  protected readonly reload = new Subject<void>();
  protected readonly result = toSignal(
    combineLatest([this.route.paramMap, this.reload.pipe(startWith(undefined))]).pipe(
      switchMap(([params]) =>
        this.api.get(params.get('id') ?? '').pipe(
          map((data) => ({ kind: 'ready' as const, data })),
          catchError((error: unknown) =>
            of({
              kind: 'error' as const,
              message: apiErrorMessage(error, 'Could not load the destination.'),
            }),
          ),
          startWith({ kind: 'loading' as const }),
        ),
      ),
    ),
    { requireSync: true },
  );
}
