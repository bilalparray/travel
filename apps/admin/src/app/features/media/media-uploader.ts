import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  MEDIA_IMAGE_TYPES,
  externalImageUrl,
  MEDIA_UPLOAD_CONCURRENCY,
  type MediaAssetDetails,
} from '@tuktuk/shared';
import { catchError, EMPTY, finalize, from, mergeMap, tap } from 'rxjs';
import { DialogModule } from 'primeng/dialog';
import { AdminNotifications, apiErrorMessage } from '../../shared/ui/admin-feedback';
import { MediaService } from './media.service';

interface UploadEntry {
  id: number;
  file: File;
  preview: string;
  progress: number;
  status: 'ready' | 'uploading' | 'done' | 'failed';
  error?: string;
  retry?: boolean;
}

@Component({
  selector: 'app-media-uploader',
  imports: [DialogModule],
  styleUrl: './media.css',
  template: `
    <button type="button" class="admin-action" [disabled]="disabled()" (click)="open()">
      Upload images
    </button>
    <button type="button" class="admin-action" [disabled]="disabled() || busy()" (click)="openExternal()">
      Add image link
    </button>
    <p-dialog header="Add external image" [modal]="true" [visible]="linkOpen()"
      (visibleChange)="linkOpen.set($event)" [closable]="!busy()" [closeOnEscape]="!busy()"
      [style]="{ width: 'min(38rem, 94vw)' }">
      @if (linkOpen()) {
        <div class="media-editor grid gap-3">
          <p>Use a direct HTTPS image URL that you have permission to display. The image stays with its external host.</p>
          <label>Image URL <input #link type="url" maxlength="2048" placeholder="https://images.unsplash.com/..." [disabled]="busy()" (input)="linkPreview.set(null); linkSize.set(null)" /></label>
          <button class="admin-action" type="button" [disabled]="busy()" (click)="previewLink(link.value)">Preview image</button>
          @if (linkPreview(); as url) {
            <img [src]="url" referrerpolicy="no-referrer" alt="External image preview" class="max-h-56 max-w-full object-contain"
              (load)="externalLoaded($event)" (error)="linkSize.set(null); linkError.set('The image could not be loaded. Check the direct URL.')" />
          }
          <label>Alt text <input #alt maxlength="500" [disabled]="busy()" /></label>
          <label>Image format
            <select #format [disabled]="busy()"><option value="image/jpeg">JPEG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select>
          </label>
          @if (linkError()) { <p role="alert">{{ linkError() }}</p> }
          <button type="button" class="admin-action" [disabled]="busy() || !linkSize()" (click)="saveLink(alt.value, format.value)">Save image link</button>
        </div>
      }
    </p-dialog>
    <p-dialog
      header="Upload images"
      [modal]="true"
      [visible]="visible()"
      (visibleChange)="visibility($event)"
      [closable]="!busy()"
      [closeOnEscape]="!busy()"
      [style]="{ width: 'min(42rem, 94vw)' }"
    >
      <p>Choose public catalogue images. Avoid private or sensitive content.</p>
      @if (limits(); as rules) {
        <div class="media-drop" (dragover)="$event.preventDefault()" (drop)="drop($event)">
          <label
            >Choose images
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              [disabled]="busy()"
              (change)="select($event)"
            />
          </label>
          <p>
            Drop JPEG, PNG or WebP files here. Up to {{ rules.maxBatchSize }} files,
            {{ rules.maxFileBytes / 1048576 }} MB each.
          </p>
        </div>
      } @else {
        <p role="status">Loading upload limits…</p>
      }
      @if (error()) {
        <p role="alert">{{ error() }}</p>
      }
      @if (entries().length) {
        <ul class="media-upload-list">
          @for (entry of entries(); track entry.id) {
            <li>
              <img [src]="entry.preview" alt="" width="64" height="48" />
              <div>
                <strong>{{ entry.file.name }}</strong>
                @switch (entry.status) {
                  @case ('ready') {
                    <span>Ready</span>
                  }
                  @case ('uploading') {
                    <progress
                      [attr.aria-label]="'Upload progress for ' + entry.file.name"
                      [attr.value]="entry.progress || null"
                      max="100"
                    ></progress>
                    <span role="status">{{
                      entry.progress === 100 ? 'Processing image…' : 'Uploading…'
                    }}</span>
                  }
                  @case ('done') {
                    <span>Uploaded</span>
                  }
                  @case ('failed') {
                    <span role="alert">{{ entry.error }}</span>
                  }
                }
              </div>
              @if (entry.retry) {
                <button
                  type="button"
                  class="admin-action"
                  [disabled]="busy()"
                  (click)="upload([entry])"
                >
                  Retry
                </button>
              }
            </li>
          }
        </ul>
      }
      <div class="media-actions">
        <button
          type="button"
          class="admin-action"
          [disabled]="busy() || !ready().length"
          (click)="upload(ready())"
        >
          Start upload
        </button>
        <button type="button" class="admin-action" [disabled]="busy()" (click)="visibility(false)">
          Close
        </button>
      </div>
    </p-dialog>
  `,
})
export class MediaUploader {
  readonly disabled = input(false);
  readonly uploaded = output<MediaAssetDetails>();
  readonly uploading = output<boolean>();
  private readonly service = inject(MediaService);
  private readonly notifications = inject(AdminNotifications);
  private readonly destroyRef = inject(DestroyRef);
  private nextId = 0;
  protected readonly visible = signal(false);
  protected readonly linkOpen = signal(false);
  protected readonly linkPreview = signal<string | null>(null);
  protected readonly linkSize = signal<{ width: number; height: number } | null>(null);
  protected readonly linkError = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly limits = signal<{ maxFileBytes: number; maxBatchSize: number } | null>(null);
  protected readonly entries = signal<UploadEntry[]>([]);
  protected readonly ready = computed(() =>
    this.entries().filter(({ status }) => status === 'ready'),
  );

  constructor() {
    this.destroyRef.onDestroy(() => this.clear());
  }

  protected open() {
    this.visible.set(true);
    this.error.set('');
    this.service
      .limits()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (limits) => this.limits.set(limits),
        error: (error: unknown) =>
          this.error.set(
            apiErrorMessage(error, 'Could not load upload limits. Close and try again.'),
          ),
      });
  }

  protected previewLink(value: string) {
    const url = externalImageUrl(value);
    if (url !== this.linkPreview()) this.linkSize.set(null);
    this.linkError.set(url ? '' : 'Enter a valid public HTTPS image URL.');
    this.linkPreview.set(url);
  }

  protected openExternal() {
    this.linkPreview.set(null);
    this.linkSize.set(null);
    this.linkError.set('');
    this.linkOpen.set(true);
  }

  protected externalLoaded(event: Event) {
    const image = event.target as HTMLImageElement;
    this.linkSize.set({ width: image.naturalWidth, height: image.naturalHeight });
    this.linkError.set('');
  }

  protected saveLink(alt: string, mimeType: string) {
    const url = this.linkPreview();
    const dimensions = this.linkSize();
    if (!url || !dimensions || this.busy()) return;
    this.busy.set(true);
    this.uploading.emit(true);
    this.service.external({url, mimeType, defaultAltText: alt.trim() || null, ...dimensions})
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => { this.busy.set(false); this.uploading.emit(false); }))
      .subscribe({
        next: asset => {
          this.linkOpen.set(false);
          this.linkPreview.set(null);
          this.linkSize.set(null);
          this.notifications.show('success', 'Image link added');
          this.uploaded.emit(asset);
        },
        error: error => this.linkError.set(apiErrorMessage(error, 'Could not save image link.')),
      });
  }

  protected visibility(visible: boolean) {
    if (!visible && !this.busy()) {
      this.visible.set(false);
      this.clear();
      this.error.set('');
    }
  }

  protected select(event: Event) {
    const element = event.target as HTMLInputElement;
    this.addFiles(Array.from(element.files ?? []));
    element.value = '';
  }

  protected drop(event: DragEvent) {
    event.preventDefault();
    this.addFiles(Array.from(event.dataTransfer?.files ?? []));
  }

  private addFiles(files: File[]) {
    const limits = this.limits();
    if (!limits || this.busy() || !files.length) return;
    const retained = this.entries().filter(({ status, retry }) => status === 'ready' || retry);
    if (retained.length + files.length > limits.maxBatchSize) {
      this.error.set(`Select up to ${limits.maxBatchSize} images at a time.`);
      return;
    }
    for (const old of this.entries()) if (!retained.includes(old)) URL.revokeObjectURL(old.preview);
    const allowed: readonly string[] = MEDIA_IMAGE_TYPES;
    const rejected: string[] = [];
    const accepted: UploadEntry[] = [];
    for (const file of files) {
      if (!allowed.includes(file.type) || !file.size || file.size > limits.maxFileBytes) {
        rejected.push(file.name);
      } else {
        accepted.push({
          id: this.nextId++,
          file,
          preview: URL.createObjectURL(file),
          progress: 0,
          status: 'ready',
        });
      }
    }
    this.error.set(
      rejected.length ? `Unsupported or oversized images: ${rejected.join(', ')}` : '',
    );
    this.entries.set([...retained, ...accepted]);
  }

  protected upload(entries: UploadEntry[]) {
    if (this.busy() || !entries.length) return;
    this.busy.set(true);
    this.uploading.emit(true);
    from(entries)
      .pipe(
        mergeMap((entry) => {
          this.update(entry.id, {
            status: 'uploading',
            progress: 0,
            retry: false,
            error: undefined,
          });
          return this.service.upload(entry.file).pipe(
            tap((event) => {
              if (event.type === HttpEventType.UploadProgress && event.total) {
                this.update(entry.id, { progress: Math.round((event.loaded * 100) / event.total) });
              }
              if (event.type === HttpEventType.Response && event.body) {
                this.update(entry.id, { status: 'done', progress: 100 });
                this.uploaded.emit(event.body);
                this.notifications.show('success', 'Image uploaded');
              }
            }),
            catchError((error: unknown) => {
              const code =
                error instanceof HttpErrorResponse ? error.error?.error?.code : undefined;
              const retry =
                code === 'MEDIA_UPLOAD_BUSY' ||
                code === 'MEDIA_SAVE_FAILED' ||
                code === 'MEDIA_UPLOAD_REJECTED';
              const message =
                code === 'MEDIA_SAVE_FAILED'
                  ? 'Could not save the image. You can retry.'
                  : apiErrorMessage(
                      error,
                      'Upload failed. Check the media library before retrying.',
                    );
              this.update(entry.id, { status: 'failed', error: message, retry });
              return EMPTY;
            }),
          );
        }, MEDIA_UPLOAD_CONCURRENCY),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.busy.set(false);
          this.uploading.emit(false);
        }),
      )
      .subscribe();
  }

  private update(id: number, changes: Partial<UploadEntry>) {
    this.entries.update((items) =>
      items.map((item) => (item.id === id ? { ...item, ...changes } : item)),
    );
  }

  private clear() {
    for (const entry of this.entries()) URL.revokeObjectURL(entry.preview);
    this.entries.set([]);
  }
}
