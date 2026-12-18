import { Component, computed, input, signal } from '@angular/core';
import type { PublicImage } from '@tuktuk/shared';

export function resized(value: string, width: number) {
  try {
    const url = new URL(value);
    if (url.hostname === 'ik.imagekit.io' && !url.searchParams.has('ik-s')) {
      url.searchParams.set('tr', 'w-' + width + ',q-80');
      return url.href;
    }
  } catch {
    /* Local and invalid URLs are returned unchanged. */
  }
  return value;
}

@Component({
  selector: 'app-catalogue-image',
  host: { class: 'block h-full' },
  template: `
    @if (image(); as photo) {
      @if (failedUrl() !== photo.url) {
        <img
          class="h-full w-full"
          [class.object-cover]="!contain()"
          [class.object-contain]="contain()"
          [src]="source()"
          [attr.srcset]="srcset()"
          [attr.sizes]="sizes()"
          [attr.width]="photo.width"
          [attr.height]="photo.height"
          [alt]="photo.alt"
          [attr.loading]="priority() ? 'eager' : 'lazy'"
          [attr.fetchpriority]="priority() ? 'high' : null"
          decoding="async"
          (error)="failedUrl.set(photo.url)"
        />
      } @else {
        <div class="image-placeholder h-full" aria-hidden="true"></div>
      }
    } @else {
      <div class="image-placeholder h-full" aria-hidden="true"></div>
    }
  `,
})
export class CatalogueImage {
  readonly image = input.required<PublicImage | null>();
  readonly priority = input(false);
  readonly contain = input(false);
  readonly sizes = input('(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw');
  protected readonly failedUrl = signal<string | null>(null);
  protected readonly source = computed(() => {
    const item = this.image();
    return item ? resized(item.url, Math.min(item.width, 1200)) : '';
  });
  protected readonly srcset = computed(() => {
    const item = this.image();
    if (!item || resized(item.url, 400) === item.url) return null;
    return [...new Set([400, 720, 1200, 1600].map((width) => Math.min(width, item.width)))]
      .map((width) => resized(item.url, width) + ' ' + width + 'w')
      .join(', ');
  });
}
