import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { BookingSource, BookingType } from '@tuktuk/shared';
import { catchError, debounceTime, firstValueFrom, map, of, startWith, switchMap, type Observable } from 'rxjs';
import { AdminNotifications, apiErrorMessage } from '../../shared/ui/admin-feedback';
import { PageHeader } from '../../shared/ui/states';
import { CarService } from '../cars/car.service';
import { HotelService } from '../hotels/hotel.service';
import { PackageService } from '../packages/package.service';
import { BookingApi } from './booking-api';
import { BookingFields } from './booking-fields';

@Component({
  imports: [ReactiveFormsModule, RouterLink, PageHeader, BookingFields],
  styles: ['label{display:grid;gap:.25rem;min-width:0} input,select,textarea{width:100%;min-width:0}'],
  template: `
    <app-page-header title="New booking request">
      <a class="admin-action" routerLink="/bookings">Back to bookings</a>
    </app-page-header>
    <form class="admin-panel grid max-w-3xl gap-5 p-4 sm:p-6" novalidate (submit)="$event.preventDefault(); create(fields)">
      <fieldset [disabled]="saving()" [formGroup]="form" class="grid min-w-0 gap-4 sm:grid-cols-2">
        <legend class="mb-3 font-semibold">Contact and catalogue</legend>
        <label>Source<select class="admin-input" formControlName="source">
          @for (source of sources; track source) { <option [value]="source">{{ source.replaceAll('_', ' ') }}</option> }
        </select></label>
        <label>Service type<select class="admin-input" formControlName="type">
          @for (type of types; track type) { <option [value]="type">{{ type }}</option> }
        </select></label>
        <label>Find a published service<input class="admin-input" type="search" formControlName="search" maxlength="100" /></label>
        <label>Service<select class="admin-input" formControlName="service">
          <option value="">{{ lookup() ? 'Loading…' : 'Choose a service' }}</option>
          @for (item of options(); track item.id) { <option [value]="item.id">{{ item.name }}</option> }
        </select></label>
        @if (lookupError()) { <p role="alert" class="sm:col-span-2">{{ lookupError() }}</p> }
        <label>Customer name<input class="admin-input" formControlName="name" maxlength="180" required /></label>
        <label>Mobile with country code<input class="admin-input" type="tel" formControlName="phone" maxlength="32" /></label>
        <label>Email<input class="admin-input" type="email" formControlName="email" maxlength="254" /></label>
        <label>Existing customer ID (optional)<input class="admin-input" formControlName="customer" maxlength="36" /></label>
        <label class="sm:col-span-2">Request notes<textarea class="admin-input" formControlName="requestNotes" maxlength="2000"></textarea></label>
      </fieldset>
      <fieldset [disabled]="saving()" class="min-w-0">
        <app-booking-fields #fields [type]="form.controls.type.value" [serviceId]="form.controls.service.value" [timezone]="timezone()" />
      </fieldset>
      @if (error()) { <p role="alert">{{ error() }}</p> }
      <button class="admin-action justify-self-start" type="submit" [disabled]="saving() || lookup()">
        {{ saving() ? 'Creating…' : 'Create booking request' }}
      </button>
    </form>
  `,
})
export class BookingCreate {
  private readonly api = inject(BookingApi);
  private readonly packages = inject(PackageService);
  private readonly hotels = inject(HotelService);
  private readonly cars = inject(CarService);
  private readonly router = inject(Router);
  private readonly notifications = inject(AdminNotifications);
  private readonly destroy = inject(DestroyRef);
  protected readonly types = Object.values(BookingType);
  protected readonly sources = [BookingSource.PHONE, BookingSource.WHATSAPP, BookingSource.WALK_IN, BookingSource.ADMIN];
  protected readonly timezone = signal('Asia/Kolkata');
  protected readonly saving = signal(false);
  protected readonly lookup = signal(false);
  protected readonly error = signal('');
  protected readonly lookupError = signal('');
  protected readonly options = signal<{ id: string; name: string }[]>([]);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    type: 'PACKAGE' as BookingType, source: 'PHONE' as Exclude<BookingSource, 'WEBSITE'>, search: '', service: '',
    name: ['', Validators.required], phone: '', email: ['', Validators.email], customer: '', requestNotes: '',
  });
  constructor() {
    this.api.settings().pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroy))
      .subscribe((settings) => { if (settings) this.timezone.set(settings.timezone); });
    const { type, search, service } = this.form.controls;
    type.valueChanges.pipe(startWith(type.value), switchMap((kind) =>
      search.valueChanges.pipe(debounceTime(250), startWith(search.value), switchMap((searchTerm) => {
        this.lookup.set(true);
        this.lookupError.set('');
        service.setValue('');
        const query = { page: 1, pageSize: 25, search: searchTerm.trim(), status: 'PUBLISHED', sortBy: 'name', sortDirection: 'asc' } as const;
        const request: Observable<{ items: { id: string; name: string }[] }> = kind === 'PACKAGE' ? this.packages.list(query)
          : kind === 'HOTEL' ? this.hotels.list(query) : this.cars.list(query);
        return request.pipe(map((page) => page.items), catchError(() => {
          this.lookupError.set('Could not load services. Change the search to try again.');
          return of([]);
        }));
      }))), takeUntilDestroyed(this.destroy),
    ).subscribe((items) => { this.options.set(items); this.lookup.set(false); });
  }
  protected async create(fields: BookingFields) {
    if (this.saving()) return;
    const details = fields.read();
    const { name, phone, email, source, customer, requestNotes } = this.form.getRawValue();
    if (!details || !name.trim() || !(phone.trim() || email.trim()) || this.form.invalid) {
      this.error.set('Complete the service, travel details and at least one contact channel.');
      return;
    }
    this.error.set('');
    this.saving.set(true);
    try {
      const booking = await firstValueFrom(this.api.create({
        details, source, existingCustomerId: customer.trim() || undefined, requestNotes: requestNotes.trim() || undefined,
        contact: { name: name.trim(), phone: phone.trim() || undefined, email: email.trim() || undefined },
      }));
      this.notifications.show('success', 'Booking request created');
      await this.router.navigate(['/bookings', booking.id]);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Could not verify creation. Check the booking list before retrying.'));
    } finally {
      this.saving.set(false);
    }
  }
}
