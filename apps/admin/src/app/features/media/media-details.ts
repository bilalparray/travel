import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize, startWith, Subject, switchMap, of, catchError } from 'rxjs';
import type { MediaAssetDetails } from '@tuktuk/shared';
import { AuthService } from '../auth/services/auth.service';
import { AdminConfirmation, AdminNotifications, apiErrorMessage } from '../../shared/ui/admin-feedback';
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
      <section class="admin-panel media-editor media-detail-layout">
        <div class="media-detail-preview">
          <app-media-preview [asset]="image" size="gallery" />
        </div>
        <div class="media-detail-info">
        <h2>Image information</h2>
        <dl class="media-detail-specs">
          <div>
          <dt>Usage</dt>
          <dd>{{ image.deletionPendingAt ? 'Deletion pending' : image.used ? 'Used' : 'Unused' }}</dd>
          </div><div>
          <dt>Type</dt>
          <dd>{{ image.mimeType }}</dd>
          </div><div>
          <dt>Source</dt>
          <dd>{{ image.source === 'EXTERNAL' ? 'External link' : 'ImageKit' }}</dd>
          </div><div>
          <dt>Dimensions</dt>
          <dd>{{ image.width ?? '—' }} × {{ image.height ?? '—' }}</dd>
          </div><div>
          <dt>Uploaded</dt>
          <dd>{{ image.createdAt | date: 'medium' }}</dd>
          </div>
        </dl>
        @if (image.references?.length) {
          <section class="media-usage-panel">
            <h3>Used in</h3>
            <ul>
              @for (reference of image.references; track reference.label) {
                <li><span>{{ reference.label }}</span><strong>{{ reference.count }}</strong></li>
              }
            </ul>
          </section>
        }
        @if (admin()?.role === 'OWNER') {
          @if (!image.deletionPendingAt) {
          <form class="media-alt-form" (submit)="$event.preventDefault(); save(image)">
            <label>Default alt text <input maxlength="500" [formControl]="alt" /></label>
            <button class="admin-action" type="submit" [disabled]="saving() || alt.pristine">
              {{ saving() ? 'Saving…' : 'Save alt text' }}
            </button>
          </form>
          }
          <section class="media-delete-panel">
            <h3>Permanent deletion</h3>
            @if (image.used) {
              <p class="media-associated-warning">This image is used by website content. Deletion will remove every association and withdraw affected hero banners. These changes apply even if storage deletion needs to be retried.</p>
            } @else {
              <p>{{ image.source === 'EXTERNAL' ? 'Remove this external link from the media library.' : image.deletionPendingAt ? 'The image is no longer available for use. Retry to finish deleting it from ImageKit.' : 'Remove this image from the media library and ImageKit.' }}</p>
            }
            <button #deleteButton type="button" class="admin-action media-delete" [disabled]="deleting() || saving()"
              (click)="confirmDelete(image, deleteButton)">
              {{ deleting() ? 'Deleting…' : image.deletionPendingAt ? 'Retry deletion' : 'Delete image' }}
            </button>
          </section>
          @if (saveError()) {
            <p role="alert">{{ saveError() }}</p>
          }
        } @else {
          <p>Default alt text {{ image.defaultAltText || '—' }}</p>
        }
        </div>
      </section>
    } @else {
      <app-error-state [message]="error()" [canRetry]="true" (retry)="reload.next()" />
    }
  `,
})
export class MediaDetailsPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(MediaService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notifications = inject(AdminNotifications);
  private readonly confirmation = inject(AdminConfirmation);
  protected readonly admin = inject(AuthService).admin;
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly deleting = signal(false);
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

  protected confirmDelete(image: MediaAssetDetails, trigger: HTMLElement) {
    this.confirmation.confirm(trigger, 'Delete image permanently',
      image.source === 'EXTERNAL'
        ? 'Remove this external image link and any website associations? Affected hero banners will be withdrawn.'
        : image.used
        ? 'This image is associated with website content. Delete it from ImageKit and remove all associations? Affected hero banners will be withdrawn. This action cannot be undone.'
        : 'Delete this image from the media library and ImageKit? This action cannot be undone.',
      'Delete image', () => {
        this.deleting.set(true);
        this.saveError.set('');
        this.api.remove(image.id, image.used).pipe(
          takeUntilDestroyed(this.destroyRef), finalize(() => this.deleting.set(false)),
        ).subscribe({
          next: () => {
            this.notifications.show('success', 'Image deleted');
            void this.router.navigate(['/media']);
          },
          error: (error: unknown) => {
            this.saveError.set(apiErrorMessage(error, 'Could not delete the image.'));
            this.reload.next();
          },
        });
      });
  }
}
