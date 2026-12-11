import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { type BookingStatus, normalizeCustomerPhone } from '@tuktuk/shared';
import { firstValueFrom } from 'rxjs';
import { PublicApi } from '../../core/public-api';
import { SiteSeo } from '../../core/seo';
import { ContactContextSource } from '../../core/contact-context';

const statusCopy: Record<BookingStatus, [string, string]> = {
  PENDING: ['Pending review', 'The agency has received your request and will review availability and pricing.'],
  CONTACTED: ['Contacted', 'The agency has marked your request as contacted. Check your messages or contact the agency for help.'],
  CONFIRMED: ['Confirmed', 'The agency has confirmed your booking. Refer to the arrangements agreed with the agency.'],
  COMPLETED: ['Completed', 'The agency has marked your booking as completed.'],
  REJECTED: ['Declined', 'The agency was unable to accept your request. Contact the agency for help.'],
  CANCELLED: ['Cancelled', 'The agency has marked your booking as cancelled.'],
};

@Component({
  imports: [ReactiveFormsModule, RouterLink, ContactContextSource],
  styleUrl: './booking-page.css',
  template: `
    <section class="site-container py-8 md:py-12">
      <div class="summary-panel mx-auto max-w-xl">
        <h1 class="text-3xl font-bold">Track a booking</h1>
        <p>Enter your booking reference and the mobile number you used when submitting the request.</p>
        <form class="grid gap-4" [formGroup]="form" (ngSubmit)="track()" novalidate>
          <label class="booking-field">Booking reference
            <input formControlName="reference" maxlength="24" autocomplete="off" required />
          </label>
          <label class="booking-field">Booking mobile number
            <input formControlName="phone" type="tel" autocomplete="tel" maxlength="32" required />
          </label>
          <button class="button-primary justify-self-start" type="submit" [disabled]="loading()">
            {{ loading() ? 'Checking…' : 'Check status' }}
          </button>
        </form>
        @if (error()) { <p class="booking-error" role="alert">{{ error() }}</p> }
        @if (result(); as status) {
          <div class="grid gap-2" role="status" [appContactContext]="{ kind: 'booking', reference: verifiedReference() }">
            <h2 class="text-xl font-semibold">{{ status[0] }}</h2>
            <p>{{ status[1] }}</p>
          </div>
        }
        <a class="text-link" routerLink="/contact">Contact the agency</a>
      </div>
    </section>
  `,
})
export class BookingTracking {
  private readonly http = inject(HttpClient);
  private readonly api = inject(PublicApi);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    reference: [String(inject(Router).currentNavigation()?.extras.state?.['reference'] ?? ''), Validators.required],
    phone: ['', Validators.required],
  });
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly result = signal<(typeof statusCopy)[BookingStatus] | null>(null);
  protected readonly verifiedReference = signal('');

  constructor() {
    inject(SiteSeo).apply({
      title: 'Track a booking', description: 'Check the status of your TukTuk booking request.',
      brand: 'TukTuk', path: '/track-booking', noindex: true,
    });
  }

  protected async track() {
    if (this.loading()) return;
    this.result.set(null);
    this.error.set('');
    const input = this.form.getRawValue();
    const reference = input.reference.trim().toUpperCase();
    const phone = normalizeCustomerPhone(input.phone);
    if (!/^[A-Z0-9-]{8,24}$/.test(reference) || !phone) {
      this.error.set('Enter your booking reference and a valid mobile number.');
      return;
    }
    this.loading.set(true);
    try {
      const response = await firstValueFrom(this.http.post<{ status: BookingStatus }>(
        this.api.runtime.browserApi + '/bookings/track', { reference, phone },
        { transferCache: false, timeout: 15000 },
      ));
      this.verifiedReference.set(reference);
      this.result.set(statusCopy[response.status]);
    } catch (error) {
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      this.error.set(status === 404 ? 'No booking matches that reference and mobile number.'
        : status === 429 ? 'Too many attempts. Please wait a minute and try again.'
        : 'Booking status is temporarily unavailable. Please try again or contact the agency.');
    } finally {
      this.loading.set(false);
    }
  }
}
