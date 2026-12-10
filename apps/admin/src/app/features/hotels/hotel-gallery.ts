import { Component, input } from '@angular/core';
import type { GalleryDetails } from '@tuktuk/shared';
import { MediaPreview } from '../media/media-preview';

@Component({
  selector: 'app-hotel-gallery',
  imports: [MediaPreview],
  styleUrl: './hotels.css',
  template: `
    @if (gallery()?.items?.length) {
      <section class="admin-panel" aria-label="Gallery">
        <h2>Gallery</h2>
        <div class="hotel-gallery">
          @for (item of gallery()?.items ?? []; track item.id) {
            <div>
              <app-media-preview [asset]="item.asset" [alt]="item.altTextOverride" size="gallery" />
              @if ($first) {
                <strong>Cover image</strong>
              }
            </div>
          }
        </div>
      </section>
    }
  `,
})
export class HotelGallery {
  readonly gallery = input.required<GalleryDetails | null>();
}
