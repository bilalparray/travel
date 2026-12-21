import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { PublicReview } from '@tuktuk/shared';

@Component({
  selector: 'app-homepage-reviews',
  imports: [RouterLink],
  styles: [`
    .guest-reviews-section {
      display: grid;
      gap: 1.5rem;
      padding: clamp(1.25rem, 3vw, 2.75rem);
      background: #e9f3ef;
      border-radius: 1.5rem;
    }
    .guest-reviews-grid {
      display: grid;
      gap: 1rem;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
    }
    .guest-review-card {
      display: grid;
      align-content: start;
      gap: 1rem;
      min-width: 0;
      background: white;
      border-radius: 1rem;
      padding: 1.5rem;
    }
    .guest-review-stars { color: #946018; font-size: 1.2rem; letter-spacing: .12em; }
    .guest-review-copy { overflow-wrap: anywhere; white-space: pre-line; line-height: 1.7; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 5; overflow: hidden; }
    .guest-review-name { display: flex; align-items: center; gap: .75rem; overflow-wrap: anywhere; font-weight: 600; }
    .guest-review-name span { display: grid; flex: 0 0 2.5rem; height: 2.5rem; place-items: center; border-radius: 50%; background: #e9f3ef; color: #0d3532; }
  `],
  template: `
    <section class="guest-reviews-section" aria-labelledby="guest-reviews-title">
      <div class="section-title">
        <div>
          <h2 id="guest-reviews-title">What our guests say</h2>
          <p class="mt-3 text-muted">Read traveller feedback and share your own experience.</p>
        </div>
        <a routerLink="/reviews" class="text-link">View all reviews <span aria-hidden="true">↗</span></a>
      </div>
      @if (reviews().length) {
        <div class="guest-reviews-grid">
          @for (review of reviews(); track review.id) {
            <article class="guest-review-card">
              <p class="guest-review-stars" [attr.aria-label]="review.rating + ' out of 5 stars'">{{ '★'.repeat(review.rating) }}{{ '☆'.repeat(5 - review.rating) }}</p>
              <p class="guest-review-copy">{{ review.comment }}</p>
              <div class="guest-review-name"><span aria-hidden="true">{{ review.displayName.charAt(0).toUpperCase() }}</span><h3>{{ review.displayName }}</h3></div>
            </article>
          }
        </div>
      } @else {
        <p class="text-muted">Be the first to share your travel experience.</p>
      }
      <div><a routerLink="/reviews" fragment="write-review" class="button-primary">Write a review <span aria-hidden="true">↗</span></a></div>
    </section>
  `,
})
export class HomepageReviews {
  readonly reviews = input.required<PublicReview[]>();
}
