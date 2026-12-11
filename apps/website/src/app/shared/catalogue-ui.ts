import { Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { PublicCard, PublicImage, PublicSettings } from '@tuktuk/shared';
import { cardPrice, label, nightsLabel } from '../core/catalogue';
import { CatalogueImage } from '../core/image';

@Component({
  selector: 'app-breadcrumbs',
  imports: [RouterLink],
  template: `<nav aria-label="Breadcrumb" class="breadcrumbs">
    <ol class="flex flex-wrap items-center gap-2">
      <li><a routerLink="/">Home</a></li>
      @if (parent(); as value) {
        <li class="flex items-center gap-2">
          <span aria-hidden="true">/</span><a [routerLink]="value.path">{{ value.label }}</a>
        </li>
      }
      <li class="flex items-center gap-2" aria-current="page">
        <span aria-hidden="true">/</span>{{ current() }}
      </li>
    </ol>
  </nav>`,
})
export class Breadcrumbs {
  readonly current = input.required<string>();
  readonly parent = input<{ label: string; path: string }>();
}

@Component({
  selector: 'app-catalogue-card',
  imports: [RouterLink, CatalogueImage],
  template: `<article
    class="catalogue-card flex h-full flex-col overflow-hidden rounded-2xl border"
    [class.single-feature]="wide()"
  >
    <div class="aspect-[4/3] overflow-hidden">
      <app-catalogue-image [image]="item().cover" [priority]="priority()" />
    </div>
    <div class="flex flex-1 flex-col gap-3 p-5">
      @let value = item();
      <p class="card-category">{{ subtitle() }}</p>
      <h3 class="text-xl font-semibold">
        <a class="card-link" [routerLink]="['/', value.kind, value.slug]">{{ value.name }}</a>
      </h3>
      @if (value.description) {
        <p class="line-clamp-2 text-sm leading-relaxed text-muted">{{ value.description }}</p>
      }
      @if (price(); as priceLabel) {
        <p class="mt-auto pt-1 font-semibold text-teal-900">{{ priceLabel }}</p>
      }
    </div>
  </article>`,
})
export class CatalogueCard {
  readonly item = input.required<PublicCard>();
  readonly priority = input(false);
  readonly wide = input(false);
  protected readonly price = computed(() => cardPrice(this.item()));
  protected readonly subtitle = computed(() => {
    const item = this.item();
    switch (item.kind) {
      case 'destinations':
        return [item.region, item.countryCode].filter(Boolean).join(' · ');
      case 'packages':
        return (
          label(item.category) +
          ' · ' +
          nightsLabel(item.durationNights)
        );
      case 'hotels':
        return (
          item.destination.name +
          ' · ' +
          label(item.category) +
          (item.starRating ? ' · ' + item.starRating + '-star' : '')
        );
      case 'cars':
        return (
          item.category.name +
          ' · ' +
          item.seats +
          (item.seats === 1 ? ' seat' : ' seats') +
          ' · Luggage capacity: ' +
          item.luggageCapacity
        );
    }
  });
}

@Component({
  selector: 'app-card-grid',
  imports: [CatalogueCard],
  template: `<div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" [class.feature-grid]="wideSingle() && items().length === 1">
    @for (item of items(); track item.slug) {
      <app-catalogue-card [item]="item" [priority]="eagerFirst() && $first" [wide]="wideSingle() && items().length === 1" />
    }
  </div>`,
})
export class CardGrid {
  readonly items = input.required<PublicCard[]>();
  readonly eagerFirst = input(false);
  readonly wideSingle = input(false);
}

@Component({
  selector: 'app-image-gallery',
  imports: [CatalogueImage],
  template: `
    @if (images().length) {
      <div class="aspect-[16/9] overflow-hidden rounded-2xl">
        <app-catalogue-image
          [image]="active()"
          [priority]="priority()"
          sizes="(min-width: 1200px) 820px, 100vw"
        />
      </div>
      @if (images().length > 1) {
        <ul [attr.aria-label]="name() + ' gallery'" class="mt-3 flex flex-wrap gap-2">
          @for (image of images(); track $index) {
            <li>
              <button
                type="button"
                class="gallery-thumb"
                [attr.aria-label]="'View image ' + ($index + 1) + ': ' + image.alt"
                [attr.aria-pressed]="index() === $index"
                (click)="choose($index)"
              >
                <app-catalogue-image [image]="image" sizes="88px" />
              </button>
            </li>
          }
        </ul>
      }
    }
  `,
})
export class ImageGallery {
  readonly images = input.required<PublicImage[]>();
  readonly name = input.required<string>();
  readonly priority = input(false);
  protected readonly selected = signal<{ url: string; index: number } | null>(null);
  protected readonly index = computed(() => {
    const selected = this.selected();
    return selected &&
      selected.url === this.images()[0]?.url &&
      selected.index < this.images().length
      ? selected.index
      : 0;
  });
  protected readonly active = computed(() => this.images()[this.index()] ?? null);
  protected choose(index: number) {
    const first = this.images()[0];
    if (first) this.selected.set({ url: first.url, index });
  }
}

@Component({
  selector: 'app-contact-action',
  imports: [RouterLink],
  template: `
    @if (settings().whatsapp || settings().phone || settings().email) {
      <a class="button-primary" routerLink="/contact"
        >{{ caption() }} <span aria-hidden="true">↗</span></a
      >
    }
  `,
})
export class ContactAction {
  readonly settings = input.required<PublicSettings>();
  readonly caption = input('Contact the agency');
}
