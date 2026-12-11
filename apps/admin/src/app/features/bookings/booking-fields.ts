import { Component, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { bookingLocalTime, bookingUtcTime, CarTripType, type BookingDetail,
  type BookingRequestDetails, type BookingType, type RoomCategoryListItem } from '@tuktuk/shared';
import { firstValueFrom } from 'rxjs';
import { HotelService } from '../hotels/hotel.service';

@Component({
  selector: 'app-booking-fields',
  imports: [ReactiveFormsModule],
  templateUrl: './booking-fields.html',
  styles: ['label{display:grid;gap:.25rem;min-width:0} input,select{width:100%;min-width:0}'],
})
export class BookingFields {
  readonly type = input.required<BookingType>();
  readonly serviceId = input.required<string>();
  readonly timezone = input.required<string>();
  readonly original = input<BookingDetail['original']>();
  private readonly hotels = inject(HotelService);
  protected readonly rooms = signal<RoomCategoryListItem[]>([]);
  protected readonly roomError = signal('');
  protected readonly loading = signal(false);
  protected readonly trips = Object.values(CarTripType);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    departureDate: '', checkInDate: '', checkOutDate: '', roomCategoryId: '', adultCount: 1, childCount: 0,
    roomCount: 1, tripType: CarTripType.ONE_WAY as CarTripType, passengerCount: 1,
    pickup: '', returnTime: '', pickupLocation: '', dropoffLocation: '',
  });

  constructor() {
    effect((cleanup) => {
      const type = this.type();
      const id = this.serviceId();
      const original = this.original();
      const timezone = this.timezone();
      let active = true;
      cleanup(() => { active = false; });
      this.form.reset();
      if (original?.type === 'PACKAGE') this.form.patchValue(original);
      if (original?.type === 'HOTEL') this.form.patchValue({ ...original, roomCategoryId: original.roomCategoryId || '' });
      if (original?.type === 'CAR') this.form.patchValue({
        ...original, pickup: bookingLocalTime(new Date(original.pickupAt), timezone),
        returnTime: original.returnAt ? bookingLocalTime(new Date(original.returnAt), timezone) : '',
        pickupLocation: original.pickupLocation || '', dropoffLocation: original.dropoffLocation || '',
      });
      this.rooms.set([]);
      this.roomError.set('');
      this.loading.set(type === 'HOTEL' && Boolean(id));
      if (type === 'HOTEL' && id) void this.loadRooms(id, () => active);
    });
  }

  private async loadRooms(id: string, active: () => boolean) {
    try {
      const options: RoomCategoryListItem[] = [];
      let page = 1;
      let totalPages: number;
      do {
        const result = await firstValueFrom(this.hotels.rooms(id, page++));
        if (!active()) return;
        totalPages = result.totalPages;
        options.push(...result.items.filter((room) => room.status === 'PUBLISHED'));
      } while (page <= totalPages);
      this.rooms.set(options);
    } catch {
      if (active()) this.roomError.set('Could not load room categories. Reload and try again.');
    } finally {
      if (active()) this.loading.set(false);
    }
  }

  read(): BookingRequestDetails | null {
    const value = this.form.getRawValue();
    const id = this.serviceId();
    if (!id || this.loading() || this.roomError()) return null;
    if (this.type() === 'CAR') {
      const travelTimezone = this.timezone();
      const pickupAt = bookingUtcTime(value.pickup, travelTimezone);
      const returnAt = value.tripType !== 'ONE_WAY' && value.returnTime ? bookingUtcTime(value.returnTime, travelTimezone) : null;
      if (!pickupAt || (value.tripType !== 'ONE_WAY' && value.returnTime && !returnAt) ||
          (!returnAt && (value.tripType === 'ROUND_TRIP' || value.tripType === 'MULTI_DAY')) ||
          (returnAt && returnAt <= pickupAt) || !value.pickupLocation.trim() || !value.dropoffLocation.trim() ||
          !Number.isInteger(value.passengerCount) || value.passengerCount < 1) return null;
      return { type: 'CAR', carId: id, tripType: value.tripType, pickupAt, returnAt, travelTimezone,
        pickupLocation: value.pickupLocation, dropoffLocation: value.dropoffLocation, passengerCount: value.passengerCount };
    }
    const { adultCount, childCount } = value;
    if (!Number.isInteger(adultCount) || adultCount < 1 || !Number.isInteger(childCount) || childCount < 0) return null;
    if (this.type() === 'PACKAGE') {
      return value.departureDate ? { type: 'PACKAGE', packageId: id, departureDate: value.departureDate, adultCount, childCount } : null;
    }
    const { roomCount, roomCategoryId, checkInDate, checkOutDate } = value;
    if (!checkInDate || checkOutDate <= checkInDate || !Number.isInteger(roomCount) || roomCount < 1) return null;
    const room = this.rooms().find((room) => room.id === roomCategoryId);
    if (roomCategoryId && (!room || adultCount + childCount > roomCount * room.maxGuests)) return null;
    return { type: 'HOTEL', hotelId: id, roomCategoryId: roomCategoryId || undefined, checkInDate, checkOutDate, roomCount, adultCount, childCount };
  }
}
