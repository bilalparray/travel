import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map, finalize } from 'rxjs';
import type { PublicReview, ReviewPage } from '@tuktuk/shared';
import { PublicApi, type PublicRead } from '../../core/public-api';

@Component({
  imports: [ReactiveFormsModule, RouterLink],
  styles: [`
    .review-grid { display:grid; gap:2rem; align-items:start; }
    @media(min-width:900px) { .review-grid { grid-template-columns:minmax(0,1.4fr) minmax(0,1fr); } }
    .review-panel { background:white; border:1px solid var(--line); border-radius:1rem; padding:1.4rem; min-width:0; }
    .review-field { display:grid; gap:.4rem; font-weight:600; }
    .review-field :is(input,textarea,select) { width:100%; border:1px solid var(--line); border-radius:.55rem; padding:.65rem; font-weight:400; }
    .stars { color:#946018; font-size:1.3rem; letter-spacing:.12em; }
    .error { color:#b91c1c; }
    #write-review { scroll-margin-top: 7rem; }
  `],
  template: `
    <div class="page-intro"><div class="site-container"><h1>Guest reviews</h1><p>Share your travel experience or read feedback from other guests.</p></div></div>
    <div class="site-container review-grid py-10">
      <section aria-labelledby="guest-feedback" class="grid gap-4">
        <h2 id="guest-feedback" class="text-2xl font-semibold">Traveller feedback</h2>
        @if (reviews().data; as page) {
          @for (review of page.items; track review.id) {
            <article class="review-panel grid gap-2">
              <div class="stars" [attr.aria-label]="review.rating + ' out of 5 stars'">{{ '★'.repeat(review.rating) }}{{ '☆'.repeat(5-review.rating) }}</div>
              <h3 class="font-semibold break-words">{{ review.displayName }}</h3>
              <p class="long-copy">{{ review.comment }}</p>
            </article>
          } @empty { <p class="text-muted">No guest reviews have been published yet.</p> }
          <nav class="flex flex-wrap gap-3" aria-label="Review pages">
            @if (page.page > 1) { <a class="button-outline" routerLink="/reviews" [queryParams]="{page: page.page-1}">Previous</a> }
            @if (page.page * page.pageSize < page.total) { <a class="button-outline" routerLink="/reviews" [queryParams]="{page: page.page+1}">Next</a> }
          </nav>
        } @else { <p role="alert">Reviews are temporarily unavailable.</p> }
      </section>
      <section class="review-panel grid gap-4" aria-labelledby="write-review">
        <h2 id="write-review" class="text-2xl font-semibold">Write a review</h2>
        @if (received()) { <p role="status">Thank you for your feedback. Your review is awaiting approval.</p> }
        @else {
          <form [formGroup]="form" (ngSubmit)="submit()" class="grid gap-4" novalidate>
            <fieldset [disabled]="busy()" class="grid gap-4">
              <label class="review-field">Display name <input formControlName="displayName" maxlength="80" required /></label>
              @if (show('displayName')) { <p class="error" role="alert">Enter your display name.</p> }
              <label class="review-field">Rating
                <select formControlName="rating"><option [ngValue]="0">Select a rating</option>
                  @for (rating of [5,4,3,2,1]; track rating) { <option [ngValue]="rating">{{ rating }} star{{ rating === 1 ? '' : 's' }}</option> }
                </select>
              </label>
              @if (show('rating')) { <p class="error" role="alert">Select a rating from 1 to 5.</p> }
              <label class="review-field">Your review <textarea formControlName="comment" rows="5" maxlength="2000" required></textarea></label>
              @if (show('comment')) { <p class="error" role="alert">Enter at least 3 characters.</p> }
              <p class="text-sm text-muted">Your display name and review will be public if approved. Avoid sharing private information. <a routerLink="/privacy-policy" class="text-link">Privacy Policy</a></p>
              @if (error()) { <p role="alert" class="error">{{ error() }}</p> }
              <button class="button-primary" type="submit">{{ busy() ? 'Submitting…' : 'Submit review' }}</button>
            </fieldset>
          </form>
        }
      </section>
    </div>
  `,
})
export class Reviews {
  private readonly api = inject(PublicApi);
  private readonly destroy = inject(DestroyRef);
  protected readonly reviews = toSignal(inject(ActivatedRoute).data.pipe(map(data =>
    data['reviews'] as PublicRead<ReviewPage<PublicReview>>)), { requireSync: true });
  protected readonly form = inject(FormBuilder).nonNullable.group({
    displayName: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(80)]],
    rating: [0, [Validators.min(1), Validators.max(5)]],
    comment: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(2000)]],
  });
  protected readonly busy = signal(false);
  protected readonly received = signal(false);
  protected readonly error = signal('');
  private attempt?: { key: string; payload: string };
  protected show(field: keyof typeof this.form.controls) {
    const control = this.form.controls[field];
    return control.touched && control.invalid;
  }
  protected submit() {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.busy() || this.received()) return;
    const value = this.form.getRawValue();
    const input = { ...value, displayName: value.displayName.trim(), comment: value.comment.trim() };
    if (input.comment.length < 3) { this.error.set('Enter at least 3 characters.'); return; }
    const payload = JSON.stringify(input);
    if (this.attempt?.payload !== payload) this.attempt = { payload, key: crypto.randomUUID() };
    this.busy.set(true);
    this.error.set('');
    this.api.submitReview(input, this.attempt.key).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.busy.set(false)))
      .subscribe({ next: () => this.received.set(true), error: () => this.error.set('Could not submit your review. Please try again.') });
  }
}
