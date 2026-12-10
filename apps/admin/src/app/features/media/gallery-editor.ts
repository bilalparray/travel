import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { DialogModule } from 'primeng/dialog';
import {
  MEDIA_GALLERY_LIMIT,
  type DestinationGalleryInput,
  type GalleryDetails,
  type MediaAssetDetails,
} from '@tuktuk/shared';
import { AdminConfirmation } from '../../shared/ui/admin-feedback';
import { MediaBrowser } from './media-browser';
import { MediaPreview } from './media-preview';
import { MediaUploader } from './media-uploader';

interface EditableImage {
  asset: MediaAssetDetails;
  altTextOverride: string | null;
}

@Component({
  selector: 'app-gallery-editor',
  imports: [DialogModule, MediaBrowser, MediaPreview, MediaUploader],
  styleUrl: './media.css',
  template: `
    <section class="media-editor" aria-label="Gallery editor">
      <h2>Gallery</h2>
      <div class="media-actions">
        <button type="button" class="admin-action" [disabled]="full()" (click)="picker.set(true)">
          Choose existing images
        </button>
        <app-media-uploader
          [disabled]="full()"
          (uploaded)="add($event)"
          (uploading)="uploading.emit($event)"
        />
        @if (items().length) {
          <button #clear type="button" class="admin-action" (click)="removeGallery(clear)">
            Remove gallery
          </button>
        }
      </div>
      @if (!items().length) {
        <p>No gallery images.</p>
      }
      @if (full()) {
        <p>The gallery has reached its image limit.</p>
      }
      <ol class="media-grid">
        @for (item of items(); track item.asset.id; let index = $index) {
          <li class="media-card" [attr.data-media-id]="item.asset.id">
            <app-media-preview [asset]="item.asset" [alt]="item.altTextOverride" />
            <strong>{{ index === 0 ? 'Cover image' : 'Image ' + (index + 1) }}</strong>
            <label
              >Alt text for image {{ index + 1 }}
              <input
                type="text"
                maxlength="500"
                [value]="item.altTextOverride ?? ''"
                [placeholder]="item.asset.defaultAltText ?? ''"
                (input)="setAlt(item.asset.id, $event)"
              />
            </label>
            <div class="media-actions">
              <button
                type="button"
                class="admin-action"
                [disabled]="index === 0"
                (click)="move(index, 0)"
              >
                Set cover
              </button>
              <button
                type="button"
                class="admin-action"
                [disabled]="index === 0"
                (click)="move(index, index - 1)"
              >
                Move up
              </button>
              <button
                type="button"
                class="admin-action"
                [disabled]="index === items().length - 1"
                (click)="move(index, index + 1)"
              >
                Move down
              </button>
              <button type="button" class="admin-action" (click)="remove(index)">
                Remove image
              </button>
            </div>
          </li>
        }
      </ol>
    </section>
    <p-dialog
      header="Choose existing images"
      [modal]="true"
      [visible]="picker()"
      (visibleChange)="picker.set($event)"
      [style]="{ width: 'min(62rem, 94vw)' }"
    >
      @if (picker()) {
        @if (full()) {
          <p>The gallery has reached its image limit.</p>
        } @else {
          <app-media-browser [picker]="true" [excluded]="ids()" (picked)="add($event)" />
        }
        <button type="button" class="admin-action" (click)="picker.set(false)">Done</button>
      }
    </p-dialog>
  `,
})
export class GalleryEditor {
  readonly subject = input('destination');
  readonly gallery = input<GalleryDetails | null>(null);
  readonly changed = output<DestinationGalleryInput>();
  readonly uploading = output<boolean>();
  private readonly confirmation = inject(AdminConfirmation);
  protected readonly picker = signal(false);
  protected readonly items = linkedSignal<EditableImage[]>(
    () =>
      this.gallery()?.items.map(({ asset, altTextOverride }) => ({ asset, altTextOverride })) ?? [],
  );
  protected readonly ids = computed(() => this.items().map(({ asset }) => asset.id));
  protected readonly full = computed(() => this.items().length >= MEDIA_GALLERY_LIMIT);

  protected add(asset: MediaAssetDetails) {
    if (!this.full() && !this.ids().includes(asset.id))
      this.commit([...this.items(), { asset, altTextOverride: null }]);
  }
  protected remove(index: number) {
    this.commit(this.items().filter((_, position) => position !== index));
  }
  protected removeGallery(trigger: HTMLElement) {
    this.confirmation.confirm(
      trigger,
      'Remove gallery',
      `Remove all gallery images from this ${this.subject()}?`,
      'Remove gallery',
      () => this.commit([]),
    );
  }
  protected setAlt(id: string, event: Event) {
    const value = (event.target as HTMLInputElement).value;
    this.commit(
      this.items().map((item) =>
        item.asset.id === id ? { ...item, altTextOverride: value } : item,
      ),
    );
  }
  protected move(from: number, to: number) {
    const items = [...this.items()];
    const item = items[from];
    if (!item) return;
    items.splice(from, 1);
    items.splice(to, 0, item);
    this.commit(items);
  }
  private commit(items: EditableImage[]) {
    this.items.set(items);
    const gallery = this.gallery();
    this.changed.emit({
      expected: gallery && { id: gallery.id, updatedAt: gallery.updatedAt },
      items: items.map(({ asset, altTextOverride }) => ({
        mediaAssetId: asset.id,
        altTextOverride: altTextOverride?.trim() || null,
      })),
    });
  }
}
