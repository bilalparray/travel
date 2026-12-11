import { Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { HomepageBanner } from '@tuktuk/shared';
import { CatalogueImage } from '../../../core/image';

@Component({
  selector: 'app-homepage-banner',
  imports: [CatalogueImage, RouterLink],
  template: `
    @if (banner(); as slide) {
      <section class="home-hero" aria-label="Featured trips" aria-roledescription="carousel" tabindex="0"
        (keydown.arrowleft)="step($event, -1)" (keydown.arrowright)="step($event, 1)">
        <app-catalogue-image class="hero-image" [image]="slide.image" sizes="100vw" [priority]="index() === 0" />
        <div class="site-container hero-content" aria-live="polite">
          <p class="hero-brand">{{ agency() }}</p>
          <h1>{{ slide.title }}</h1>
          @if (slide.subtitle) { <p class="hero-copy">{{ slide.subtitle }}</p> }
          @if (slide.ctaPath && slide.ctaLabel) {
            <a class="button-gold" [routerLink]="slide.ctaPath">{{ slide.ctaLabel }}</a>
          }
          @if (banners().length > 1) {
            <div class="slide-controls" role="group" aria-label="Carousel controls">
              <button type="button" aria-label="Previous slide" (click)="show(index() - 1)">‹</button>
              @for (item of banners(); track item.id; let position = $index) {
                <button type="button" [attr.aria-label]="'Show slide ' + (position + 1)"
                  [attr.aria-pressed]="index() === position" (click)="show(position)">
                  <span class="slide-dot" aria-hidden="true"></span>
                </button>
              }
              <button type="button" aria-label="Next slide" (click)="show(index() + 1)">›</button>
            </div>
          }
        </div>
      </section>
    }
  `,
  styles: `
    .hero-content { overflow-wrap: anywhere; }
    .slide-controls { display: flex; flex-wrap: wrap; gap: .25rem; margin-top: 1rem; }
    .slide-controls button { width: 2.75rem; height: 2.75rem; display: grid; place-items: center; border-radius: 50%; background: #073333d9; color: #fff; font-size: 1.6rem; }
    .slide-controls button:focus-visible { outline: 3px solid var(--gold); outline-offset: 2px; }
    .slide-dot { width: .55rem; height: .55rem; border: 1px solid currentColor; border-radius: 50%; }
    [aria-pressed=true] .slide-dot { background: currentColor; }
  `,
})
export class HomepageBannerSlider {
  readonly banners = input.required<HomepageBanner[]>();
  readonly agency = input.required<string>();
  protected readonly index = signal(0);
  protected readonly banner = computed(() => this.banners()[this.index()] ?? this.banners()[0]);

  protected show(index: number) {
    const length = this.banners().length;
    if (length) this.index.set((index + length) % length);
  }

  protected step(event: Event, offset: number) {
    if (this.banners().length < 2) return;
    event.preventDefault();
    this.show(this.index() + offset);
  }
}
