import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize, startWith, Subject, switchMap, of, catchError } from 'rxjs';
import type { MediaAssetDetails } from '@tuktuk/shared';
import { AuthService } from '../auth/services/auth.service';
import { AdminNotifications, apiErrorMessage } from '../../shared/ui/admin-feedback';
import { ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { MediaPreview } from './media-preview';
import { MediaService } from './media.service';

@Component({
  imports: [
    RouterLink,
    DatePipe,
    ReactiveFormsModule,
    ErrorState,
    LoadingState,
    PageHeader,
    MediaPreview,
  ],
  styleUrl: './media.css',
  template: `
    <app-page-header title="Image details"
      ><a class="admin-action" routerLink="/media">Back to media</a></app-page-header
    >
    @if (loading()) {
      <app-loading-state label="Loading image" />
    } @else if (asset(); as image) {
      <section class="admin-panel media-editor">
        <div class="media-card"><app-media-preview [asset]="image" size="gallery" /></div>
        <dl>
          <dt>Usage</dt>
          <dd>{{ image.used ? 'Used' : 'Unused' }}</dd>
          <dt>Type</dt>
          <dd>{{ image.mimeType }}</dd>
          <dt>Dimensions</dt>
          <dd>{{ image.width ?? '—' }} × {{ image.height ?? '—' }}</dd>
          <dt>Uploaded</dt>
          <dd>{{ image.createdAt | date: 'medium' }}</dd>
        </dl>
        @if (admin()?.role === 'OWNER') {
          <form (submit)="$event.preventDefault(); save(image)">
            <label>Default alt text <input maxlength="500" [formControl]="alt" /></label>
            <button class="admin-action" type="submit" [disabled]="saving() || alt.pristine">
              {{ saving() ? 'Saving…' : 'Save alt text' }}
            </button>
          </form>
          @if (saveError()) {
            <p role="alert">{{ saveError() }}</p>
          }
        } @else {
          <p>Default alt text {{ image.defaultAltText || '—' }}</p>
        }
      </section>
    } @else {
      <app-error-state [message]="error()" [canRetry]="true" (retry)="reload.next()" />
    }
  `,
})
export class MediaDetailsPage {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(MediaService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notifications = inject(AdminNotifications);
  protected readonly admin = inject(AuthService).admin;
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly saveError = signal('');
  protected readonly asset = signal<MediaAssetDetails | null>(null);
  protected readonly reload = new Subject<void>();
  protected readonly alt = new FormControl('', { nonNullable: true });

  constructor() {
    this.reload
      .pipe(
        startWith(undefined),
        switchMap(() => this.route.paramMap),
        switchMap((params) => {
          this.loading.set(true);
          return this.api.get(params.get('id') ?? '').pipe(
            catchError((error: unknown) => {
              this.error.set(apiErrorMessage(error, 'Could not load the image.'));
              return of(null);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((asset) => {
        this.asset.set(asset);
        this.alt.reset(asset?.defaultAltText ?? '');
        this.loading.set(false);
      });
  }

  protected save(asset: MediaAssetDetails) {
    if (this.saving()) return;
    this.saving.set(true);
    this.saveError.set('');
    this.api
      .update(asset.id, this.alt.value.trim() || null)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.asset.set(updated);
          this.alt.reset(updated.defaultAltText ?? '');
          this.notifications.show('success', 'Alt text saved');
        },
        error: (error: unknown) =>
          this.saveError.set(apiErrorMessage(error, 'Could not save alt text.')),
      });
  }
}
