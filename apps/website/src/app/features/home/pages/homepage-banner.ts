import { afterNextRender, Component, computed, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { HomepageBanner } from '@tuktuk/shared';
import { CatalogueImage } from '../../../core/image';

@Component({
  selector: 'app-homepage-banner',
  imports: [CatalogueImage, RouterLink],
  template: `
    @if (banner(); as slide) {
      <section class="home-hero" aria-label="Featured trips" aria-roledescription="carousel" tabindex="0"
        (mouseenter)="hovered.set(true)" (mouseleave)="hovered.set(false)"
        (focusin)="focused.set(true)" (focusout)="onFocusOut($event)"
        (keydown.arrowleft)="step($event, -1)" (keydown.arrowright)="step($event, 1)">
        <app-catalogue-image class="hero-image" [image]="slide.image" sizes="100vw" [priority]="index() === 0" />
        <div class="site-container hero-content">
          <p class="hero-brand">{{ agency() }}</p>
          <div class="slide-copy" [attr.aria-live]="rotating() ? 'off' : 'polite'">
            @for (item of banners(); track item.id; let position = $index) {
              <div class="slide-text" [class.inactive]="position !== index()"
                [attr.aria-hidden]="position !== index() ? 'true' : null" [attr.inert]="position !== index() ? '' : null">
                <h1>{{ item.title }}</h1>
                @if (item.subtitle) { <p class="hero-copy">{{ item.subtitle }}</p> }
                @if (item.ctaPath && item.ctaLabel) {
                  <a class="button-gold" [routerLink]="item.ctaPath">{{ item.ctaLabel }}</a>
                }
              </div>
            }
          </div>
          @if (banners().length > 1) {
            <div class="slide-controls" role="group" aria-label="Carousel controls">
              <button type="button" [attr.aria-label]="paused() ? 'Play carousel' : 'Pause carousel'"
                (click)="togglePause()">{{ paused() ? '▶' : 'Ⅱ' }}</button>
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
    .slide-copy { display: grid; }
    .slide-text { grid-area: 1 / 1; align-self: center; }
    .slide-text.inactive { visibility: hidden; pointer-events: none; }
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
  protected readonly paused = signal(false);
  protected readonly hovered = signal(false);
  protected readonly focused = signal(false);
  private readonly ready = signal(false);
  private readonly visible = signal(true);
  protected readonly rotating = computed(() => this.ready() && this.visible() && !this.paused() &&
    !this.hovered() && !this.focused() && this.banners().length > 1);

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const motion = matchMedia('(prefers-reduced-motion: reduce)');
      const onMotion = () => this.paused.set(motion.matches);
      const onVisibility = () => this.visible.set(!document.hidden);
      onMotion();
      onVisibility();
      motion.addEventListener('change', onMotion);
      document.addEventListener('visibilitychange', onVisibility);
      destroy.onDestroy(() => {
        motion.removeEventListener('change', onMotion);
        document.removeEventListener('visibilitychange', onVisibility);
      });
      this.ready.set(true);
    });
    effect(cleanup => {
      if (!this.rotating()) return;
      const timer = setInterval(() => this.show(this.index() + 1), 6500);
      cleanup(() => clearInterval(timer));
    });
  }

  protected onFocusOut(event: FocusEvent) {
    const section = event.currentTarget as HTMLElement;
    if (!section.contains(event.relatedTarget as Node | null)) this.focused.set(false);
  }

  protected togglePause() {
    this.paused.update(value => !value);
  }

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
