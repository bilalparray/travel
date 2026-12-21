import { Component, computed, input } from '@angular/core';
import { imageKitVariant, type MediaAssetDetails } from '@tuktuk/shared';

@Component({
  selector: 'app-media-preview',
  template: `
    @if (url(); as src) {
      <img
        [src]="src"
        [alt]="alt() ?? asset().defaultAltText ?? ''"
        loading="lazy"
        [attr.width]="asset().width"
        [attr.height]="asset().height"
      />
    }
  `,
  styles: [
    `
      :host {
        display: block;
        min-width: 0;
      }
      img {
        display: block;
        width: 100%;
        height: auto;
        aspect-ratio: 4 / 3;
        object-fit: contain;
        background: var(--admin-bg);
        border-radius: 0.5rem;
      }
    `,
  ],
})
export class MediaPreview {
  readonly asset = input.required<MediaAssetDetails>();
  readonly alt = input<string | null>(null);
  readonly size = input<'thumbnail' | 'gallery'>('thumbnail');
  protected readonly url = computed(() => {
    try {
      return this.asset().source === 'EXTERNAL' ? this.asset().url : imageKitVariant(this.asset().url, this.size());
    } catch {
      return null;
    }
  });
}
