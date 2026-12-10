import { Component, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, combineLatest, map, of, startWith, Subject, switchMap } from 'rxjs';
import { apiErrorMessage } from '../../shared/ui/admin-feedback';
import { ErrorState, LoadingState } from '../../shared/ui/states';
import { MediaPreview } from '../media/media-preview';
import { DestinationService } from './destination.service';

@Component({
  selector: 'app-destination-gallery',
  imports: [ErrorState, LoadingState, MediaPreview],
  styleUrl: '../media/media.css',
  template: `
    <section class="admin-panel media-readonly" aria-label="Destination gallery">
      <h2>Gallery</h2>
      @let state = result();
      @if (!state || state.kind === 'loading') {
        <app-loading-state label="Loading gallery" />
      } @else if (state.kind === 'error') {
        <app-error-state [message]="state.message" [canRetry]="true" (retry)="retry.next()" />
      } @else {
        <div class="media-grid">
          @for (item of state.gallery?.items ?? []; track item.id) {
            <div class="media-card">
              <app-media-preview [asset]="item.asset" [alt]="item.altTextOverride" size="gallery" />
              @if ($first) {
                <strong>Cover image</strong>
              }
            </div>
          } @empty {
            <p>No gallery images.</p>
          }
        </div>
      }
    </section>
  `,
})
export class DestinationGallery {
  readonly destinationId = input.required<string>();
  private readonly api = inject(DestinationService);
  protected readonly retry = new Subject<void>();
  protected readonly result = toSignal(
    combineLatest([toObservable(this.destinationId), this.retry.pipe(startWith(undefined))]).pipe(
      switchMap(([id]) =>
        this.api.gallery(id).pipe(
          map((gallery) => ({ kind: 'ready' as const, gallery })),
          catchError((error: unknown) =>
            of({
              kind: 'error' as const,
              message: apiErrorMessage(error, 'Could not load the gallery.'),
            }),
          ),
          startWith({ kind: 'loading' as const }),
        ),
      ),
    ),
  );
}
