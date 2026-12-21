import { Component, DestroyRef, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { finalize } from 'rxjs';
import type { AdminReview, ReviewPage } from '@tuktuk/shared';
import { ADMIN_API } from '../../core/config/api';
import { AdminNotifications, apiErrorMessage } from '../../shared/ui/admin-feedback';
import { PageHeader, LoadingState } from '../../shared/ui/states';

@Component({
  imports: [DatePipe, PageHeader, LoadingState],
  template: `
    <app-page-header title="Guest reviews" />
    <section class="admin-panel grid gap-4">
      <form class="flex flex-wrap items-end gap-3" (submit)="$event.preventDefault(); filter(search.value, status.value)">
        <label class="grid gap-1">Search reviews <input #search type="search" maxlength="100" class="rounded border border-[var(--admin-border)] px-3 py-2" /></label>
        <label class="grid gap-1">Status
          <select #status class="rounded border border-[var(--admin-border)] px-3 py-2">
            <option value="">All</option><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="HIDDEN">Hidden</option>
          </select>
        </label>
        <button class="admin-action" type="submit">Filter</button>
      </form>
      @if (error()) { <p role="alert" class="text-red-500">{{ error() }}</p> }
      @if (loading()) { <app-loading-state label="Loading reviews" /> }
      @else if (result(); as data) {
        @for (review of data.items; track review.id) {
          <article class="grid gap-3 rounded-lg border border-[var(--admin-border)] p-4">
            <div class="flex flex-wrap justify-between gap-2">
              <div><h2 class="font-semibold break-words">{{ review.displayName }}</h2>
                <p class="text-sm">{{ review.createdAt | date:'medium' }}</p></div>
              <span class="font-semibold">{{ review.status }}</span>
            </div>
            <p class="text-amber-500" [attr.aria-label]="review.rating + ' out of 5 stars'">{{ '★'.repeat(review.rating) }}{{ '☆'.repeat(5-review.rating) }}</p>
            <p class="whitespace-pre-wrap break-words">{{ review.comment }}</p>
            <div class="flex flex-wrap gap-2">
              @if (review.status !== 'APPROVED') { <button class="admin-action" type="button" [disabled]="saving()" (click)="moderate(review, 'APPROVED')">Approve and publish</button> }
              @if (review.status !== 'HIDDEN') { <button class="admin-action" type="button" [disabled]="saving()" (click)="moderate(review, 'HIDDEN')">Hide review</button> }
            </div>
          </article>
        } @empty { <p>No reviews match the selected filters.</p> }
        <div class="flex items-center gap-3">
          <button class="admin-action" [disabled]="data.page <= 1 || loading()" (click)="load(data.page-1)">Previous</button>
          <span>Page {{ data.page }} · {{ data.total }} reviews</span>
          <button class="admin-action" [disabled]="data.page*data.pageSize >= data.total || loading()" (click)="load(data.page+1)">Next</button>
        </div>
      }
    </section>
  `,
})
export class ReviewList {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly notifications = inject(AdminNotifications);
  private readonly endpoint = inject(ADMIN_API) + '/admin/reviews';
  private search = '';
  private status = '';
  protected readonly result = signal<ReviewPage<AdminReview> | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  constructor() { this.load(1); }
  protected filter(search: string, status: string) {
    this.search = search.trim();
    this.status = status;
    this.load(1);
  }
  protected load(page: number) {
    this.loading.set(true);
    this.error.set('');
    this.http.get<ReviewPage<AdminReview>>(this.endpoint, { params: { page, ...(this.search ? {search:this.search} : {}), ...(this.status ? {status:this.status} : {}) } })
      .pipe(takeUntilDestroyed(this.destroy), finalize(() => this.loading.set(false)))
      .subscribe({ next: data => this.result.set(data), error: error => this.error.set(apiErrorMessage(error)) });
  }
  protected moderate(review: AdminReview, status: 'APPROVED' | 'HIDDEN') {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.http.patch<AdminReview>(this.endpoint + '/' + review.id, {status, updatedAt: review.updatedAt})
      .pipe(takeUntilDestroyed(this.destroy), finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => { this.notifications.show('success', status === 'APPROVED' ? 'Review published' : 'Review hidden'); this.load(this.result()?.page ?? 1); },
        error: error => this.error.set(apiErrorMessage(error)),
      });
  }
}
