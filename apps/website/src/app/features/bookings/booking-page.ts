import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { type AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { bookingCalendarDate, bookingLocalTime, bookingUtcTime, CarTripType, normalizeCustomerPhone,
  type PublicBookingDetails, type PublicBookingReceipt, type PublicBookingRequest,
  type PublicDetails, type PublicSettings } from '@tuktuk/shared';
import { firstValueFrom, map } from 'rxjs';
import { cardPrice } from '../../core/catalogue';
import { CatalogueImage } from '../../core/image';
import { PublicApi, type PublicRead } from '../../core/public-api';
import { ContactAction } from '../../shared/catalogue-ui';
import { ContactContextSource } from '../../core/contact-context';

@Component({
  imports: [ReactiveFormsModule],
  selector: 'app-booking-contact',
  template: `
    <fieldset class="grid gap-4" [formGroup]="contact()">
      <legend class="mb-3 text-xl font-semibold">Your contact details</legend>
      <label class="booking-field">Full name <input formControlName="name" autocomplete="name" maxlength="180" required /></label>
      @if (contact().controls.name.touched && contact().controls.name.invalid) {
        <p class="booking-error">Enter your full name.</p>
      }
      <label class="booking-field">Mobile number
        <input formControlName="phone" type="tel" autocomplete="tel" maxlength="32" required />
      </label>
      @if (contact().controls.phone.touched && contact().controls.phone.invalid) {
        <p class="booking-error" role="alert">Enter a 10-digit Indian mobile number or an international number starting with +.</p>
      }
      <label class="booking-field">Email (optional) <input formControlName="email" type="email" autocomplete="email" maxlength="254" /></label>
      @if (contact().controls.email.touched && contact().controls.email.invalid) {
        <p class="booking-error">Enter a valid email address.</p>
      }
    </fieldset>
  `,
  styleUrl: './booking-page.css',
})
export class BookingContact {
  readonly contact = input.required<ReturnType<typeof contactForm>>();
}

function contactForm(fb: FormBuilder) {
  return fb.nonNullable.group({
    name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(180)]],
    phone: ['', [Validators.required, (control: AbstractControl<string>) => normalizeCustomerPhone(control.value) ? null : { phone: true }]],
    email: ['', [Validators.email, Validators.maxLength(254)]],
  });
}
const count = [Validators.required, Validators.min(1), Validators.max(32767)];
const children = [Validators.required, Validators.min(0), Validators.max(32767)];

@Component({
  imports: [ReactiveFormsModule, RouterLink, CatalogueImage, ContactAction, BookingContact, ContactContextSource],
  templateUrl: './booking-page.html',
  styleUrl: './booking-page.css',
})
export class BookingPage {
  private readonly http = inject(HttpClient);
  private readonly api = inject(PublicApi);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly view = toSignal(
    inject(ActivatedRoute).data.pipe(map((data) => data['view'] as {
      result: PublicRead<PublicDetails>; settings: PublicSettings;
    })), { requireSync: true },
  );
  protected readonly contact = contactForm(inject(FormBuilder));
  protected readonly packageForm = this.fb.group({
    departureDate: ['', Validators.required], adultCount: [1, count], childCount: [0, children],
  });
  protected readonly hotelForm = this.fb.group({
    roomSlug: '', checkInDate: ['', Validators.required], checkOutDate: ['', Validators.required],
    adultCount: [1, count], childCount: [0, children], roomCount: [1, count],
  });
  protected readonly carForm = this.fb.group({
    tripType: this.fb.control<CarTripType>(CarTripType.ONE_WAY),
    pickupLocation: ['', [Validators.required, Validators.pattern(/\S/)]],
    dropoffLocation: ['', [Validators.required, Validators.pattern(/\S/)]],
    pickup: ['', Validators.required], returnTime: '', passengerCount: [1, count],
  });
  protected readonly extras = this.fb.group({ requestNotes: ['', Validators.maxLength(2000)], privacy: [false, Validators.requiredTrue] });
  protected readonly tripTypes = [
    { id: CarTripType.ONE_WAY, label: 'One way' }, { id: CarTripType.ROUND_TRIP, label: 'Round trip' },
    { id: CarTripType.LOCAL_SIGHTSEEING, label: 'Local sightseeing' }, { id: CarTripType.MULTI_DAY, label: 'Multi-day' },
  ];
  protected readonly today = computed(() => bookingCalendarDate(this.view().settings.timezone));
  protected readonly now = computed(() => bookingLocalTime(new Date(), this.view().settings.timezone));
  protected readonly price = cardPrice;
  protected readonly sending = signal(false);
  protected readonly error = signal('');
  protected readonly receipt = signal<PublicBookingReceipt | null>(null);
  protected readonly ambiguous = signal(false);
  private submission?: { body: PublicBookingRequest; key: string };

  protected async submit(item: PublicDetails, focus: HTMLElement) {
    if (this.sending() || this.receipt() || item.kind === 'destinations') return;
    this.error.set('');
    const active = item.kind === 'packages' ? this.packageForm : item.kind === 'hotels' ? this.hotelForm : this.carForm;
    this.contact.markAllAsTouched();
    active.markAllAsTouched();
    this.extras.markAllAsTouched();
    const contact = this.contact.getRawValue();
    const phone = normalizeCustomerPhone(contact.phone);
    const invalid = (message: string) => { this.error.set(message); focus.focus(); };
    if (this.contact.invalid || active.invalid || this.extras.invalid || !phone) {
      invalid('Check your contact details and complete the required booking fields.');
      return;
    }
    const slug = item.slug;
    let details: PublicBookingDetails;
    if (item.kind === 'packages') {
      const values = this.packageForm.getRawValue();
      const total = values.adultCount + values.childCount;
      if (values.departureDate < this.today() || !Number.isInteger(values.adultCount) || !Number.isInteger(values.childCount) ||
          (item.minTravellers !== null && total < item.minTravellers) || (item.maxTravellers !== null && total > item.maxTravellers)) {
        invalid('Choose a future travel date and a party size within the package limits.');
        return;
      }
      details = { type: 'PACKAGE', slug, ...values };
    } else if (item.kind === 'hotels') {
      const { roomSlug, ...values } = this.hotelForm.getRawValue();
      const room = item.rooms.find((entry) => entry.slug === roomSlug);
      if (values.checkInDate < this.today() || values.checkOutDate <= values.checkInDate ||
          ![values.adultCount, values.childCount, values.roomCount].every(Number.isInteger) ||
          (room && values.adultCount + values.childCount > room.maxGuests * values.roomCount)) {
        invalid('Check the stay dates, room count and guest capacity.');
        return;
      }
      details = { type: 'HOTEL', slug, ...values, roomSlug: roomSlug || undefined };
    } else {
      const { pickup, returnTime, ...values } = this.carForm.getRawValue();
      const travelTimezone = this.view().settings.timezone;
      const pickupAt = bookingUtcTime(pickup, travelTimezone);
      const returnAt = values.tripType !== 'ONE_WAY' && returnTime ? bookingUtcTime(returnTime, travelTimezone) : null;
      const needsReturn = values.tripType === 'ROUND_TRIP' || values.tripType === 'MULTI_DAY';
      if (!pickupAt || Date.parse(pickupAt) < Date.now() || (needsReturn && !returnAt) ||
          (values.tripType !== 'ONE_WAY' && returnTime && !returnAt) || (returnAt && returnAt <= pickupAt) ||
          !Number.isInteger(values.passengerCount) || values.passengerCount > item.seats) {
        invalid('Check the pickup and return times and the passenger capacity.');
        return;
      }
      details = { type: 'CAR', slug, ...values, travelTimezone, pickupAt, returnAt };
    }
    const body: PublicBookingRequest = {
      details, contact: { name: contact.name.trim(), phone, email: contact.email.trim() || undefined },
      requestNotes: this.extras.controls.requestNotes.value.trim() || undefined,
    };
    if (this.ambiguous() && JSON.stringify(this.submission?.body) !== JSON.stringify(body)) {
      invalid('The previous request may have arrived. Contact the agency before submitting different details.');
      return;
    }
    if (JSON.stringify(this.submission?.body) !== JSON.stringify(body)) this.submission = { body, key: crypto.randomUUID() };
    this.sending.set(true);
    try {
      const receipt = await firstValueFrom(this.http.post<PublicBookingReceipt>(this.api.runtime.browserApi + '/bookings', body, {
        headers: { 'Idempotency-Key': this.submission!.key }, transferCache: false, timeout: 30000,
      }));
      this.receipt.set(receipt);
      this.contact.reset();
      this.extras.reset();
      this.submission = undefined;
    } catch (error) {
      const uncertain = !(error instanceof HttpErrorResponse) || error.status === 0 || error.status >= 500;
      if (uncertain) this.ambiguous.set(true);
      invalid(uncertain
        ? 'We could not verify whether your request arrived. Contact the agency first, or retry the same details once.'
        : error.error?.error?.message || 'We could not submit this request. Check your details and try again.');
    } finally {
      this.sending.set(false);
    }
  }
}
