import { afterNextRender, Component, computed, inject, Injector, input, signal } from '@angular/core';
import type { PublicImage } from '@tuktuk/shared';
import { CatalogueImage } from '../../../core/image';

@Component({
  selector: 'app-homepage-gallery',
  imports: [CatalogueImage],
  template: `
    <div class="grid grid-cols-2 gap-3 md:grid-cols-3">
      @for (image of images(); track $index) {
        <button class="aspect-[4/3] overflow-hidden rounded-xl" type="button"
          [attr.aria-label]="'Preview image ' + ($index + 1) + ': ' + image.alt"
          (click)="open(dialog, $index)">
          <app-catalogue-image [image]="image" sizes="(min-width: 768px) 32vw, 48vw" />
        </button>
      }
    </div>
    <dialog #dialog aria-label="Photo preview" (close)="active.set(null)">
      <div tabindex="-1" (keydown.arrowleft)="step($event, -1)" (keydown.arrowright)="step($event, 1)">
      @if (image(); as photo) {
        <div class="flex flex-wrap items-center justify-between gap-2 pb-3">
          <button type="button" class="button-outline" (click)="move(-1)" [disabled]="images().length < 2">Previous image</button>
          <button type="button" class="button-outline" (click)="move(1)" [disabled]="images().length < 2">Next image</button>
          <button type="button" class="button-primary" (click)="dialog.close()">Close preview</button>
        </div>
        <div class="aspect-video"><app-catalogue-image [image]="photo" [contain]="true" sizes="90vw" /></div>
        <p class="mt-3" aria-live="polite">{{ photo.alt }}</p>
      }
      </div>
    </dialog>
  `,
  styles: `
    button:focus-visible { outline: 3px solid var(--deep-teal); outline-offset: 3px; }
    dialog { margin: auto; width: min(94vw, 60rem); max-height: 90dvh; overflow: auto; padding: 1rem; border-radius: 1rem; background: var(--paper); }
    dialog::backdrop { background: #092322cf; }
    dialog app-catalogue-image { overflow: hidden; border-radius: .6rem; }
    dialog button:disabled { opacity: .5; }
  `,
})
export class HomepageGallery {
  private readonly injector = inject(Injector);
  readonly images = input.required<PublicImage[]>();
  protected readonly active = signal<number | null>(null);
  protected readonly image = computed(() => this.images()[this.active() ?? -1]);

  protected open(dialog: HTMLDialogElement, index: number) {
    this.active.set(index);
    afterNextRender(() => {
      if (dialog.isConnected && !dialog.open) dialog.showModal();
    }, { injector: this.injector });
  }

  protected move(offset: number) {
    const count = this.images().length;
    if (count) this.active.update(index => ((index ?? 0) + offset + count) % count);
  }

  protected step(event: Event, offset: number) {
    event.preventDefault();
    this.move(offset);
  }
}
