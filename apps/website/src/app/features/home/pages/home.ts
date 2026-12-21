import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { BenefitIcon, HomepageSection, HomepageSectionView, PackageCategory, PublicCatalogue, PublicHome, PublicSettings } from '@tuktuk/shared';
import { map } from 'rxjs';
import { catalogueLabels, selection } from '../../../core/catalogue';
import type { PublicRead } from '../../../core/public-api';
import { CardGrid, ContactAction } from '../../../shared/catalogue-ui';
import { YoutubePlayer } from '../../../shared/youtube-player';
import { HomepageBannerSlider } from './homepage-banner';
import { HomepageGallery } from './homepage-gallery';
import { HomepageReviews } from './homepage-reviews';
import { resized } from '../../../core/image';

@Component({
  imports: [RouterLink, CardGrid, ContactAction, YoutubePlayer, HomepageBannerSlider, HomepageGallery, HomepageReviews],
  styleUrl: './home.css',
  template: `
    @let view = state();
    @let home = view.home.data;
    @let content = home?.content;
    @if (content?.banners?.length) {
      <app-homepage-banner [banners]="content!.banners" [agency]="view.settings.fullName" />
    } @else {
    <section class="home-hero">
      <img
        src="/images/valley-hero.webp"
        srcset="/images/valley-hero-800.webp 800w, /images/valley-hero.webp 1536w"
        sizes="100vw"
        alt=""
        width="1536"
        height="1024"
        fetchpriority="high"
        class="hero-image"
      />
      <div class="site-container hero-content">
        <p class="hero-brand">{{ view.settings.fullName }}</p>
        <h1>
          Find your next<br class="hidden sm:block" />
          great journey.
        </h1>
        <p class="hero-copy">
          Explore destinations, tours, stays and rental vehicles for your next trip.
        </p>
        <div class="flex flex-wrap items-center gap-3">
          <a routerLink="/destinations" class="button-gold">
            Explore destinations <span aria-hidden="true">↗</span>
          </a>
          <a routerLink="/packages" class="hero-secondary">Browse tour packages</a>
        </div>
      </div>
    </section>
    }
    <section class="site-container home-navigation" aria-label="Explore the catalogue">
      <div class="trip-finder">
        <nav class="trip-shortcuts" aria-label="Browse travel services">
          @for (link of selection; track link.kind) {
            <a class="home-nav-link" [routerLink]="['/', link.kind]">
              <span class="nav-icon !bg-white" aria-hidden="true">{{ link.icon }}</span>
              <strong>{{ labels[link.kind] }}</strong>
              <span class="ml-auto hidden sm:inline" aria-hidden="true">↗</span>
            </a>
          }
        </nav>
        <form class="trip-search" (submit)="search($event, keyword.value, catalogue.value)">
          <label>
            Search the catalogue
            <input #keyword type="search" maxlength="120" placeholder="A place, tour, hotel or vehicle" />
          </label>
          <label>
            Search in
            <select #catalogue>
              @for (link of selection; track link.kind) {
                <option [value]="link.kind">{{ labels[link.kind] }}</option>
              }
            </select>
          </label>
          <button type="submit" class="button-primary">Search <span aria-hidden="true">↗</span></button>
        </form>
      </div>
    </section>
    <div class="site-container grid gap-14 py-12 md:py-16">
      <section class="travel-styles-section grid gap-6" aria-labelledby="travel-styles">
        <div class="section-title">
          <div>
            <h2 id="travel-styles">What kind of trip are you planning?</h2>
            <p class="mt-3 text-muted">Explore tour packages by travel style.</p>
          </div>
        </div>
        <div class="travel-style-grid">
          @for (style of styles; track style.category) {
            <a [class]="'travel-style ' + style.category.toLowerCase()" [routerLink]="['/packages']" [queryParams]="{ category: style.category }">
              <img [src]="styleImage(style.category, view)" alt="" loading="lazy" decoding="async" />
              <div class="grid gap-1.5">
                <strong>{{ style.title }}</strong>
                <span class="text-sm leading-relaxed text-white">{{ style.description }}</span>
              </div>
              <span class="style-arrow" aria-hidden="true">↗</span>
            </a>
          }
        </div>
      </section>
      @if (home) {
        @if (
          !home.destinations.length &&
          !home.packages.length &&
          !home.hotels.length &&
          !home.cars.length
        ) {
          <div class="message-box">
            <h2>The catalogue is being prepared</h2>
            <p>Check back for destinations, tours, stays and rental vehicles.</p>
          </div>
        }
      } @else {
        <div class="message-box" role="alert">
          <h2>The catalogue is temporarily unavailable</h2>
          <p>Please try again shortly.</p>
        </div>
      }
      <section class="planning-panel" aria-labelledby="planning-title">
        <div class="planning-photo">
          <img [src]="imageUrl(view.settings.planningImage?.url || '/images/lake-planning.webp', 1200)" alt="" width="1200" height="800" loading="lazy" decoding="async" />
        </div>
        <div class="planning-copy">
          <h2 id="planning-title">Plan your trip with {{ view.settings.name }}</h2>
          <ol class="planning-steps">
            <li><a class="text-link" routerLink="/destinations">Choose where to go</a>
              <p>Explore destinations and see which tours and stays are listed nearby.</p></li>
            <li><a class="text-link" routerLink="/packages">Compare itineraries</a>
              <p>Review trip length, inclusions and the basis for each starting rate.</p></li>
            <li><span class="font-semibold">Find a stay and transport</span>
              <p>Compare <a class="text-link" routerLink="/hotels">room categories</a> and
                <a class="text-link" routerLink="/cars">rental vehicles</a> for your group.</p></li>
          </ol>
        </div>
      </section>
      @for (section of content?.sections ?? fallbackSections; track section.type) {
        @if (isCatalogue(section.type)) {
          @let kind = section.type;
          @if (home && home[kind].length) {
            <section class="grid gap-5" [attr.aria-label]="labels[kind]">
              <div class="section-title">
                <h2>{{ section.heading || headings[kind] }}</h2>
                <a class="text-link" [routerLink]="['/', kind]">View all {{ labels[kind].toLowerCase() }}
                  <span aria-hidden="true">↗</span></a>
              </div>
              <app-card-grid [items]="home[kind]" [wideSingle]="true" />
            </section>
          }
        } @else if (section.type === 'videos' && content?.videos?.length) {
          <section class="grid gap-5" aria-labelledby="homepage-videos">
            <div class="section-title"><h2 id="homepage-videos">{{ section.heading || 'Travel videos' }}</h2></div>
            <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              @for (video of content!.videos; track video.youtubeId) {
                <article class="grid min-w-0 content-start gap-3 rounded-2xl border border-[var(--line)] bg-white p-4">
                  <app-youtube-player [youtubeId]="video.youtubeId" [title]="video.title" [short]="video.format === 'SHORT'" />
                  <h3 class="break-words text-lg font-semibold">{{ video.title }}</h3>
                  @if (video.description) { <p class="whitespace-pre-line break-words text-muted">{{ video.description }}</p> }
                </article>
              }
            </div>
          </section>
        } @else if (section.type === 'gallery' && content?.gallery?.length) {
          <section class="grid gap-5" aria-labelledby="homepage-gallery">
            <div class="section-title"><h2 id="homepage-gallery">{{ section.heading || 'Photo gallery' }}</h2></div>
            <app-homepage-gallery [images]="content!.gallery" />
          </section>
        } @else if (section.type === 'benefits' && content?.benefits?.length) {
          <section class="grid gap-5" aria-labelledby="homepage-benefits">
            <div class="section-title"><h2 id="homepage-benefits">{{ section.heading || 'Why choose us' }}</h2></div>
            <div class="grid gap-4 sm:grid-cols-2">
              @for (benefit of content!.benefits; track $index) {
                <article class="rounded-2xl border border-[var(--line)] bg-white p-5">
                  <span class="nav-icon mb-3" aria-hidden="true">{{ benefitIcons[benefit.icon] }}</span>
                  <h3 class="text-lg font-semibold">{{ benefit.title }}</h3>
                  <p class="mt-2 whitespace-pre-line text-muted">{{ benefit.description }}</p>
                </article>
              }
            </div>
          </section>
        } @else if (section.type === 'faqs' && content?.faqs?.length) {
          <section class="faq-section" aria-labelledby="faq-title">
            <div class="section-title"><h2 id="faq-title">{{ section.heading || 'Frequently asked questions' }}</h2></div>
            <div>
              @for (faq of content!.faqs; track $index) {
                <details class="home-question" name="homepage-faqs">
                  <summary>{{ faq.question }}</summary>
                  <p class="whitespace-pre-line break-words">{{ faq.answer }}</p>
                </details>
              }
            </div>
          </section>
        } @else if (section.type === 'contact') {
      <section class="agency-band">
        <div>
          <h2>{{ section.heading || 'Find the right trip for you' }}</h2>
          <p class="mt-3 long-copy">{{ view.settings.contactMessage || view.settings.tagline }}</p>
          <a class="text-link mt-5 inline-block" routerLink="/about">
            About {{ view.settings.name }} <span aria-hidden="true">↗</span>
          </a>
        </div>
        @if (view.settings.phone || view.settings.whatsapp || view.settings.email) {
          <app-contact-action [settings]="view.settings" caption="Talk about your trip" />
        } @else {
          <a class="button-primary" routerLink="/packages">Explore tour packages <span aria-hidden="true">↗</span></a>
        }
      </section>
        }
      }
      <app-homepage-reviews [reviews]="home?.reviews ?? []" />
    </div>
  `,
})
export class Home {
  private readonly router = inject(Router);
  protected readonly state = toSignal(
    inject(ActivatedRoute).data.pipe(
      map(
        (data) =>
          data['view'] as {
            home: PublicRead<PublicHome>;
            settings: PublicSettings;
          },
      ),
    ),
    { requireSync: true },
  );
  protected readonly selection = selection;
  protected readonly imageUrl = resized;
  protected readonly labels = catalogueLabels;
  protected readonly styles: {
    category: PackageCategory;
    title: string;
    description: string;
    icon: string;
  }[] = [
    { category: 'ADVENTURE', title: 'Adventure', description: 'Itineraries with an outdoor focus.', icon: '△' },
    { category: 'CULTURAL', title: 'Culture', description: 'Explore local history, heritage and traditions.', icon: '◇' },
    { category: 'FAMILY', title: 'Family', description: 'Find a trip for the whole family.', icon: '◎' },
    { category: 'HONEYMOON', title: 'Honeymoon', description: 'Explore getaways for two.', icon: '♡' },
  ];
  protected readonly fallbackSections: HomepageSectionView[] = [
    ...selection.map(({ kind }) => ({ type: kind, heading: null })),
    { type: 'contact', heading: null },
  ];
  protected styleImage(category: PackageCategory, view: { home: PublicRead<PublicHome>; settings: PublicSettings }) {
    const matching = view.home.data?.packages.find(item => item.category === category && item.cover);
    if (matching?.cover) return resized(matching.cover.url, 720);
    const banners = view.home.data?.content?.banners;
    const image = category === 'CULTURAL' || category === 'HONEYMOON'
      ? view.settings.planningImage?.url || banners?.[1]?.image.url
      : banners?.[0]?.image.url;
    return resized(image || (category === 'CULTURAL' || category === 'HONEYMOON'
      ? '/images/lake-planning.webp' : '/images/valley-hero-800.webp'), 720);
  }
  protected readonly benefitIcons: Record<BenefitIcon, string> = { compass: '✧', map: '◇', calendar: '▦', car: '↗' };
  protected readonly headings = {
    destinations: 'Find a place to go',
    packages: 'Explore tour packages',
    hotels: 'Find your stay',
    cars: 'Explore rental vehicles',
  };

  protected search(event: SubmitEvent, keyword: string, value: string) {
    event.preventDefault();
    const kind: PublicCatalogue = selection.find((link) => link.kind === value)?.kind ?? 'destinations';
    const search = keyword.trim().slice(0, 120);
    void this.router.navigate(['/', kind], { queryParams: search ? { search } : {} });
  }

  protected isCatalogue(type: HomepageSection): type is PublicCatalogue {
    return type === 'destinations' || type === 'packages' || type === 'hotels' || type === 'cars';
  }
}
