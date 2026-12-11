import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BOOKING_STATUS_TRANSITIONS, CATALOGUE_PRICE_PATTERN, bookingLocalTime, type BookingDetail, type BookingStatus } from '@tuktuk/shared';
import { DialogModule } from 'primeng/dialog';
import { catchError, firstValueFrom, of, type Observable } from 'rxjs';
import { AdminConfirmation, AdminNotifications, apiErrorMessage } from '../../shared/ui/admin-feedback';
import { ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { StatusBadge } from '../../shared/ui/status-badge';
import { BookingApi } from './booking-api';
import { BookingFields } from './booking-fields';

const labels = {
  PENDING: 'Pending', CONTACTED: 'Mark as contacted', CONFIRMED: 'Confirm booking',
  REJECTED: 'Reject request', CANCELLED: 'Cancel booking', COMPLETED: 'Complete booking',
} satisfies Record<BookingStatus, string>;

@Component({
  imports: [DatePipe, NgTemplateOutlet, RouterLink, ReactiveFormsModule, DialogModule,
    ErrorState, LoadingState, PageHeader, StatusBadge, BookingFields],
  templateUrl: './booking-detail.html',
})
export class BookingDetailPage {
  private readonly api = inject(BookingApi);
  private readonly confirmation = inject(AdminConfirmation);
  private readonly notifications = inject(AdminNotifications);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly booking = signal<BookingDetail | null>(null);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly confirmOpen = signal(false);
  protected readonly error = signal('');
  protected readonly mutationError = signal('');
  protected readonly timezone = signal('Asia/Kolkata');
  protected readonly defaultCurrency = signal('INR');
  protected readonly notes = this.fb.control('', Validators.maxLength(4000));
  protected readonly agreed = this.fb.control('', [Validators.required, Validators.pattern(CATALOGUE_PRICE_PATTERN)]);
  protected readonly reason = this.fb.control('');
  protected readonly operationalReasons = ['Availability', 'Customer withdrew', 'Agency decision', 'Unable to reach customer'];
  protected readonly labels = labels;
  protected readonly localTime = (value: string, timezone: string) => bookingLocalTime(new Date(value), timezone).replace('T', ' ');

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(() => this.reload());
    this.api.settings().pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroy)).subscribe((settings) => {
      if (settings) {
        this.timezone.set(settings.timezone);
        this.defaultCurrency.set(settings.currency);
      }
    });
  }
  protected reload() {
    const id = this.route.snapshot.paramMap.get('id') || '';
    this.loading.set(true);
    this.error.set('');
    this.mutationError.set('');
    this.api.get(id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (booking) => { this.apply(booking); this.loading.set(false); },
      error: (error) => { this.error.set(apiErrorMessage(error, 'Could not load booking.')); this.loading.set(false); },
    });
  }
  private apply(booking: BookingDetail) {
    this.booking.set(booking);
    this.notes.reset(booking.internalAdminNotes || '');
    this.reason.reset('');
  }
  protected actions(booking: BookingDetail): readonly BookingStatus[] {
    return booking.anonymizedAt ? [] : BOOKING_STATUS_TRANSITIONS[booking.status];
  }
  protected currency(booking: BookingDetail) {
    return booking.currencyCode || booking.catalogue.cataloguePrice?.currencyCode || this.defaultCurrency();
  }
  protected serviceId(travel: BookingDetail['original']) {
    switch (travel.type) {
      case 'PACKAGE': return travel.packageId;
      case 'HOTEL': return travel.hotelId;
      case 'CAR': return travel.carId;
    }
  }
  protected saveNotes(booking: BookingDetail) {
    if (this.notes.invalid) return;
    void this.mutate(this.api.update(booking.id, { updatedAt: booking.updatedAt, internalAdminNotes: this.notes.value || null }), 'Booking notes saved');
  }
  protected action(booking: BookingDetail, status: BookingStatus, trigger: HTMLElement) {
    this.mutationError.set('');
    if (status === 'CONFIRMED') {
      this.agreed.reset(booking.estimatedAmount ?? '');
      this.confirmOpen.set(true);
      return;
    }
    if (status === 'PENDING') return;
    const reason = this.reason.value || undefined;
    if ((status === 'REJECTED' || status === 'CANCELLED') && !reason) {
      this.mutationError.set('Select a reason for rejection or cancellation.');
      return;
    }
    const accept = () => void this.mutate(this.api.status(booking.id, {
      updatedAt: booking.updatedAt, toStatus: status,
      reason: status === 'REJECTED' || status === 'CANCELLED' ? reason : undefined,
    }), 'Booking status updated');
    if (status === 'CONTACTED') accept();
    else this.confirmation.confirm(trigger, labels[status], 'Save this booking status change?', labels[status], accept);
  }
  protected async confirm(booking: BookingDetail, fields: BookingFields) {
    const details = fields.read();
    if (this.agreed.invalid || !details) {
      this.mutationError.set('Enter a valid agreed amount and complete the service details.');
      return;
    }
    const success = await this.mutate(this.api.confirm(booking.id, {
      updatedAt: booking.updatedAt, agreed: { amount: this.agreed.value, currencyCode: this.currency(booking) },
      details: { ...details, version: 1 },
    }), 'Booking confirmed');
    if (success) this.confirmOpen.set(false);
  }
  private async mutate(request: Observable<BookingDetail>, message: string) {
    if (this.saving()) return false;
    this.saving.set(true);
    this.mutationError.set('');
    try {
      this.apply(await firstValueFrom(request));
      this.notifications.show('success', message);
      return true;
    } catch (error) {
      this.mutationError.set(apiErrorMessage(error, 'Could not verify the change. Reload before trying again.'));
      return false;
    } finally {
      this.saving.set(false);
    }
  }
}
